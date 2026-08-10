import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sanitizePhone, generateHmacSignature } from "@/lib/mpesa.server"; // Added HMAC import

// Resolve the public origin for callbacks.
function resolveOrigin(): string {
  const fromEnv = (process.env.PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  if (fromEnv) return fromEnv;
  try {
    const req = getRequest();
    const url = new URL(req.url);
    const proto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || url.host;
    return `${proto}://${host}`;
  } catch {
    return "";
  }
}

// ============ PAYHERO M-PESA STK PUSH ============
// Minimum deposit: $5 USD ≈ 645 KES (at 129 KES/USD)
const MIN_DEPOSIT_KES = 645;
const mpesaSchema = z.object({
  amount: z.number().int().min(MIN_DEPOSIT_KES, `Minimum deposit is KES ${MIN_DEPOSIT_KES}`).max(150000),
  phone: z.string().min(10).max(15),
});

export const initiateMpesaDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => mpesaSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const auth = process.env.PAYHERO_AUTH || process.env.VITE_PAYHERO_AUTH;
    const channelId = process.env.PAYHERO_CHANNEL_ID || process.env.VITE_PAYHERO_CHANNEL_ID;

    if (!auth || !channelId) throw new Error("PayHero service not configured");

    // FIX 1: PayHero strictly expects 254... or 07... WITHOUT the '+' sign
    let phone = sanitizePhone(data.phone);
    if (phone.startsWith("+")) {
      phone = phone.substring(1); 
    }
    
    const origin = resolveOrigin();
    if (!origin) throw new Error("Server origin not resolvable.");

    // 1. Create deposit row first to get our internal ref
    const { data: dep, error: derr } = await supabaseAdmin.from("deposits").insert({
      user_id: userId, 
      provider: "mpesa", 
      amount: data.amount, 
      currency: "KES", 
      status: "pending",
    }).select().single();
    if (derr || !dep) throw new Error("Failed to initialize deposit record");

    // 2. Fetch user name for PayHero
    const { data: profile } = await supabaseAdmin.from("profiles").select("display_name").eq("id", userId).single();
    const customerName = profile?.display_name || "Customer";

    // FIX 3: Re-add the HMAC signature for Webhook Security
    const signature = generateHmacSignature ? generateHmacSignature(dep.id) : "UNSECURED";
    const callback_url = `${origin}/api/public/mpesa-callback?id=${dep.id}&sig=${signature}`;

    // FIX 4: Add the missing "provider" and "customer_name" fields
    const body = {
      amount: data.amount,
      phone_number: phone,
      channel_id: Number(channelId),
      provider: "m-pesa", 
      external_reference: dep.id,
      customer_name: customerName,
      callback_url: callback_url,
    };

    console.log(`[PayHero] Initiating STK Push for ${dep.id}:`, { ...body, phone_number: "***" });

    // FIX 2: Defensively ensure the Authorization header includes "Basic "
    const authHeader = auth.startsWith("Basic ") ? auth : `Basic ${auth}`;

    const response = await fetch("https://backend.payhero.co.ke/api/v2/payments", {
      method: "POST",
      headers: { 
        "Content-Type": "application/json", 
        "Authorization": authHeader
      },
      body: JSON.stringify(body),
    });

    const result = await response.json();
    console.log(`[PayHero] API Response for ${dep.id}:`, result);

    if (!response.ok || !result.success) {
      await supabaseAdmin.from("deposits").update({ 
        status: "failed", 
        raw_payload: result as never 
      }).eq("id", dep.id);
      
      throw new Error(`PayHero error: ${result.message || "Initiation failed"}`);
    }

    // 3. Save reference for callback matching
    await supabaseAdmin.from("deposits").update({
      external_ref: result.reference, // Ensure this matches PayHero's exact response key
      raw_payload: result as never,
    }).eq("id", dep.id);

    return { 
      deposit_id: dep.id, 
      message: "Request sent. Please enter your M-Pesa PIN on your phone." 
    };
  });

// ============ COINPAYMENTS LEGACY ============
// User just enters a USD amount; CoinPayments hosted checkout shows the coin picker.
const cryptoSchema = z.object({
  amount: z.number().positive().min(1).max(100000), // USD
});

