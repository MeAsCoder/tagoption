import { createFileRoute, Link } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth-context";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fmtUSD } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ArrowUpRight, ArrowDownRight, TrendingUp, Wallet, Sparkles } from "lucide-react";

export const Route = createFileRoute("/app/")({
  component: OverviewPage,
});

function OverviewPage() {
  const { user } = useAuth();
  const uid = user?.id;

  const { data: profile } = useQuery({
    queryKey: ["profile", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("*").eq("id", uid!).single();
      return data;
    },
  });

  const { data: trades } = useQuery({
    queryKey: ["recent-trades", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase.from("trades").select("*").eq("user_id", uid!).order("created_at", { ascending: false }).limit(10);
      return data ?? [];
    },
  });

  const stats = (() => {
    const settled = (trades ?? []).filter((t) => t.status === "won" || t.status === "lost");
    const wins = settled.filter((t) => t.status === "won").length;
    const winrate = settled.length ? Math.round((wins / settled.length) * 100) : 0;
    const pnl = (trades ?? []).reduce((acc, t) => {
      if (t.status === "won") return acc + (Number(t.payout_amount) - Number(t.stake));
      if (t.status === "lost") return acc - Number(t.stake);
      return acc;
    }, 0);
    return { winrate, pnl, total: settled.length };
  })();

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold">Overview</h1>
          <p className="text-sm text-muted-foreground mt-1">Your trading dashboard at a glance.</p>
        </div>
        <Button asChild className="bg-gradient-primary text-primary-foreground hover:opacity-90">
          <Link to="/app/trade"><TrendingUp className="mr-2 h-4 w-4" /> Open trade</Link>
        </Button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={Wallet} label="Live balance" value={fmtUSD(Number(profile?.balance ?? 0))} accent />
        <StatCard icon={Sparkles} label="Demo balance" value={fmtUSD(Number(profile?.demo_balance ?? 0))} />
        <StatCard icon={TrendingUp} label="Win rate" value={`${stats.winrate}%`} sub={`${stats.total} settled`} />
        <StatCard icon={stats.pnl >= 0 ? ArrowUpRight : ArrowDownRight} label="Recent P&L" value={fmtUSD(stats.pnl)} positive={stats.pnl >= 0} />
      </div>

      <div className="rounded-xl border border-border/60 bg-gradient-card overflow-hidden">
        <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between">
          <h2 className="font-display font-semibold">Recent trades</h2>
          <Link to="/app/history" className="text-xs text-primary hover:underline">View all</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="text-left px-5 py-3">Asset</th>
                <th className="text-left px-5 py-3">Direction</th>
                <th className="text-right px-5 py-3">Stake</th>
                <th className="text-right px-5 py-3">Payout</th>
                <th className="text-right px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {(trades ?? []).length === 0 && (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-muted-foreground text-sm">No trades yet. <Link to="/app/trade" className="text-primary hover:underline">Place your first trade →</Link></td></tr>
              )}
              {trades?.map((t) => (
                <tr key={t.id} className="border-t border-border/60">
                  <td className="px-5 py-3 font-mono">{t.asset_symbol}</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs font-semibold ${t.direction === "call" ? "text-call" : "text-put"}`}>
                      {t.direction === "call" ? "▲ CALL" : "▼ PUT"}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right font-mono">{fmtUSD(Number(t.stake))}</td>
                  <td className="px-5 py-3 text-right font-mono">{t.status === "won" ? fmtUSD(Number(t.payout_amount)) : "—"}</td>
                  <td className="px-5 py-3 text-right">
                    <StatusBadge status={t.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, sub, accent, positive }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string; value: string; sub?: string; accent?: boolean; positive?: boolean;
}) {
  return (
    <div className={`rounded-xl border border-border/60 p-5 ${accent ? "bg-gradient-primary/10 shadow-glow" : "bg-gradient-card"}`}>
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs uppercase tracking-wider text-muted-foreground">{label}</span>
        <Icon className={`h-4 w-4 ${positive === false ? "text-put" : positive === true ? "text-call" : "text-primary"}`} />
      </div>
      <div className="font-display text-2xl font-bold font-mono">{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-1">{sub}</div>}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    open: "bg-primary/15 text-primary border-primary/30",
    won: "bg-call/15 text-call border-call/30",
    lost: "bg-put/15 text-put border-put/30",
    refunded: "bg-muted text-muted-foreground border-border",
  };
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${map[status] ?? map.refunded}`}>{status}</span>;
}
