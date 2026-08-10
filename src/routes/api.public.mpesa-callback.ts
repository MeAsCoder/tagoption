import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { generateHmacSignature } from "@/lib/mpesa.server";

// KES to USD conversion rate (approximate, display-only platform)
const KES_PER_USD = 130;

export const Route = createFileRoute("/api/public/mpesa-callback")({
  server: {
    handlers: {
      GET: async () => {
        return new Response("PayHero Webhook Active", { status: 200 });
      },

      POST: async ({ request }) => {
        const url = new URL(request.url);
        const id = url.searchParams.get("id");
        const sig = url.searchParams.get("sig");

        // ── 1. Security: Validate HMAC signature ─────────────────────────
        const expectedSig = generateHmacSignature(id ?? "");
        if (!id || !sig || expectedSig !== sig) {
          console.warn(`[PayHero Callback] Invalid/missing signature for ID: ${id} | got=${sig} expected=${expectedSig}`);
          return new Response("Unauthorized", { status: 403 });
        }

        // ── 2. Parse request body ─────────────────────────────────────────
        let body: Record<string, unknown> = {};
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          console.error("[PayHero Callback] Failed to parse JSON body");
          return new Response("Invalid JSON", { status: 400 });
        }

        console.log(`[PayHero Callback] Payload received for deposit ${id}:`, JSON.stringify(body));

        // ── 3. Normalise PayHero payload ──────────────────────────────────
        // PayHero sometimes wraps data in { response: {...} }, sometimes flat
        const root = (body.response && typeof body.response === "object")
          ? (body.response as Record<string, unknown>)
          : body;

        const status       = String(root.status       ?? root.Status       ?? "").toLowerCase();
        const amountFromCb = Number(root.Amount        ?? root.amount        ?? 0);
        const receipt      = String(root.MpesaReceiptNumber ?? root.mpesa_receipt ?? root.CheckoutRequestID ?? "");

        // ── 4. Look up deposit row ────────────────────────────────────────
        const { data: dep, error: depErr } = await supabaseAdmin
          .from("deposits")
          .select("id, user_id, amount, status")
          .eq("id", id)
          .single();

        if (depErr || !dep) {
          console.error(`[PayHero Callback] Deposit not found: ${id}`, depErr);
          // Return 200 so PayHero doesn't keep retrying an unknown ref
          return new Response("OK", { status: 200 });
        }

        // ── 5. Idempotency guard — never double-credit ────────────────────
        if (dep.status === "confirmed") {
          console.log(`[PayHero Callback] Deposit ${id} already confirmed. Skipping.`);
          return new Response("OK", { status: 200 });
        }

        // ── 6. Handle failure ─────────────────────────────────────────────
        const isSuccess = ["success", "completed", "confirmed", "1"].includes(status);

        if (!isSuccess) {
          console.log(`[PayHero Callback] Payment NOT successful for ${id}. status=${status}`);
          await supabaseAdmin
            .from("deposits")
            .update({ status: "failed", raw_payload: body as never })
            .eq("id", id);
          return new Response("OK", { status: 200 });
        }

        // ── 7. KES → USD conversion ───────────────────────────────────────
        // amountFromCb is KES from PayHero. Fall back to the KES amount we stored.
        const amountKes = amountFromCb > 0 ? amountFromCb : Number(dep.amount);
        const usd = +(amountKes / KES_PER_USD).toFixed(2);

        // ── 8. Fetch current user balance ─────────────────────────────────
        const { data: prof, error: profErr } = await supabaseAdmin
          .from("profiles")
          .select("balance")
          .eq("id", dep.user_id)
          .single();

        if (profErr || !prof) {
          console.error(`[PayHero Callback] Profile not found for user ${dep.user_id}`, profErr);
          return new Response("OK", { status: 200 });
        }

        const currentBalance = Number(prof.balance ?? 0);
        const newBalance     = +(currentBalance + usd).toFixed(2);

        // ── 9. Credit the user ────────────────────────────────────────────
        const { error: balErr } = await supabaseAdmin
          .from("profiles")
          .update({ balance: newBalance })
          .eq("id", dep.user_id);

        if (balErr) {
          console.error(`[PayHero Callback] Failed to update balance for ${dep.user_id}`, balErr);
          return new Response("OK", { status: 200 });
        }

        // ── 10. Mark deposit confirmed ────────────────────────────────────
        await supabaseAdmin
          .from("deposits")
          .update({
            status: "confirmed",
            external_ref: receipt || dep.id,
            raw_payload: body as never,
          })
          .eq("id", id);

        // ── 11. Insert transaction audit record ───────────────────────────
        await supabaseAdmin.from("transactions").insert({
          user_id:       dep.user_id,
          account_type:  "live",
          type:          "deposit",
          amount:        usd,
          balance_after: newBalance,
          ref_id:        dep.id,
          note:          `M-Pesa deposit (KES ${amountKes} → $${usd})`,
        });

        console.log(
          `[PayHero Callback] ✅ Deposit ${id} confirmed. ` +
          `Credited $${usd} (KES ${amountKes}) to user ${dep.user_id}. ` +
          `New balance: $${newBalance}. Receipt: ${receipt}`
        );

        return new Response("OK", { status: 200 });
      },
    },
  },
});