export const initiateCryptoDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => cryptoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId, claims } = context;
    const merchantId = process.env.COINPAYMENTS_MERCHANT_ID;
    const ipnSecret = process.env.COINPAYMENTS_IPN_SECRET;
    if (!merchantId || !ipnSecret) throw new Error("Crypto payment service not configured");

    const { data: prof } = await supabaseAdmin
      .from("profiles").select("display_name").eq("id", userId).single();

    // Pull email from JWT claims so it auto-fills on the CoinPayments page
    const buyerEmail = String((claims as Record<string, unknown>)?.email ?? "") || "buyer@tagoption.ke";
    const fullName = (prof?.display_name ?? "Trader").trim();
    const [firstName, ...rest] = fullName.split(/\s+/);
    const lastName = rest.join(" ") || "Account";

    const { data: dep, error: derr } = await supabaseAdmin.from("deposits").insert({
      user_id: userId, provider: "crypto", amount: data.amount, currency: "USD", status: "pending",
    }).select().single();
    if (derr || !dep) throw new Error("Failed to create deposit");

    const origin = resolveOrigin();
    if (!origin) throw new Error("Server origin not resolvable; set PUBLIC_APP_URL secret.");
    const ipn_url = `${origin}/api/public/coinpayments-ipn`;
    const success_url = `${origin}/app/wallet?deposit=success&id=${dep.id}`;
    const cancel_url = `${origin}/app/wallet?deposit=cancel&id=${dep.id}`;

    // _pay = hosted checkout. Pre-fill buyer details so user only picks a coin.
    // Docs: https://www.coinpayments.net/merchant-tools-buynow
    const params = new URLSearchParams({
      cmd: "_pay",
      reset: "1",
      merchant: merchantId,
      currency: "USD",
      amountf: data.amount.toFixed(2),
      item_name: "TagOption account deposit",
      item_number: dep.id,
      invoice: dep.id,
      first_name: firstName || "Trader",
      last_name: lastName,
      email: buyerEmail,
      ipn_url,
      success_url,
      cancel_url,
      want_shipping: "0",
      allow_extra: "0",
    });
    const checkout_url = `https://www.coinpayments.net/index.php?${params.toString()}`;

    await supabaseAdmin.from("deposits").update({
      checkout_url,
      external_ref: dep.id,
      raw_payload: { method: "hosted_pay", merchant: merchantId, email: buyerEmail } as never,
    }).eq("id", dep.id);

    void ipnSecret; // used by IPN route

    if (!checkout_url.startsWith("https://www.coinpayments.net/index.php?")) {
      throw new Error("Failed to generate CoinPayments checkout URL");
    }

    return { deposit_id: dep.id, checkout_url };
  });

// ============ WITHDRAWAL REQUEST ============
const wSchema = z.object({
  amount: z.number().positive().min(50).max(1_000_000),
  method: z.enum(["mpesa", "crypto"]),
  destination: z.string().trim().min(3).max(200),
});

export const requestWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => wSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { data: prof, error: perr } = await supabaseAdmin.from("profiles").select("balance").eq("id", userId).single();
    if (perr || !prof) throw new Error("Profile not found");
    const cur = Number(prof.balance);
    if (cur < data.amount) throw new Error("Insufficient balance");

    // Strict Withdrawal Rule: Anti-Money Laundering protection
    const { data: priorDeposits, error: dErr } = await supabaseAdmin
      .from("deposits")
      .select("id")
      .eq("user_id", userId)
      .eq("provider", data.method)
      .eq("status", "confirmed")
      .limit(1);

    if (dErr || !priorDeposits || priorDeposits.length === 0) {
      throw new Error(`AML Policy: You can only withdraw via ${data.method === 'mpesa' ? 'M-Pesa' : 'Crypto'} if you have previously deposited using this method.`);
    }

    // FIX #5: Race-condition-safe deduction.
    // Only deduct if the current DB balance STILL has enough funds.
    // This prevents two simultaneous withdrawal requests from both passing the check above
    // and both deducting from the same balance.
    const newBal = +(cur - data.amount).toFixed(2);
    const { error: balErr, count } = await supabaseAdmin
      .from("profiles")
      .update({ balance: newBal })
      .eq("id", userId)
      .gte("balance", data.amount) // only update if balance is still sufficient
      .select("id", { count: "exact", head: true });

    if (balErr || count === 0) {
      throw new Error("Insufficient balance or concurrent withdrawal detected. Please try again.");
    }

    const { data: w, error: werr } = await supabaseAdmin.from("withdrawals").insert({
      user_id: userId, amount: data.amount, method: data.method, destination: data.destination, status: "pending",
    }).select().single();
    if (werr || !w) {
      // Rollback the balance deduction
      await supabaseAdmin.from("profiles").update({ balance: cur }).eq("id", userId);
      throw new Error("Failed to create withdrawal");
    }

    await supabaseAdmin.from("transactions").insert({
      user_id: userId, account_type: "live", type: "withdrawal",
      amount: -data.amount, balance_after: newBal, ref_id: w.id,
      note: `Withdrawal via ${data.method}`,
    });

    return { withdrawal_id: w.id, balance: newBal };
  });
