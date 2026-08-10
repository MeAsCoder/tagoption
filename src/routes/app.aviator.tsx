import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { useMode } from "@/lib/mode-context";
import { useCurrency } from "@/lib/currency-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Plane, Shield, Hash, ArrowDownToLine } from "lucide-react";
import { multiplierAt, timeForMultiplier, computeCrash, sha256Hex } from "@/lib/aviator-fair";
import {
  getCurrentRound, placeAviatorBet, cashOutAviator, getAviatorHistory, getMyAviatorBets,
} from "@/api/aviator.functions";
import planeImg from "@/assets/aviator-plane.png";

export const Route = createFileRoute("/app/aviator")({
  head: () => ({ meta: [{ title: "Aviator — TagOptions" }] }),
  component: AviatorPage,
});

type RoundDTO = Awaited<ReturnType<typeof getCurrentRound>>;

function AviatorPage() {
  const { user } = useAuth();
  const { mode } = useMode();
  const { fmtMoney } = useCurrency();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const getRoundFn = useServerFn(getCurrentRound);
  const placeFn = useServerFn(placeAviatorBet);
  const cashFn = useServerFn(cashOutAviator);
  const histFn = useServerFn(getAviatorHistory);
  const myBetsFn = useServerFn(getMyAviatorBets);

  const [round, setRound] = useState<RoundDTO | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [stake, setStake] = useState(1);
  const [autoCashout, setAutoCashout] = useState(2);
  const [autoEnabled, setAutoEnabled] = useState(false);
  const [activeBetId, setActiveBetId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState<null | { round_number: number; server_seed: string; server_seed_hash: string; client_seed: string; nonce: number; crash_multiplier: number; computed?: number; valid?: boolean }>(null);

  // Profile balance
  const { data: profile } = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async () => (await supabase.from("profiles").select("*").eq("id", user!.id).single()).data,
  });
  const balance = mode === "live" ? Number(profile?.balance ?? 0) : Number(profile?.demo_balance ?? 0);

  // Poll the round
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const r = await getRoundFn();
        if (alive) setRound(r);
      } catch { /* ignore */ }
    };
    tick();
    const id = setInterval(tick, 1500);
    return () => { alive = false; clearInterval(id); };
  }, [getRoundFn]);

  // Animation clock
  useEffect(() => {
    let raf = 0;
    const loop = () => { setNow(Date.now()); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Derived state
  const startMs = round ? new Date(round.starts_at).getTime() : 0;
  const elapsed = round ? Math.max(0, now - startMs) : 0;
  const phase: "betting" | "running" | "crashed" =
    !round ? "betting"
      : round.status === "crashed" ? "crashed"
      : now < startMs ? "betting"
      : "running";
  const liveMult = phase === "running" ? Math.min(1000, multiplierAt(elapsed)) : 1.0;
  const crashMult = round?.crash_multiplier ?? null;
  const finalMult = phase === "crashed" && crashMult ? crashMult : liveMult;
  const countdown = phase === "betting" && round ? Math.max(0, Math.ceil((startMs - now) / 1000)) : 0;

  // Auto-cashout client-side trigger (server enforces; this is just UX)
  useEffect(() => {
    if (!activeBetId || !autoEnabled || phase !== "running") return;
    if (liveMult >= autoCashout) {
      void doCashout();
    }
  }, [liveMult, autoEnabled, autoCashout, activeBetId, phase]);

  // Reset active bet when round flips
  useEffect(() => {
    if (phase === "crashed") {
      // refresh balance after settle
      qc.invalidateQueries({ queryKey: ["profile", user?.id] });
    }
    if (phase === "betting") {
      setActiveBetId(null);
    }
  }, [round?.id, phase, qc, user?.id]);

  const doPlace = async () => {
    if (!round) return;
    if (phase !== "betting") { toast.error("Wait for the next round"); return; }
    if (stake <= 0) return;
    if (mode === "live" && balance < stake) {
      toast.error("Insufficient balance — redirecting to deposit");
      navigate({ to: "/app/wallet" });
      return;
    }
    setBusy(true);
    try {
      const res = await placeFn({ data: { round_id: round.id, stake, account_type: mode, auto_cashout: autoEnabled ? autoCashout : undefined } });
      setActiveBetId(res.bet.id);
      qc.invalidateQueries({ queryKey: ["profile", user?.id] });
      toast.success(`Bet placed — ${fmtMoney(stake)}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  };

  const doCashout = async () => {
    if (!activeBetId) return;
    setBusy(true);
    try {
      const res = await cashFn({ data: { bet_id: activeBetId } });
      toast.success(`Cashed out @ ${res.multiplier}x → ${fmtMoney(res.payout)}`);
      setActiveBetId(null);
      qc.invalidateQueries({ queryKey: ["profile", user?.id] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  };

  // History
  const { data: hist } = useQuery({
    queryKey: ["aviator-history", round?.round_number],
    queryFn: () => histFn(),
    refetchInterval: 5000,
  });
  const { data: myBets } = useQuery({
    queryKey: ["aviator-mybets", user?.id, round?.round_number],
    enabled: !!user,
    queryFn: () => myBetsFn(),
  });

  const verifyRound = async (h: { round_number: number; server_seed: string; server_seed_hash: string; client_seed: string; nonce: number; crash_multiplier: string | number }) => {
    const computedHash = await sha256Hex(h.server_seed);
    const computed = await computeCrash(h.server_seed, h.client_seed, h.nonce);
    setVerifyOpen({
      ...h,
      crash_multiplier: Number(h.crash_multiplier),
      computed,
      valid: computedHash === h.server_seed_hash && Math.abs(computed - Number(h.crash_multiplier)) < 0.01,
    });
  };

  return (
    <div className="container mx-auto px-3 md:px-6 py-4 md:py-6 space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="font-display text-2xl md:text-3xl font-bold flex items-center gap-2">
          <Plane className="h-6 w-6 text-red-400" /> Aviator
        </h1>
        <div className="text-xs text-muted-foreground hidden sm:flex items-center gap-1">
          <Shield className="h-3 w-3" /> Provably fair
        </div>
      </header>

      {/* Recent crash multipliers strip */}
      <div className="flex flex-wrap gap-1.5">
        {(hist?.rounds ?? []).slice(0, 25).map((r) => {
          const m = Number(r.crash_multiplier);
          const cls = m >= 10 ? "bg-purple-500/20 text-purple-300 ring-purple-500/40"
            : m >= 2 ? "bg-emerald-500/20 text-emerald-300 ring-emerald-500/40"
            : "bg-rose-500/20 text-rose-300 ring-rose-500/40";
          return (
            <button key={r.round_number} onClick={() => verifyRound(r)} className={`text-[11px] font-mono px-2 py-0.5 rounded-md ring-1 ${cls} hover:opacity-80`}>
              {m.toFixed(2)}x
            </button>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-[1fr_320px] gap-4">
        {/* Game canvas */}
        <div className="rounded-2xl overflow-hidden ring-1 ring-border/60 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 relative aspect-[16/10]">
          <Sky elapsed={elapsed} phase={phase} />
          <Curve elapsed={elapsed} phase={phase} mult={finalMult} />
          <PlaneSprite elapsed={elapsed} phase={phase} mult={finalMult} />
          <MultDisplay phase={phase} mult={finalMult} countdown={countdown} round={round} />
          {/* Hash badge */}
          {round && (
            <div className="absolute bottom-2 left-2 text-[10px] font-mono text-slate-400/80 bg-black/40 backdrop-blur px-2 py-1 rounded-md flex items-center gap-1">
              <Hash className="h-3 w-3" /> {round.server_seed_hash.slice(0, 16)}…
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="space-y-3">
          <div className="rounded-2xl ring-1 ring-border/60 bg-surface/40 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <Label htmlFor="stake">Stake</Label>
              <span className="text-xs text-muted-foreground">Balance: <span className="text-foreground font-mono">{fmtMoney(balance)}</span></span>
            </div>
            <div className="flex gap-2">
              <Input id="stake" type="number" min={0.1} step={0.1} value={stake} onChange={(e) => setStake(Number(e.target.value))} />
              {[1, 5, 10, 50].map((v) => (
                <Button key={v} size="sm" variant="secondary" onClick={() => setStake(v)}>{v}</Button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="auto" className="flex items-center gap-2 text-sm">Auto cashout</Label>
              <Switch id="auto" checked={autoEnabled} onCheckedChange={setAutoEnabled} />
            </div>
            {autoEnabled && (
              <Input type="number" min={1.01} step={0.05} value={autoCashout} onChange={(e) => setAutoCashout(Number(e.target.value))} />
            )}

            {!activeBetId ? (
              <Button onClick={doPlace} disabled={busy || phase !== "betting"} className="w-full h-12 text-base font-bold bg-emerald-500 hover:bg-emerald-600 text-white shadow-lg">
                {phase === "betting" ? `Bet ${fmtMoney(stake)}` : phase === "running" ? "Round in progress…" : "Waiting…"}
              </Button>
            ) : (
              <Button onClick={doCashout} disabled={busy || phase !== "running"} className="w-full h-12 text-base font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-lg animate-pulse">
                Cash out @ {liveMult.toFixed(2)}x → {fmtMoney(stake * liveMult)}
              </Button>
            )}
            {mode === "live" && balance < 1 && (
              <Button variant="outline" onClick={() => navigate({ to: "/app/wallet" })} className="w-full">
                <ArrowDownToLine className="mr-1.5 h-4 w-4" /> Deposit to play live
              </Button>
            )}
          </div>

          <div className="rounded-2xl ring-1 ring-border/60 bg-surface/40 p-3">
            <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">My recent bets</div>
            <ul className="space-y-1 text-xs font-mono">
              {(myBets?.bets ?? []).slice(0, 8).map((b) => (
                <li key={b.id} className="flex justify-between">
                  <span>{fmtMoney(Number(b.stake))}</span>
                  <span className={b.status === "cashed_out" ? "text-emerald-400" : b.status === "lost" ? "text-rose-400" : "text-slate-400"}>
                    {b.status === "cashed_out" ? `+${fmtMoney(Number(b.payout))} @ ${Number(b.cashed_out_at).toFixed(2)}x`
                      : b.status === "lost" ? "lost" : "open"}
                  </span>
                </li>
              ))}
              {!myBets?.bets?.length && <li className="text-muted-foreground">No bets yet.</li>}
            </ul>
          </div>
        </div>
      </div>

      {/* Verify modal */}
      {verifyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setVerifyOpen(null)}>
          <div className="bg-surface-2 ring-1 ring-border/60 rounded-2xl p-5 max-w-md w-full text-xs space-y-2 font-mono" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold font-sans">Round #{verifyOpen.round_number} verification</h3>
              <span className={verifyOpen.valid ? "text-emerald-400" : "text-rose-400"}>{verifyOpen.valid ? "✓ Valid" : "✗ Invalid"}</span>
            </div>
            <Field label="Server seed" v={verifyOpen.server_seed} />
            <Field label="SHA-256 hash" v={verifyOpen.server_seed_hash} />
            <Field label="Client seed" v={verifyOpen.client_seed} />
            <Field label="Nonce" v={String(verifyOpen.nonce)} />
            <Field label="Recorded crash" v={`${verifyOpen.crash_multiplier.toFixed(2)}x`} />
            <Field label="Computed crash" v={`${(verifyOpen.computed ?? 0).toFixed(2)}x`} />
            <p className="text-muted-foreground font-sans pt-2">
              The server seed was committed (hashed) before the round started, then revealed after.
              Recompute: HMAC-SHA256(server_seed, client_seed:nonce) → first 13 hex → multiplier.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, v }: { label: string; v: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="break-all bg-black/30 rounded p-1.5">{v}</div>
    </div>
  );
}

// === Visuals ===

function MultDisplay({ phase, mult, countdown, round }: { phase: "betting" | "running" | "crashed"; mult: number; countdown: number; round: RoundDTO | null }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
      {phase === "betting" && (
        <>
          <div className="text-xs uppercase tracking-[0.3em] text-slate-400 mb-1">Next round in</div>
          <div className="text-6xl md:text-8xl font-bold font-mono text-white drop-shadow-lg">{countdown}s</div>
          <div className="text-xs text-slate-500 mt-1">Place your bets</div>
        </>
      )}
      {phase === "running" && (
        <div className="text-7xl md:text-9xl font-bold font-mono text-emerald-300 drop-shadow-[0_0_20px_rgba(16,185,129,0.5)]">
          {mult.toFixed(2)}x
        </div>
      )}
      {phase === "crashed" && (
        <>
          <div className="text-xs uppercase tracking-[0.3em] text-rose-400 mb-1">Flew away</div>
          <div className="text-7xl md:text-9xl font-bold font-mono text-rose-400 drop-shadow-[0_0_20px_rgba(244,63,94,0.5)]">
            {mult.toFixed(2)}x
          </div>
        </>
      )}
      <span className="sr-only">round {round?.round_number}</span>
    </div>
  );
}

function planeProgress(elapsed: number, phase: "betting" | "running" | "crashed", mult: number) {
  // Plane moves along a curved trajectory; X grows with time, Y rises with multiplier
  // After crash, plane flies off to top-right
  const t = phase === "running" ? elapsed / 1000 : phase === "crashed" ? timeForMultiplier(mult) / 1000 : 0;
  const xPct = phase === "betting" ? 8 : Math.min(82, 8 + t * 6); // cap so plane stays visible
  // Y in % from top: lower = higher in air. baseline 75% → up to 18%
  const m = Math.min(mult, 50);
  const yPct = phase === "betting" ? 75 : Math.max(18, 75 - Math.log(m) * 22);
  const tilt = phase === "betting" ? -10 : Math.min(45, 10 + Math.log(Math.max(1, m)) * 10);
  return { xPct, yPct, tilt };
}

function PlaneSprite({ elapsed, phase, mult }: { elapsed: number; phase: "betting" | "running" | "crashed"; mult: number }) {
  const { xPct, yPct, tilt } = planeProgress(elapsed, phase, mult);
  // After crash, fly off
  const flyOff = phase === "crashed";
  return (
    <img
      src={planeImg}
      alt="plane"
      className={`absolute h-16 md:h-20 w-auto pointer-events-none transition-all ${flyOff ? "duration-700 ease-in" : "duration-100 ease-linear"}`}
      style={{
        left: `${flyOff ? 110 : xPct}%`,
        top: `${flyOff ? -10 : yPct}%`,
        transform: `translate(-50%,-50%) rotate(${flyOff ? -25 : -tilt}deg)`,
        opacity: phase === "betting" ? 0.6 : 1,
        filter: phase === "running" ? "drop-shadow(0 4px 12px rgba(0,0,0,0.4))" : "none",
      }}
    />
  );
}

function Curve({ elapsed, phase, mult }: { elapsed: number; phase: "betting" | "running" | "crashed"; mult: number }) {
  // Build SVG path of the multiplier curve up to current point
  const samples = 60;
  const tMax = phase === "running" ? elapsed / 1000 : phase === "crashed" ? timeForMultiplier(mult) / 1000 : 0;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= samples; i++) {
    const ti = (i / samples) * tMax;
    const m = Math.exp(0.06 * ti);
    const x = phase === "betting" ? 8 : Math.min(82, 8 + ti * 6);
    const y = phase === "betting" ? 75 : Math.max(18, 75 - Math.log(Math.min(m, 50)) * 22);
    pts.push([x, y]);
  }
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0]} ${p[1]}`).join(" ") + ` L 8 75 Z`;
  const stroke = phase === "crashed" ? "#fb7185" : "#34d399";
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
      <defs>
        <linearGradient id="curveGrad" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor={stroke} stopOpacity="0" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <path d={d} fill="url(#curveGrad)" stroke={stroke} strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Sky({ elapsed, phase }: { elapsed: number; phase: "betting" | "running" | "crashed" }) {
  // Subtle moving stars
  const stars = useMemo(() => Array.from({ length: 40 }, (_, i) => ({
    x: (i * 137.5) % 100, y: (i * 53.7) % 100, s: 0.4 + ((i * 7) % 10) / 20,
  })), []);
  const offset = phase === "running" ? (elapsed / 30) % 100 : 0;
  return (
    <div className="absolute inset-0 overflow-hidden">
      {stars.map((st, i) => (
        <div key={i} className="absolute rounded-full bg-white/30" style={{
          left: `${(st.x - offset + 100) % 100}%`, top: `${st.y}%`,
          width: `${st.s * 2}px`, height: `${st.s * 2}px`,
        }} />
      ))}
    </div>
  );
}
