import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { useCurrency } from "@/lib/currency-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Gift, Trophy, Users, Zap, Copy, Flame } from "lucide-react";
import { claimDailyBonus, applyReferralCode, getRewardsState } from "@/api/rewards.functions";

export const Route = createFileRoute("/app/rewards")({
  head: () => ({ meta: [{ title: "Rewards & Referrals — TagOptions" }] }),
  component: RewardsPage,
});

function RewardsPage() {
  const { user } = useAuth();
  const { fmtMoney } = useCurrency();
  const qc = useQueryClient();
  const stateFn = useServerFn(getRewardsState);
  const claimFn = useServerFn(claimDailyBonus);
  const applyFn = useServerFn(applyReferralCode);
  const [refInput, setRefInput] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["rewards", user?.id],
    enabled: !!user,
    queryFn: () => stateFn(),
  });

  const claim = async () => {
    try {
      const res = await claimFn();
      toast.success(`+${fmtMoney(res.amount)} demo bonus — Day ${res.streak}!`);
      qc.invalidateQueries({ queryKey: ["rewards", user?.id] });
      qc.invalidateQueries({ queryKey: ["profile", user?.id] });
    } catch (e) { toast.error((e as Error).message); }
  };

  const applyRef = async () => {
    try {
      await applyFn({ data: { referral_code: refInput.trim().toUpperCase() } });
      toast.success("Referral applied!");
      setRefInput("");
      qc.invalidateQueries({ queryKey: ["rewards", user?.id] });
    } catch (e) { toast.error((e as Error).message); }
  };

  const xp = Number(data?.profile?.xp ?? 0);
  const level = Number(data?.profile?.level ?? 1);
  const xpInLevel = xp % 100;
  const code = data?.profile?.referral_code ?? "";
  const refLink = typeof window !== "undefined" ? `${window.location.origin}/signup?ref=${code}` : "";

  return (
    <div className="container mx-auto px-3 md:px-6 py-4 md:py-6 space-y-4">
      <h1 className="font-display text-2xl md:text-3xl font-bold flex items-center gap-2">
        <Gift className="h-6 w-6 text-amber-400" /> Rewards
      </h1>

      <div className="grid md:grid-cols-3 gap-4">
        {/* Level / XP */}
        <div className="rounded-2xl ring-1 ring-border/60 bg-gradient-to-br from-purple-900/40 to-fuchsia-900/30 p-5">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-purple-200">
            <Zap className="h-4 w-4" /> Level
          </div>
          <div className="text-5xl font-bold font-mono mt-1">{level}</div>
          <div className="mt-3 h-2 rounded-full bg-purple-950 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-fuchsia-400 to-purple-300" style={{ width: `${xpInLevel}%` }} />
          </div>
          <div className="text-[11px] text-purple-200 mt-1">{xpInLevel}/100 XP to next level</div>
          <ul className="mt-3 text-xs space-y-1 text-purple-100/80">
            <li>• Lvl 5+: payout boost +1%</li>
            <li>• Lvl 10+: lower withdrawal min</li>
            <li>• Lvl 20+: VIP support</li>
          </ul>
        </div>

        {/* Daily bonus */}
        <div className="rounded-2xl ring-1 ring-border/60 bg-gradient-to-br from-amber-900/40 to-orange-900/30 p-5">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-amber-200">
            <Flame className="h-4 w-4" /> Daily streak
          </div>
          <div className="text-5xl font-bold font-mono mt-1">Day {Number(data?.profile?.bonus_streak ?? 0)}</div>
          <p className="text-xs text-amber-100/80 mt-1">Claim each day to grow your demo bankroll. Streak resets if you skip.</p>
          <Button onClick={claim} disabled={isLoading || !!data?.claimed_today} className="mt-3 w-full bg-amber-500 hover:bg-amber-600 text-white">
            {data?.claimed_today ? `Claimed +${fmtMoney(Number(data.claimed_amount ?? 0))} today` : "Claim today's bonus"}
          </Button>
        </div>

        {/* Referrals */}
        <div className="rounded-2xl ring-1 ring-border/60 bg-gradient-to-br from-emerald-900/40 to-cyan-900/30 p-5">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-emerald-200">
            <Users className="h-4 w-4" /> Referrals
          </div>
          <div className="text-5xl font-bold font-mono mt-1">{data?.referral_count ?? 0}</div>
          <div className="text-xs text-emerald-100/80 mt-1">Earned: <span className="font-mono">{fmtMoney(data?.total_commission ?? 0)}</span></div>
          <div className="mt-3 flex items-center gap-2">
            <Input readOnly value={code} className="font-mono text-xs" />
            <Button size="icon" variant="secondary" onClick={() => { navigator.clipboard.writeText(refLink); toast.success("Link copied"); }}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-[11px] text-emerald-100/70 mt-1">Earn 5% commission on every deposit your referrals make.</p>
          {!data?.profile?.referred_by && (
            <div className="mt-3 flex gap-2">
              <Input value={refInput} onChange={(e) => setRefInput(e.target.value)} placeholder="Have a code? Enter it" className="text-xs" />
              <Button size="sm" onClick={applyRef} disabled={!refInput.trim()}>Apply</Button>
            </div>
          )}
        </div>
      </div>

      {/* Leaderboard */}
      <div className="rounded-2xl ring-1 ring-border/60 bg-surface/40 p-5">
        <h2 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 mb-3">
          <Trophy className="h-4 w-4 text-amber-400" /> Weekly leaderboard
        </h2>
        <ul className="divide-y divide-border/40">
          {(data?.leaderboard ?? []).map((row, i) => {
            const isMe = row.user_id === user?.id;
            const pnl = Number(row.pnl);
            return (
              <li key={`${row.user_id}-${row.week}`} className={`flex items-center justify-between py-2 ${isMe ? "bg-primary/10 rounded px-2" : ""}`}>
                <div className="flex items-center gap-3">
                  <span className={`font-mono text-sm w-7 text-center ${i < 3 ? "text-amber-400 font-bold" : "text-muted-foreground"}`}>#{i + 1}</span>
                  <span className="text-sm font-mono">{isMe ? "You" : `${(row.user_id ?? "anon").slice(0, 6)}…${(row.user_id ?? "anon").slice(-4)}`}</span>
                </div>
                <div className="text-right">
                  <div className={`font-mono text-sm ${pnl >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                    {pnl >= 0 ? "+" : ""}{fmtMoney(pnl)}
                  </div>
                  <div className="text-[10px] text-muted-foreground">{row.plays} plays</div>
                </div>
              </li>
            );
          })}
          {!data?.leaderboard?.length && <li className="text-sm text-muted-foreground py-4 text-center">No live trades this week yet — be the first!</li>}
        </ul>
      </div>
    </div>
  );
}
