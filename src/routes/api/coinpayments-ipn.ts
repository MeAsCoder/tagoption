import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import crypto from "node:crypto";

// CoinPayments legacy IPN handler.
// Docs: https://www.coinpayments.net/merchant-tools-ipn
// HMAC = SHA-512 of the raw POST body using the merchant IPN Secret.
// Sent in the "HMAC" header. Verify, then act on status.
export const Route = createFileRoute("/api/coinpayments-ipn")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ipnSecret = process.env.COINPAYMENTS_IPN_SECRET;
        const merchantId = process.env.COINPAYMENTS_MERCHANT_ID;
        if (!ipnSecret || !merchantId) return new Response("not configured", { status: 500 });

        const raw = await request.text();
        const sig = request.headers.get("hmac") ?? request.headers.get("HMAC") ?? "";
        if (!sig) return new Response("missing hmac", { status: 401 });

        const expected = crypto.createHmac("sha512", ipnSecret).update(raw).digest("hex");
        // timing-safe compare
        const a = Buffer.from(expected, "utf8");
        const b = Buffer.from(sig, "utf8");
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          return new Response("invalid signature", { status: 401 });
        }

        // Parse body (urlencoded)
        const params = new URLSearchParams(raw);
        const body: Record<string, string> = {};
        params.forEach((v, k) => { body[k] = v; });

        if (body.merchant !== merchantId) return new Response("merchant mismatch", { status: 401 });

        const status = parseInt(body.status ?? "-1", 10);
        const invoice = body.invoice || body.item_number;
        if (!invoice) return new Response("missing invoice", { status: 400 });

        const { data: dep } = await supabaseAdmin
          .from("deposits").select("*").eq("id", invoice).single();
        if (!dep) return new Response("unknown deposit", { status: 404 });
        if (dep.status === "confirmed") return new Response("ok", { status: 200 });

        // status >=100 => complete; 0/1 => pending; <0 => cancelled/failed
        if (status < 0) {
          await supabaseAdmin.from("deposits").update({
            status: status === -1 ? "cancelled" : "failed",
            raw_payload: body as never,
          }).eq("id", dep.id);
          return new Response("ok", { status: 200 });
        }
        if (status < 100) {
          await supabaseAdmin.from("deposits").update({
            status: "pending", raw_payload: body as never,
          }).eq("id", dep.id);
          return new Response("ok", { status: 200 });
        }

        // Confirmed — credit the USD amount they wanted to deposit
        const usd = Number(body.fiat_amount || dep.amount);
        const { data: prof } = await supabaseAdmin
          .from("profiles").select("balance").eq("id", dep.user_id).single();
        const cur = Number(prof?.balance ?? 0);
        const newBal = +(cur + usd).toFixed(2);
        await supabaseAdmin.from("profiles").update({ balance: newBal }).eq("id", dep.user_id);

        await supabaseAdmin.from("deposits").update({
          status: "confirmed", raw_payload: body as never,
        }).eq("id", dep.id);

        await supabaseAdmin.from("transactions").insert({
          user_id: dep.user_id, account_type: "live", type: "deposit",
          amount: usd, balance_after: newBal, ref_id: dep.id,
          note: `Crypto deposit (${dep.currency})`,
        });

        return new Response("ok", { status: 200 });
      },
    },
  },
});
