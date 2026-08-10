import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { fmtUSD } from "@/lib/format";

export const Route = createFileRoute("/app/history")({
  component: HistoryPage,
});

function HistoryPage() {
  const { user } = useAuth();
  const { data: trades } = useQuery({
    queryKey: ["all-trades", user?.id],
    enabled: !!user,
    queryFn: async () => (await supabase.from("trades").select("*").eq("user_id", user!.id).order("created_at", { ascending: false }).limit(200)).data ?? [],
  });
  const { data: tx } = useQuery({
    queryKey: ["all-tx", user?.id],
    enabled: !!user,
    queryFn: async () => (await supabase.from("transactions").select("*").eq("user_id", user!.id).order("created_at", { ascending: false }).limit(200)).data ?? [],
  });

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-8">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold">History</h1>
        <p className="text-sm text-muted-foreground mt-1">All your trades and transactions.</p>
      </div>

      <section>
        <h2 className="font-display font-semibold mb-3">Trades</h2>
        <div className="rounded-xl border border-border/60 bg-gradient-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-3">Asset</th><th className="text-left px-4 py-3">Dir</th>
                <th className="text-right px-4 py-3">Stake</th><th className="text-right px-4 py-3">Open</th>
                <th className="text-right px-4 py-3">Close</th><th className="text-right px-4 py-3">Payout</th>
                <th className="text-left px-4 py-3">Status</th><th className="text-right px-4 py-3">When</th>
              </tr>
            </thead>
            <tbody>
              {trades?.map((t) => (
                <tr key={t.id} className="border-t border-border/60">
                  <td className="px-4 py-2 font-mono">{t.asset_symbol}</td>
                  <td className={`px-4 py-2 font-semibold text-xs ${t.direction === "call" ? "text-call" : "text-put"}`}>{t.direction.toUpperCase()}</td>
                  <td className="px-4 py-2 text-right font-mono">{fmtUSD(Number(t.stake))}</td>
                  <td className="px-4 py-2 text-right font-mono">{Number(t.open_price).toFixed(4)}</td>
                  <td className="px-4 py-2 text-right font-mono">{t.close_price ? Number(t.close_price).toFixed(4) : "—"}</td>
                  <td className="px-4 py-2 text-right font-mono">{t.status === "won" ? fmtUSD(Number(t.payout_amount)) : "—"}</td>
                  <td className="px-4 py-2 text-xs uppercase font-semibold">{t.status}</td>
                  <td className="px-4 py-2 text-right text-xs text-muted-foreground">{new Date(t.created_at).toLocaleString()}</td>
                </tr>
              ))}
              {!trades?.length && <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground text-sm">No trades yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="font-display font-semibold mb-3">Transactions</h2>
        <div className="rounded-xl border border-border/60 bg-gradient-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground">
              <tr><th className="text-left px-4 py-3">Type</th><th className="text-left px-4 py-3">Account</th><th className="text-right px-4 py-3">Amount</th><th className="text-right px-4 py-3">Balance</th><th className="text-left px-4 py-3">Note</th><th className="text-right px-4 py-3">When</th></tr>
            </thead>
            <tbody>
              {tx?.map((r) => (
                <tr key={r.id} className="border-t border-border/60">
                  <td className="px-4 py-2 text-xs uppercase">{r.type.replace("_", " ")}</td>
                  <td className="px-4 py-2 capitalize">{r.account_type}</td>
                  <td className={`px-4 py-2 text-right font-mono ${Number(r.amount) >= 0 ? "text-call" : "text-put"}`}>{Number(r.amount) >= 0 ? "+" : ""}{fmtUSD(Number(r.amount))}</td>
                  <td className="px-4 py-2 text-right font-mono">{fmtUSD(Number(r.balance_after))}</td>
                  <td className="px-4 py-2 text-muted-foreground">{r.note}</td>
                  <td className="px-4 py-2 text-right text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</td>
                </tr>
              ))}
              {!tx?.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground text-sm">No transactions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
