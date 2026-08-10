// TELEGRAM BOT — DISABLED
// This route will be re-enabled once the Telegram bot is configured.
// When ready: uncomment the body and set TELEGRAM_API_KEY in your env.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/telegram-poll")({
  server: {
    handlers: {
      GET: async () => new Response(JSON.stringify({ ok: false, error: "Telegram bot not configured yet." }), { status: 503, headers: { "Content-Type": "application/json" } }),
      POST: async () => new Response(JSON.stringify({ ok: false, error: "Telegram bot not configured yet." }), { status: 503, headers: { "Content-Type": "application/json" } }),
    },
  },
});

/*
// ============ ORIGINAL TELEGRAM POLL — RE-ENABLE WHEN BOT IS READY ============
import { runPoll } from "@/api/telegram.server";

export const Route = createFileRoute("/api/public/telegram-poll")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const baseUrl = `${url.protocol}//${url.host}`;
        try {
          const r = await runPoll(baseUrl);
          return Response.json(r);
        } catch (e) {
          return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
        }
      },
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const baseUrl = `${url.protocol}//${url.host}`;
        try {
          const r = await runPoll(baseUrl);
          return Response.json(r);
        } catch (e) {
          return Response.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
        }
      },
    },
  },
});
*/
