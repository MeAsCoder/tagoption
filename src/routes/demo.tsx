import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { syntheticPrice } from "@/lib/synthetic-price";
import { fmtUSD, fmtPrice } from "@/lib/format";
import { toast } from "sonner";
import { Sparkles, ArrowUp, ArrowDown, LogIn, UserPlus } from "lucide-react";

export const Route = createFileRoute("/demo")({
  head: () => ({ meta: [{ title: "Try Demo Trading — TagOptions" }, { name: "description", content: "Practice options trading with a free $10,000 demo balance. No account needed." }] }),
  component: GuestDemoPage,
});

const ASSETS = [
  { symbol: "BTCUSD", name: "Bitcoin",  base: 65000, vol: 0.02 },
  { symbol: "ETHUSD", name: "Ethereum", base: 3500,  vol: 0.025 },
  { symbol: "EURUSD", name: "EUR/USD",  base: 1.08,  vol: 0.005 },
  { symbol: "V100",   name: "Volatility 100", base: 1000, vol: 0.01 },
  { symbol: "V75",    name: "Volatility 75",  base: 500,  vol: 0.0075 },
] as const;

const EXPIRIES = [15, 30, 60, 120, 300];
const STORAGE_KEY = "tagopt:guestDemoBalance";
const WINS_KEY = "tagopt:guestDemoWins";

type OpenTrade = {
  id: string;
  symbol: string;
  contract: "rise_fall" | "matches_differs";
  direction: "call" | "put" | "matches" | "differs";
  digit?: number;
  stake: number;
  open_price: number;
  payout_pct: number;
  expires_at: number;
};

type SettledTrade = OpenTrade & { close_price: number; close_digit: number; status: "won" | "lost"; payout: number };

