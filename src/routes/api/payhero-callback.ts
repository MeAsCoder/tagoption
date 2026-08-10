import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { createHmac, timingSafeEqual } from "node:crypto";

// Payhero posts the result of an STK push to this URL.
// Docs: https://docs.payhero.co.ke (callback payload includes status + external_reference)
export const Route = createFileRoute("/api/payhero-callback")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const ref = url.searchParams.get("ref") ?? "";
        const sig = url.searchParams.get("sig") ?? "";
        const secret = process.env.PAYHERO_API_PASSWORD ?? "";
        if (!ref || !sig || !secret) return new Response("unauthorized", { status: 401 });

        const expected = createHmac("sha256", secret).update(ref).digest("hex");
        if (expected.length !== sig.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) {
          return new Response("invalid signature", { status: 401 });
        }

        let body: Record<string, unknown> = {};
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return new Response("invalid json", { status: 400 });
        }

        // Payhero shape: { status: "Success"|"Failed", external_reference, Amount, MpesaReceiptNumber, ... }
        // Some payloads wrap in { response: {...} } — handle both
        const root = (body.response && typeof body.response === "object")
          ? (body.response as Record<string, unknown>)
          : body;

        const status = String(root.status ?? root.Status ?? "").toLowerCase();
        const externalRef = String(root.external_reference ?? root.ExternalReference ?? "");
        const amountFromCb = Number(root.Amount ?? root.amount ?? 0);

        if (!externalRef) return new Response("missing reference", { status: 400 });

        // Look up deposit by id (we used deposit.id as external_reference)
        const { data: dep } = await supabaseAdmin
          .from("deposits").select("*").eq("id", externalRef).single();
        if (!dep) return new Response("unknown deposit", { status: 404 });
        if (dep.status === "confirmed") return new Response("ok", { status: 200 });

        const success = ["success", "completed", "confirmed", "1"].includes(status);

        if (!success) {
          await supabaseAdmin.from("deposits").update({
            status: "failed", raw_payload: body as never,
          }).eq("id", dep.id);
          return new Response("ok", { status: 200 });
        }

        // KES → USD conversion (approximate). For demo platform.
        const KES_PER_USD = 130;
        const amountKes = amountFromCb || Number(dep.amount);
        const usd = +(amountKes / KES_PER_USD).toFixed(2);

        // Credit user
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
          note: `M-Pesa deposit (KES ${amountKes})`,
        });

        return new Response("ok", { status: 200 });
      },
    },
  },
});
