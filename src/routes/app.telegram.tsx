// TELEGRAM BOT PAGE — Coming Soon
// This page will be re-enabled once the Telegram bot (@TagOptionsTradeBot) is configured.
import { createFileRoute } from "@tanstack/react-router";
import { Send } from "lucide-react";

export const Route = createFileRoute("/app/telegram")({
  component: TelegramComingSoon,
});

function TelegramComingSoon() {
  return (
    <div className="max-w-2xl mx-auto p-4 md:p-8 space-y-6 flex flex-col items-center justify-center min-h-[60vh] text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-500/15 ring-1 ring-blue-500/40">
        <Send className="h-8 w-8 text-blue-400" />
      </div>
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold">Telegram Bot</h1>
        <p className="text-muted-foreground mt-2 max-w-sm">
          The Telegram trading bot is coming soon. You'll be able to place trades, check your balance,
          and manage your account directly from Telegram.
        </p>
      </div>
      <div className="rounded-xl bg-surface/40 ring-1 ring-border/60 p-5 text-sm text-left w-full max-w-sm space-y-1">
        <div className="font-bold mb-2 text-muted-foreground text-xs uppercase tracking-wider">Planned features</div>
        <div>✅ Trade from Telegram — same balance</div>
        <div>✅ /balance, /markets, /price commands</div>
        <div>✅ /trade BTCUSD up 10 60</div>
        <div>✅ Instant trade notifications</div>
      </div>
    </div>
  );
}