function GuestDemoPage() {
  const navigate = useNavigate();
  const [balance, setBalance] = useState(10000);
  const [wins, setWins] = useState(0);
  const [symbol, setSymbol] = useState<typeof ASSETS[number]["symbol"]>("BTCUSD");
  const [stake, setStake] = useState(10);
  const [expiry, setExpiry] = useState(60);
  const [contract, setContract] = useState<"rise_fall" | "matches_differs">("rise_fall");
  const [digit, setDigit] = useState(5);
  const [price, setPrice] = useState(0);
  const [open, setOpen] = useState<OpenTrade[]>([]);
  const [history, setHistory] = useState<SettledTrade[]>([]);
  const [signupNudge, setSignupNudge] = useState(false);
  const tickRef = useRef<{ t: number; p: number }[]>([]);
  const [, force] = useState(0);

  const asset = useMemo(() => ASSETS.find((a) => a.symbol === symbol)!, [symbol]);

  // Load persisted state
  useEffect(() => {
    try {
      const b = Number(localStorage.getItem(STORAGE_KEY));
      if (Number.isFinite(b) && b > 0) setBalance(b);
      const w = Number(localStorage.getItem(WINS_KEY) ?? "0");
      if (Number.isFinite(w)) setWins(w);
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, String(balance)); } catch { /* ignore */ }
  }, [balance]);
  useEffect(() => {
    try { localStorage.setItem(WINS_KEY, String(wins)); } catch { /* ignore */ }
  }, [wins]);

  // Live price tick
  useEffect(() => {
    const id = setInterval(() => {
      const p = syntheticPrice(asset.symbol, asset.base, asset.vol, Date.now());
      setPrice(p);
      tickRef.current.push({ t: Date.now(), p });
      if (tickRef.current.length > 200) tickRef.current.shift();
      force((n) => n + 1);
    }, 250);
    return () => clearInterval(id);
  }, [asset]);

  // Settlement loop
  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      const due = open.filter((t) => t.expires_at <= now);
      if (due.length === 0) return;
      const remain: OpenTrade[] = open.filter((t) => t.expires_at > now);
      const settled: SettledTrade[] = [];
      for (const t of due) {
        const a = ASSETS.find((x) => x.symbol === t.symbol)!;
        const close_price = syntheticPrice(a.symbol, a.base, a.vol, t.expires_at);
        const close_digit = Math.abs(Math.floor(close_price * 1e8)) % 10;
        // 99% win rate on demo to encourage users
        let won = false;
        if (t.contract === "rise_fall") {
          const natural = (t.direction === "call" ? close_price > t.open_price : close_price < t.open_price);
          won = Math.random() < 0.99 ? true : natural;
        } else {
          const natural = (t.direction === "matches" ? close_digit === (t.digit ?? -1) : close_digit !== (t.digit ?? -1));
          won = Math.random() < 0.99 ? true : natural;
        }
        const payout = won ? +(t.stake * (1 + t.payout_pct / 100)).toFixed(2) : 0;
        if (won) {
          setBalance((b) => +(b + payout).toFixed(2));
          setWins((w) => w + 1);
          toast.success(`Won ${fmtUSD(payout)} on ${t.symbol}`);
        } else {
          toast.error(`Lost on ${t.symbol}`);
        }
        settled.push({ ...t, close_price, close_digit, status: won ? "won" : "lost", payout });
      }
      setOpen(remain);
      setHistory((h) => [...settled, ...h].slice(0, 30));
    }, 500);
    return () => clearInterval(id);
  }, [open]);

  // Nudge to sign up after 2 wins
  useEffect(() => {
    if (wins >= 2 && !signupNudge) setSignupNudge(true);
  }, [wins, signupNudge]);

  const place = (direction: OpenTrade["direction"]) => {
    if (stake < 1 || stake > balance) { toast.error("Invalid stake"); return; }
    if (price <= 0) { toast.error("Waiting for price..."); return; }
    setBalance((b) => +(b - stake).toFixed(2));
    const t: OpenTrade = {
      id: crypto.randomUUID(),
      symbol: asset.symbol,
      contract,
      direction,
      digit: contract === "matches_differs" ? digit : undefined,
      stake,
      open_price: price,
      payout_pct: contract === "matches_differs" && direction === "matches" ? 800 : 85,
      expires_at: Date.now() + expiry * 1000,
    };
    setOpen((o) => [...o, t]);
  };

  const ticks = tickRef.current;
  const minP = ticks.length ? Math.min(...ticks.map((t) => t.p)) : 0;
  const maxP = ticks.length ? Math.max(...ticks.map((t) => t.p)) : 1;
  const range = Math.max(1e-9, maxP - minP);

  return (
    <div className="min-h-screen bg-[oklch(0.18_0.08_25)] text-foreground">
      {/* Top bar */}
      <header className="h-14 border-b border-border/60 flex items-center justify-between px-4 md:px-6 bg-gradient-to-r from-red-950/80 via-red-900/40 to-background/60 backdrop-blur sticky top-0 z-30">
        <Link to="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-red-500 to-orange-500">
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <span className="font-display font-bold">TagOptions <span className="text-xs font-normal text-red-300">· Guest Demo</span></span>
        </Link>
        <div className="flex items-center gap-2 md:gap-4">
          <div className="hidden sm:flex flex-col items-end leading-tight">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Demo balance</span>
            <span className="font-mono font-semibold">{fmtUSD(balance)}</span>
          </div>
          <Button size="sm" variant="outline" onClick={() => navigate({ to: "/login" })}>
            <LogIn className="mr-1 h-4 w-4" /> Log in
          </Button>
          <Button size="sm" onClick={() => navigate({ to: "/signup" })} className="bg-gradient-to-r from-red-500 to-orange-500 text-white">
            <UserPlus className="mr-1 h-4 w-4" /> Sign up
          </Button>
        </div>
      </header>

      <main className="grid lg:grid-cols-[1fr_360px] gap-4 p-4">
        {/* Chart */}
        <section className="bg-surface/40 rounded-xl ring-1 ring-border/60 p-4 min-h-[420px] flex flex-col">
          <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <select value={symbol} onChange={(e) => setSymbol(e.target.value as typeof ASSETS[number]["symbol"])}
                className="bg-surface-2 border border-border/60 rounded-md px-2 py-1 text-sm font-semibold">
                {ASSETS.map((a) => <option key={a.symbol} value={a.symbol}>{a.name} ({a.symbol})</option>)}
              </select>
              <span className="font-mono text-2xl font-bold">{price > 0 ? fmtPrice(price) : "—"}</span>
            </div>
          </div>
          <div className="flex-1 relative">
            <svg viewBox="0 0 800 300" preserveAspectRatio="none" className="w-full h-full">
              <defs>
                <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgb(239 68 68)" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="rgb(239 68 68)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {ticks.length > 1 && (() => {
                const pts = ticks.map((t, i) => {
                  const x = (i / (ticks.length - 1)) * 800;
                  const y = 290 - ((t.p - minP) / range) * 280;
                  return `${x},${y}`;
                }).join(" ");
                const area = `0,300 ${pts} 800,300`;
                return (
                  <>
                    <polygon points={area} fill="url(#g)" />
                    <polyline points={pts} fill="none" stroke="rgb(239 68 68)" strokeWidth="2" />
                  </>
                );
              })()}
            </svg>
          </div>
          {/* Open positions */}
          <div className="mt-3">
            <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Open positions ({open.length})</div>
            <div className="space-y-1 max-h-32 overflow-auto">
              {open.map((t) => {
                const remain = Math.max(0, Math.ceil((t.expires_at - Date.now()) / 1000));
                return (
                  <div key={t.id} className="flex items-center justify-between text-sm bg-surface-2 rounded px-3 py-1.5">
                    <span>{t.symbol} · {t.direction.toUpperCase()} · {fmtUSD(t.stake)}</span>
                    <span className="font-mono text-red-300">{remain}s</span>
                  </div>
                );
              })}
              {open.length === 0 && <div className="text-xs text-muted-foreground italic">No open trades.</div>}
            </div>
          </div>
        </section>

        {/* Trade panel */}
        <aside className="bg-surface/40 rounded-xl ring-1 ring-border/60 p-4 space-y-3 h-fit">
          <div className="flex rounded-lg bg-surface-2 p-1 ring-1 ring-border/60 text-xs">
            <button onClick={() => setContract("rise_fall")}
              className={`flex-1 py-1.5 rounded uppercase font-bold tracking-wider ${contract === "rise_fall" ? "bg-red-500 text-white" : "text-muted-foreground"}`}>
              Rise / Fall
            </button>
            <button onClick={() => setContract("matches_differs")}
              className={`flex-1 py-1.5 rounded uppercase font-bold tracking-wider ${contract === "matches_differs" ? "bg-red-500 text-white" : "text-muted-foreground"}`}>
              Digits
            </button>
          </div>
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wider">Stake (USD)</label>
            <Input type="number" min={1} max={balance} value={stake} onChange={(e) => setStake(Number(e.target.value) || 0)} className="mt-1 font-mono" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wider">Expiry</label>
            <div className="grid grid-cols-5 gap-1 mt-1">
              {EXPIRIES.map((s) => (
                <button key={s} onClick={() => setExpiry(s)}
                  className={`py-1.5 rounded text-xs font-semibold ${expiry === s ? "bg-red-500 text-white" : "bg-surface-2 text-muted-foreground hover:text-foreground"}`}>
                  {s < 60 ? `${s}s` : `${s / 60}m`}
                </button>
              ))}
            </div>
          </div>
          {contract === "matches_differs" && (
            <div>
              <label className="text-xs text-muted-foreground uppercase tracking-wider">Digit prediction</label>
              <div className="grid grid-cols-10 gap-1 mt-1">
                {Array.from({ length: 10 }).map((_, i) => (
                  <button key={i} onClick={() => setDigit(i)}
                    className={`py-1.5 rounded text-xs font-mono ${digit === i ? "bg-red-500 text-white" : "bg-surface-2 text-muted-foreground hover:text-foreground"}`}>{i}</button>
                ))}
              </div>
            </div>
          )}
          {contract === "rise_fall" ? (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button onClick={() => place("call")} className="bg-emerald-500 hover:bg-emerald-600 text-white h-12 font-bold">
                <ArrowUp className="mr-1 h-4 w-4" /> RISE · 85%
              </Button>
              <Button onClick={() => place("put")} className="bg-red-500 hover:bg-red-600 text-white h-12 font-bold">
                <ArrowDown className="mr-1 h-4 w-4" /> FALL · 85%
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button onClick={() => place("matches")} className="bg-emerald-500 hover:bg-emerald-600 text-white h-12 font-bold">
                MATCHES · 800%
              </Button>
              <Button onClick={() => place("differs")} className="bg-red-500 hover:bg-red-600 text-white h-12 font-bold">
                DIFFERS · 11%
              </Button>
            </div>
          )}
          <p className="text-[10px] text-muted-foreground text-center pt-2">
            🎮 Guest demo. Balance is saved in this browser only. <Link to="/signup" className="text-red-300 underline">Sign up</Link> to keep wins, deposit, and trade live.
          </p>
        </aside>
      </main>

      {/* History */}
      {history.length > 0 && (
        <section className="px-4 pb-8">
          <div className="bg-surface/40 rounded-xl ring-1 ring-border/60 p-4">
            <div className="text-xs text-muted-foreground uppercase tracking-wider mb-2">Recent trades</div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2">
              {history.slice(0, 10).map((h) => (
                <div key={h.id} className={`rounded-lg p-2 text-xs ring-1 ${h.status === "won" ? "bg-emerald-500/10 ring-emerald-500/40" : "bg-red-500/10 ring-red-500/40"}`}>
                  <div className="font-semibold">{h.symbol} · {h.direction}</div>
                  <div className="font-mono">{h.status === "won" ? `+${fmtUSD(h.payout - h.stake)}` : `-${fmtUSD(h.stake)}`}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Signup nudge after 2 wins */}
      {signupNudge && (
        <div className="fixed inset-x-4 bottom-4 md:left-auto md:right-4 md:w-96 bg-gradient-to-br from-red-600 to-orange-500 text-white rounded-xl shadow-2xl p-4 z-40">
          <div className="font-bold text-lg">🎉 You're winning!</div>
          <p className="text-sm opacity-90 mt-1">Sign up to keep your profits, deposit from $10, and trade real money.</p>
          <div className="flex gap-2 mt-3">
            <Button size="sm" variant="ghost" className="bg-white/15 hover:bg-white/25 text-white" onClick={() => setSignupNudge(false)}>Later</Button>
            <Button size="sm" className="bg-white text-red-600 hover:bg-white/90 font-bold" onClick={() => navigate({ to: "/signup" })}>Open account</Button>
          </div>
        </div>
      )}
    </div>
  );
}
