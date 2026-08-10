import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { placeTrade, settleDueTrades, getAssets, getOpenTrades, getRecentSettledTrades } from "@/api/trades.functions";
import { syntheticPrice } from "@/lib/synthetic-price";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtUSD, fmtPrice } from "@/lib/format";
import { toast } from "sonner";
import { CONTRACT_GROUPS, lastDigit, payoutMultiplier, type ContractType, type Direction } from "@/lib/contracts";
import { TIMEFRAMES, generateHistoricalCandles, type Tick, type Timeframe, type ChartOHLC, type ChartPoint, toChartTime } from "@/lib/candles";
import { LiveChart, type LiveChartMode } from "@/components/trade/LiveChart";
import { CandlestickChart, LineChart as LineIcon, AreaChart as AreaIcon, BarChart2 } from "lucide-react";
import { useMode } from "@/lib/mode-context";
import { useCurrency } from "@/lib/currency-context";

export const Route = createFileRoute("/app/trade")({
  component: TradePage,
});

const EXPIRIES = [15, 30, 60, 120, 300, 600];

function TradePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const placeFn = useServerFn(placeTrade);
  const settleFn = useServerFn(settleDueTrades);
  const assetsFn = useServerFn(getAssets);
  const openTradesFn = useServerFn(getOpenTrades);
  const recentSettledFn = useServerFn(getRecentSettledTrades);

  const { data: assets } = useQuery({
    queryKey: ["assets"],
    queryFn: async () => {
      const { assets } = await assetsFn({});
      return assets;
    },
    staleTime: 60 * 1000,
  });

  const { mode: accountType, setMode: setAccountType, bumpDemoWin } = useMode();
  const { fmtMoney } = useCurrency();
  const [symbol, setSymbol] = useState<string>("R_25");
  const [stake, setStake] = useState(10);
  const lastSeenSettledRef = useRef<Set<string>>(new Set());
  const [expiry, setExpiry] = useState(60);
  const [contractType, setContractType] = useState<ContractType>("even_odd");
  const [chartMode, setChartMode] = useState<LiveChartMode>("line");
  const [timeframe, setTimeframe] = useState<Timeframe>("1s");
  // Dual-state for the chart — historicalData for candles, activeBuffer for line/tick views
  const [historicalData, setHistoricalData] = useState<ChartOHLC[]>([]);
  const [activeBuffer, setActiveBuffer]     = useState<ChartPoint[]>([]);
  const [barrierOffsetPct, setBarrierOffsetPct] = useState(0.1); // % of spot
  const [digitPick, setDigitPick] = useState(5);
  const [tradeMode, setTradeMode] = useState<"manual" | "auto">("manual");
  const [targetProfit, setTargetProfit] = useState(200);
  const [stopLoss, setStopLoss] = useState(999);
  const [multiplier, setMultiplier] = useState(2);
  const [isBotRunning, setIsBotRunning] = useState(false);
  const [botDirection, setBotDirection] = useState<Direction | null>(null);
  const [busy, setBusy] = useState(false);

  const [price, setPrice] = useState<number | null>(null);
  const ticksRef = useRef<Tick[]>([]);
  // Legacy tick array — still used by DigitTicker
  const [candles, setCandles] = useState<{ t: number; o: number; h: number; l: number; c: number }[]>([]);

  const asset = useMemo(() => assets?.find((a) => a.symbol === symbol), [assets, symbol]);
  const group = CONTRACT_GROUPS.find((g) => g.id === contractType)!;

  const { data: profile } = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("*").eq("id", user!.id).single();
      return data;
    },
  });

  const { data: openTrades = [] } = useQuery({
    queryKey: ["open-trades", user?.id],
    enabled: !!user,
    refetchInterval: 2000,
    queryFn: async () => {
      try {
        const { trades } = await openTradesFn({});
        return trades;
      } catch { return []; }
    },
  });

  // Instant deterministic backfill whenever symbol or timeframe changes (volatility indices only)
  useEffect(() => {
    if (!asset) return;
    ticksRef.current = [];
    setCandles([]);

    const tf = TIMEFRAMES[timeframe];
    const hist = generateHistoricalCandles(asset as any, timeframe, 100);
    setHistoricalData(hist);

    // For line views, seed the activeBuffer with close prices from history
    if (tf.type === "line") {
      setActiveBuffer(hist.map((c) => ({ time: c.time, value: c.close })));
    } else {
      setActiveBuffer([]);
    }
  }, [asset, timeframe]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live tick stream
  useEffect(() => {
    if (!asset) return;
    setPrice(null);
    let cancelled = false;
    let ws: WebSocket | null = null;

    const onTick = (p: number) => {
      const t = Date.now();
      setPrice(p);
      ticksRef.current.push({ t, p });
      if (ticksRef.current.length > 5000) ticksRef.current = ticksRef.current.slice(-5000);

      const tf      = TIMEFRAMES[timeframe];
      const bucketMs  = tf.ms;
      const bucketTime = t - (t % bucketMs);
      const scaledTime = toChartTime(bucketTime, tf);

      if (tf.type === "line") {
        // ── Line/Tick view: push to activeBuffer ──────────────────────────────
        setActiveBuffer((prev) => {
          const last = prev[prev.length - 1];
          // Same bucket slot — update value in place
          if (last && last.time === scaledTime) {
            return [...prev.slice(0, -1), { time: scaledTime, value: p }];
          }
          const next = [...prev, { time: scaledTime, value: p }];
          return next.length > 200 ? next.slice(-200) : next;
        });
      } else {
        // ── Candle view: update historicalData ────────────────────────────────
        setHistoricalData((prev) => {
          if (!prev.length) return prev;
          const last = prev[prev.length - 1];
          if (last.time === scaledTime) {
            const upd: ChartOHLC = { ...last, high: Math.max(last.high, p), low: Math.min(last.low, p), close: p };
            return [...prev.slice(0, -1), upd];
          }
          if (scaledTime > last.time) {
            const next: ChartOHLC = { time: scaledTime, open: p, high: p, low: p, close: p };
            const arr = [...prev, next];
            return arr.length > 200 ? arr.slice(-200) : arr;
          }
          return prev;
        });
        // Also keep legacy candles for DigitTicker
        setCandles((prev) => {
          if (!prev.length) return prev;
          const bucket = bucketTime;
          const last = prev[prev.length - 1];
          if (bucket === last.t) {
            return [...prev.slice(0, -1), { ...last, h: Math.max(last.h, p), l: Math.min(last.l, p), c: p }];
          }
          if (bucket > last.t) {
            const arr = [...prev, { t: bucket, o: p, h: p, l: p, c: p }];
            return arr.length > 200 ? arr.slice(-200) : arr;
          }
          return prev;
        });
      }
    };

    if (asset.price_source === "binance" && asset.binance_symbol) {
      ws = new WebSocket(`wss://stream.binance.com:9443/ws/${asset.binance_symbol.toLowerCase()}@trade`);
      ws.onmessage = (e) => {
        try {
          const d = JSON.parse(e.data) as { p: string };
          const p = Number(d.p);
          if (Number.isFinite(p) && !cancelled) onTick(p);
        } catch { /* ignore */ }
      };
    } else {
      // 10 FPS local generation - zero network latency, perfectly matched with backend!
      const tick = () => {
        if (!cancelled) {
          const p = syntheticPrice(asset.symbol, Number(asset.base_price), Number(asset.volatility), Date.now());
          onTick(p);
        }
      };
      tick();
      const id = setInterval(tick, 250); // Throttled to 4 updates per second (250ms) to ensure butter-smooth rendering without dropping browser frames.
      return () => { cancelled = true; clearInterval(id); };
    }

    return () => { cancelled = true; ws?.close(); };
  }, [asset, timeframe]); // Removed priceFn dependency as it's no longer needed for ticks

  // Auto-settle due trades + detect demo wins to bump prompt counter
  useEffect(() => {
    if (!user) return;
    const id = setInterval(async () => {
      try {
        const r = await settleFn({});
        if (r.settled > 0) {
          // Fetch the just-settled trades to check for demo wins
          const { trades: justSettled } = await recentSettledFn({});
          for (const t of justSettled ?? []) {
            if (lastSeenSettledRef.current.has(t.id)) continue;
            lastSeenSettledRef.current.add(t.id);
            if (t.account_type === "demo" && t.status === "won") bumpDemoWin();
          }
          qc.invalidateQueries({ queryKey: ["open-trades", user.id] });
          qc.invalidateQueries({ queryKey: ["profile", user.id] });
          qc.invalidateQueries({ queryKey: ["recent-trades", user.id] });
        }
      } catch { /* ignore */ }
    }, 2000);
    return () => clearInterval(id);
  }, [user, settleFn, qc, bumpDemoWin]);

  // Bot Logic (Martingale)
  const botStakeRef = useRef(stake);
  useEffect(() => {
    if (!isBotRunning || !user || busy || !asset) return;
    const activeBotTrades = openTrades.length;
    if (activeBotTrades > 0) return; // Wait for current trade to settle
    
    // Quick delay before placing next trade to make it look natural
    const id = setTimeout(async () => {
      try {
        // Find last settled trade to determine martingale stake
        const { trades: justSettled } = await recentSettledFn({});
        const last = justSettled?.[0];
        
        let nextStake = botStakeRef.current;
        if (last && !lastSeenSettledRef.current.has("bot_" + last.id)) {
          lastSeenSettledRef.current.add("bot_" + last.id);
          if (last.status === "won") {
            nextStake = stake; // Reset to base stake
          } else if (last.status === "lost") {
            nextStake = nextStake * 2; // Martingale double
          }
          botStakeRef.current = nextStake;
        }

        // Place a trade using the selected direction
        const dirs: Direction[] = group.sides.map(s => s.dir);
        const dirToUse = botDirection && dirs.includes(botDirection) ? botDirection : dirs[0];
        
        await placeFn({
          data: {
            asset_symbol: asset.symbol,
            contract_type: contractType,
            direction: dirToUse,
            stake: nextStake,
            expiry_seconds: expiry,
            account_type: accountType,
            barrier_offset: undefined,
            digit_prediction: group.needsDigit ? digitPick : undefined,
          },
        });
        qc.invalidateQueries({ queryKey: ["open-trades", user.id] });
        qc.invalidateQueries({ queryKey: ["profile", user.id] });
      } catch (e) {
        setIsBotRunning(false); // Stop bot on error (e.g. insufficient funds)
        toast.error("Auto-trading bot stopped: " + ((e as Error).message || "Unknown error"));
      }
    }, 1500);
    return () => clearTimeout(id);
  }, [isBotRunning, openTrades.length, user, busy, asset, contractType, expiry, accountType, group, barrierOffsetPct, digitPick, stake, placeFn, recentSettledFn, qc]);

  // Reset contract-specific inputs on group change
  useEffect(() => {
    if (group.needsBarrier) setBarrierOffsetPct(0.1);
    if (group.needsDigit) setDigitPick(5);
  }, [contractType, group.needsBarrier, group.needsDigit]);

  const place = async (direction: Direction) => {
    if (!asset) return;
    // Pre-flight balance check for live trades
    if (accountType === "live" && Number(profile?.balance ?? 0) < stake) {
      toast.error("Insufficient balance. Please deposit funds to place a live trade.", {
        description: "Redirecting you to the deposit page…",
      });
      setTimeout(() => navigate({ to: "/app/wallet" }), 900);
      return;
    }
    setBusy(true);
    try {
      await placeFn({
        data: {
          asset_symbol: asset.symbol,
          contract_type: contractType,
          direction,
          stake,
          expiry_seconds: expiry,
          account_type: accountType,
          barrier_offset: undefined,
          digit_prediction: group.needsDigit ? digitPick : undefined,
        },
      });
      toast.success(`${group.label} · ${direction.toUpperCase()} · ${fmtUSD(stake)} · ${expiry < 60 ? expiry + "s" : expiry / 60 + "m"}`);
      qc.invalidateQueries({ queryKey: ["profile", user?.id] });
      qc.invalidateQueries({ queryKey: ["open-trades", user?.id] });
    } catch (e) {
      const msg = (e as Error).message || "";
      if (accountType === "live" && /insufficient|balance|funds/i.test(msg)) {
        toast.error("Insufficient balance. Please deposit funds to place a live trade.", {
          description: "Redirecting you to the deposit page…",
        });
        setTimeout(() => navigate({ to: "/app/wallet" }), 900);
      } else {
        toast.error(msg || "Could not place trade");
      }
    } finally { setBusy(false); }
  };

  const balance = accountType === "live" ? Number(profile?.balance ?? 0) : Number(profile?.demo_balance ?? 0);
  const basePayout = Number(asset?.payout_pct ?? 0);
  // Compute display payout per side for current group
  const sidePayouts = group.sides.map((s) => ({
    ...s,
    pct: +(basePayout * payoutMultiplier(contractType, s.dir, group.needsDigit ? digitPick : null)).toFixed(1),
  }));

  // Display barrier preview
  const displayBarrier = useMemo(() => {
    if (!group.needsBarrier || price == null) return null;
    return +(price * (1 + barrierOffsetPct / 100)).toFixed(8);
  }, [group.needsBarrier, price, barrierOffsetPct]);

  const currentDigit = price != null ? lastDigit(price) : null;

  return (
    <div className="flex flex-col lg:grid lg:grid-cols-[220px_1fr_280px] h-full max-w-full overflow-hidden bg-[#141722] lg:bg-trade-bg">
      {/* Column 1: Left — Open/Closed trades panel */}
      <aside className="hidden lg:flex flex-col h-full border-r border-trade-border bg-trade-panel overflow-hidden">
        <div className="flex border-b border-trade-border shrink-0">
          {["Open", "Closed", "Transactions"].map((tab) => (
            <button key={tab}
              className={`flex-1 py-2.5 text-[11px] font-bold uppercase tracking-wider border-b-2 transition-colors ${
                tab === "Open"
                  ? "border-primary text-primary bg-primary/5"
                  : "border-transparent text-trade-muted hover:text-trade-text"
              }`}>
              {tab} {tab === "Open" ? `(${openTrades?.length ?? 0})` : tab === "Closed" ? "(0)" : ""}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto">
          {!openTrades?.length ? (
            <div className="flex flex-col items-center justify-center h-full text-center p-6 text-trade-muted gap-3">
              <div className="w-10 h-10 rounded-full border border-trade-border grid place-items-center">
                <span className="text-lg">⏱</span>
              </div>
              <div>
                <div className="text-sm font-medium text-trade-text">No open positions</div>
                <div className="text-xs mt-1 opacity-60">Your active trades will appear here</div>
              </div>
            </div>
          ) : (
            openTrades.map((t) => <OpenTradeRow key={t.id} t={t} />)
          )}
        </div>
        <div className="shrink-0 border-t border-trade-border px-3 py-2 text-[10px] text-trade-muted">
          {openTrades?.length ?? 0} open positions
        </div>
      </aside>

      {/* Column 2: Chart area — shrinks on mobile, fills space on desktop */}
      <div className="flex flex-col min-h-0 lg:p-3 lg:pr-0 lg:gap-2 overflow-hidden shrink-0 lg:flex-1">
        {/* Mobile Live / Demo toggle — always visible on mobile */}
        <div className="flex lg:hidden items-center shrink-0 bg-[#0a0c14] border-b border-white/5">
          <button
            onClick={() => setAccountType("live")}
            className={`flex-1 py-2.5 text-xs font-bold tracking-wide flex items-center justify-center gap-1.5 transition-all duration-200 border-b-2 ${
              accountType === "live"
                ? "border-emerald-500 text-emerald-400 bg-emerald-500/8"
                : "border-transparent text-white/30 hover:text-white/60"
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full transition-all ${accountType === "live" ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" : "bg-white/20"}`} />
            REAL
          </button>
          <div className="w-px h-5 bg-white/8 shrink-0" />
          <button
            onClick={() => setAccountType("demo")}
            className={`flex-1 py-2.5 text-xs font-bold tracking-wide flex items-center justify-center gap-1.5 transition-all duration-200 border-b-2 ${
              accountType === "demo"
                ? "border-orange-400 text-orange-400 bg-orange-400/8"
                : "border-transparent text-white/30 hover:text-white/60"
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full transition-all ${accountType === "demo" ? "bg-orange-400 shadow-[0_0_6px_rgba(251,146,60,0.8)]" : "bg-white/20"}`} />
            DEMO
          </button>
        </div>

        {/* Mobile Contract Types */}
        <div className="flex lg:hidden items-center gap-0 border-b border-white/5 bg-[#0d0f18] shrink-0 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
          {CONTRACT_GROUPS.map((g) => {
            let icon = "◎";
            if (g.id === "even_odd") icon = "▦";
            if (g.id === "over_under") icon = "⇅";
            const isActive = contractType === g.id;
            return (
              <button key={g.id} onClick={() => setContractType(g.id)}
                className={`flex-1 whitespace-nowrap px-3 py-3 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all duration-200 border-b-2 ${
                  isActive
                    ? "border-blue-500 text-blue-400 bg-blue-500/5"
                    : "border-transparent text-white/35 hover:text-white/60 hover:bg-white/3"
                }`}>
                <span className={`text-[12px] transition-transform duration-200 ${isActive ? "scale-110" : ""}`}>{icon}</span> {g.label}
              </button>
            );
          })}
        </div>

        {/* Toolbar (Desktop Only) */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          {/* Asset selector */}
          <div className="flex items-center bg-trade-panel border border-trade-border rounded-lg overflow-hidden">
            <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className="bg-transparent px-3 py-2 text-sm font-bold outline-none cursor-pointer text-trade-text">
              {assets?.map((a) => <option key={a.symbol} value={a.symbol}>{a.name || a.symbol}</option>)}
            </select>
          </div>

          {/* Chart mode */}
          <div className="flex items-center gap-0.5 bg-trade-panel border border-trade-border rounded-lg p-1 shrink-0">
            {([
              { id: "candle" as const, Icon: CandlestickChart, label: "Candle" },
              { id: "line" as const, Icon: LineIcon, label: "Line" },
              { id: "area" as const, Icon: AreaIcon, label: "Area" },
            ]).map(({ id, Icon, label }) => (
              <button key={id} onClick={() => setChartMode(id)} title={label}
                className={`p-1.5 rounded-md transition-colors ${
                  chartMode === id
                    ? "bg-blue-600/30 text-blue-400"
                    : "text-trade-muted hover:text-trade-text"
                }`}>
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </div>

          {/* ── Timeframe pill selector + progress bar ─────────────────── */}
          <div className="flex flex-col gap-0.5 min-w-0 flex-1">
            <div className="flex items-center gap-0.5 bg-trade-panel border border-trade-border rounded-lg p-0.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
              {(Object.entries(TIMEFRAMES) as [Timeframe, typeof TIMEFRAMES[Timeframe]][]).map(([id, tf]) => (
                <button
                  key={id}
                  onClick={() => setTimeframe(id as Timeframe)}
                  className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wide whitespace-nowrap transition-all ${
                    timeframe === id
                      ? "bg-blue-600 text-white shadow-md shadow-blue-900/30"
                      : "text-trade-muted hover:text-trade-text hover:bg-trade-active"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
            {/* Smooth progress bar showing how far through the current bucket we are */}
            {TIMEFRAMES[timeframe].ms >= 60000 && <TimeframeProgressBar timeframe={timeframe} />}
          </div>

          {/* Live price pill */}
          <div className="ml-auto shrink-0">
            <div className="font-mono text-lg font-bold bg-trade-panel text-trade-text px-3 py-1.5 rounded-lg border border-trade-border tabular-nums">
              {price !== null ? fmtPrice(price, asset?.category) : "—"}
            </div>
          </div>
        </div>

        {/* Chart — compressed on mobile, fills remaining height on desktop */}
        <div className="lg:rounded-xl border-y lg:border border-white/5 bg-[#0e1015] lg:bg-trade-bg min-h-0 overflow-hidden relative" style={{ height: 'var(--chart-h, 260px)', maxHeight: 'var(--chart-h, 260px)' }} data-mobile-chart>
          <div className="absolute inset-0 z-0">
            <LiveChart
              historicalData={historicalData}
              activeBuffer={activeBuffer}
              livePrice={price}
              symbolKey={`${symbol}-${timeframe}-${chartMode}`}
              mode={chartMode}
              timeframe={timeframe}
              category={asset?.category}
              barrier={group.needsBarrier ? displayBarrier : null}
            />
          </div>

          {/* Asset chip — top left overlay */}
          <div className="absolute top-2 lg:top-3 left-2 lg:left-3 z-10 bg-[#1f2331]/95 border border-white/10 rounded-lg px-3 py-2 flex items-center gap-2 shadow-[0_4px_12px_rgba(0,0,0,0.3)] relative overflow-hidden cursor-pointer hover:bg-[#1f2331]">
            <div className="flex items-center gap-2 pointer-events-none">
              <BarChart2 className="w-4 h-4 text-[#3b82f6]" />
              <div className="flex flex-col leading-tight">
                <span className="text-[11px] lg:text-xs font-bold text-white">
                  {asset?.name?.includes("Volatility") 
                    ? `Vol ${asset.name.match(/\d+/)?.[0] || ""}${asset.name.includes("1s") ? " (1s)" : ""}`
                    : asset?.name || symbol}
                </span>
                {price != null && (
                  <div className="flex items-center gap-1 text-[10px] font-mono mt-0.5">
                    <span className="text-trade-muted">{fmtPrice(price, asset?.category)}</span>
                    <span className={price >= (historicalData[0]?.open ?? price) ? "text-emerald-500" : "text-red-500"}>
                      {price >= (historicalData[0]?.open ?? price) ? "+" : ""}{((price - (historicalData[0]?.open ?? price)) / (historicalData[0]?.open ?? price) * 100).toFixed(2)}%
                    </span>
                  </div>
                )}
              </div>
            </div>
            <div className="text-trade-muted ml-1 text-xs pointer-events-none">⌄</div>
            
            {/* Invisible native select dropdown to capture taps and switch asset */}
            <select 
              value={symbol} 
              onChange={(e) => setSymbol(e.target.value)} 
              className="absolute inset-0 opacity-0 w-full h-full cursor-pointer lg:hidden"
            >
              {assets?.map((a) => (
                <option key={a.symbol} value={a.symbol}>{a.name || a.symbol}</option>
              ))}
            </select>
          </div>

          <div className="absolute top-2 right-2 z-10 bg-[#1f2331] text-white font-bold border border-white/10 rounded-md px-2 py-1 text-[10px] shadow-sm lg:hidden">100%</div>

          {/* Zoom buttons — left overlay */}
          <div className="absolute left-2 lg:left-3 top-1/2 -translate-y-1/2 z-10 flex flex-col shadow-md rounded-lg pointer-events-auto">
            <button
              onClick={() => (document.querySelector('.tv-lightweight-charts canvas') as HTMLElement | null)?.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, bubbles: true }))}
              className="w-8 h-8 bg-[#1f2331] text-white hover:bg-[#3b82f6] grid place-items-center text-xl font-light rounded-t-lg transition-colors"
              title="Zoom in"
            >+</button>
            <div className="w-8 h-px bg-white/10" />
            <button
              onClick={() => (document.querySelector('.tv-lightweight-charts canvas') as HTMLElement | null)?.dispatchEvent(new WheelEvent('wheel', { deltaY: 200, bubbles: true }))}
              className="w-8 h-8 bg-[#1f2331] text-white hover:bg-[#3b82f6] grid place-items-center text-xl font-light rounded-b-lg transition-colors"
              title="Zoom out"
            >−</button>
          </div>


        </div>

        {/* Tick Selector strictly decoupled from chart, sitting on solid background below the graph column */}
        {(group.id === "even_odd" || group.id === "matches_differs" || group.id === "over_under") && (
          <div className="w-full overflow-x-auto bg-[#0d0f18] lg:bg-[#141722] border-b border-white/5 py-2 lg:py-3 lg:px-4 shrink-0 flex justify-center z-20" style={{ scrollbarWidth: 'none' }}>
            <DigitTicker ticks={ticksRef.current} compact />
          </div>
        )}
      </div>

      {/* Column 3: Trade Controls — expands on mobile to fill blank space, fixed width on desktop */}
      <aside className="bg-[#141722] lg:bg-trade-panel flex flex-col shadow-[0_-10px_40px_rgba(0,0,0,0.2)] lg:shadow-xl overflow-hidden lg:border-l border-trade-border flex-1 lg:shrink-0 z-20 w-full lg:w-[280px] pb-[60px] lg:pb-0">

        {/* Trade config — fills space on mobile; scrollable internally so controls never disappear on tiny screens */}
        <div className="flex-1 min-h-0 lg:p-4 flex flex-col justify-around lg:justify-start gap-2 lg:gap-5 pb-1 lg:pb-0 pt-1 lg:pt-0 overflow-y-auto lg:overflow-hidden" style={{ scrollbarWidth: 'none' }}>
          
          {/* Top toggles (Auto/Manual) */}
          <div className="px-3 lg:px-0">
            <div className="flex bg-white/5 lg:bg-trade-bg p-1 lg:p-1 rounded-2xl gap-1">
              <button
                onClick={() => setTradeMode("auto")}
                className={`flex-1 py-2.5 lg:py-1.5 text-xs lg:text-sm font-bold rounded-xl transition-all duration-200 ${
                  tradeMode === "auto"
                    ? "bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-lg shadow-blue-900/40"
                    : "text-white/40 hover:text-white/70 hover:bg-white/5"
                }`}
              >AUTO</button>
              <button
                onClick={() => setTradeMode("manual")}
                className={`flex-1 py-2.5 lg:py-1.5 text-xs lg:text-sm font-bold rounded-xl transition-all duration-200 ${
                  tradeMode === "manual"
                    ? "bg-gradient-to-r from-blue-600 to-blue-500 text-white shadow-lg shadow-blue-900/40"
                    : "text-white/40 hover:text-white/70 hover:bg-white/5"
                }`}
              >MANUAL</button>
            </div>
          </div>

          {/* Contract Types group (Desktop Only) */}
          <div className="hidden lg:block">
            <div className="grid grid-cols-3 gap-1">
              {CONTRACT_GROUPS.map((g) => (
                <button key={g.id} onClick={() => setContractType(g.id)}
                  className={`rounded py-2 text-[10px] font-bold border ${contractType === g.id ? "bg-primary/10 text-primary border-primary/50" : "bg-trade-bg border-transparent text-trade-muted hover:border-trade-border"}`}>
                  {g.label}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-trade-muted mt-2">{group.sub}</p>
          </div>

          <div className="hidden lg:block w-full h-px bg-trade-border" />

          {/* Stake Amount (Mobile Optimized) */}
          <div className="px-3 lg:px-0 space-y-2.5 lg:space-y-4">
            
            <div className="flex items-center justify-between gap-2 lg:gap-0">
              <button
                onClick={() => setStake(Math.max(1, stake - 1))}
                className="w-[44px] h-[44px] lg:w-8 lg:h-8 flex items-center justify-center bg-white/5 hover:bg-white/10 active:scale-95 rounded-2xl text-white/60 hover:text-white font-bold text-2xl transition-all duration-150 shrink-0 border border-white/5"
              >−</button>
              
              <div className="flex-1 h-[44px] lg:h-12 border border-blue-500/30 bg-blue-500/5 rounded-2xl flex items-center justify-center relative overflow-hidden shadow-[0_0_12px_rgba(59,130,246,0.1)]">
                <span className="text-[8px] text-blue-400 font-bold tracking-[0.2em] uppercase absolute top-[4px]">Stake</span>
                <div className="flex items-center justify-center w-full px-4 mt-2">
                   <span className="text-blue-400 text-sm font-bold mr-1">$</span>
                   <input type="number" min={1} className="w-16 bg-transparent text-center outline-none text-white font-mono text-lg font-bold appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" value={stake} onChange={(e) => setStake(Math.max(1, Number(e.target.value) || 0))} />
                </div>
              </div>

              <button
                onClick={() => setStake(stake + 1)}
                className="w-[44px] h-[44px] lg:w-8 lg:h-8 flex items-center justify-center bg-white/5 hover:bg-white/10 active:scale-95 rounded-2xl text-white/60 hover:text-white font-bold text-2xl transition-all duration-150 shrink-0 border border-white/5"
              >+</button>
            </div>
            
            <div className="grid grid-cols-6 gap-1.5 lg:gap-2">
              {[1, 5, 10, 25, 50, 100].map((v) => (
                <button key={v} onClick={() => setStake(v)}
                  className={`rounded-xl py-1.5 text-[10px] font-bold transition-all duration-150 active:scale-95 ${
                    stake === v
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-900/30'
                      : 'bg-white/5 text-white/40 hover:bg-white/10 hover:text-white/70 border border-white/5'
                  }`}>
                  ${v}
                </button>
              ))}
            </div>

            <div className="hidden lg:flex justify-between items-center mt-3 text-sm">
              <span className="text-trade-muted text-xs">Payout</span>
              <span className="font-bold font-mono text-trade-text">{fmtMoney(stake * (1 + (sidePayouts[0]?.pct || 0) / 100))} USD</span>
            </div>
          </div>

          <div className="hidden lg:block w-full h-px bg-trade-border" />

          {tradeMode === "auto" ? (
            <div className="grid grid-cols-3 gap-2 px-3 lg:px-0">
              <div className="border border-white/5 rounded-xl bg-transparent lg:bg-trade-bg flex flex-col items-center justify-center relative h-[40px]">
                <span className="text-[7px] text-emerald-500 font-bold uppercase tracking-widest absolute top-1">TARGET PROFIT</span>
                <div className="flex items-center justify-center w-full mt-2.5 font-mono font-bold text-white">
                  <span className="text-emerald-500 mr-1 text-[9px]">$</span>
                  <input type="number" className="w-10 bg-transparent outline-none text-white text-center text-sm appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" value={targetProfit} onChange={(e) => setTargetProfit(Number(e.target.value))} />
                </div>
              </div>
              <div className="border border-white/5 rounded-xl bg-transparent lg:bg-trade-bg flex flex-col items-center justify-center relative h-[40px]">
                <span className="text-[7px] text-red-500 font-bold uppercase tracking-widest absolute top-1">STOP LOSS</span>
                <div className="flex items-center justify-center w-full mt-2.5 font-mono font-bold text-white">
                  <span className="text-red-500 mr-1 text-[9px]">$</span>
                  <input type="number" className="w-10 bg-transparent outline-none text-white text-center text-sm appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" value={stopLoss} onChange={(e) => setStopLoss(Number(e.target.value))} />
                </div>
              </div>
              <div className="border border-white/5 rounded-xl bg-transparent lg:bg-trade-bg flex flex-col items-center justify-center relative h-[40px]">
                <span className="text-[7px] text-orange-500 font-bold uppercase tracking-widest absolute top-1">MULTIPLIER</span>
                <div className="flex items-center justify-center w-full mt-2.5 font-mono font-bold text-white">
                  <span className="text-orange-500 mr-1 text-[9px]">x</span>
                  <input type="number" className="w-10 bg-transparent outline-none text-white text-center text-sm appearance-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" value={multiplier} onChange={(e) => setMultiplier(Number(e.target.value))} />
                </div>
              </div>
            </div>
          ) : (
            <div className="hidden lg:block px-2 lg:px-0">
              <label className="text-[10px] font-bold text-trade-muted uppercase tracking-wider mb-2 hidden lg:block">Duration</label>
              <div className="grid grid-cols-6 gap-1">
                {EXPIRIES.map((s) => (
                  <button key={s} onClick={() => setExpiry(s)}
                    className={`rounded py-1.5 lg:py-1 text-[11px] lg:text-[10px] font-bold border ${expiry === s ? "bg-primary text-primary-foreground border-primary" : "border-transparent bg-trade-bg text-trade-muted hover:bg-trade-active"}`}>
                    {s < 60 ? `${s}s` : `${s / 60}m`}
                  </button>
                ))}
              </div>
            </div>
          )}

          {group.needsDigit && (
            <div className="px-2 lg:px-0">
              <label className="hidden lg:block text-[10px] font-bold text-trade-muted uppercase tracking-wider mb-2">Pick a digit</label>
              <div className="grid grid-cols-10 gap-1">
                {Array.from({ length: 10 }, (_, d) => (
                  <button key={d} onClick={() => setDigitPick(d)}
                    className={`aspect-square rounded-xl text-xs font-bold font-mono transition-all duration-150 active:scale-90 ${
                      digitPick === d
                        ? "bg-gradient-to-b from-blue-500 to-blue-700 text-white shadow-md shadow-blue-900/40 ring-1 ring-blue-400/30"
                        : "bg-white/5 text-white/50 hover:bg-blue-500/20 hover:text-white border border-white/5"
                    }`}>
                    {d}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Action buttons — always visible above the fixed bottom nav */}
        <div className="px-3 pt-1 pb-3 bg-[#0d0f18] lg:bg-trade-panel shrink-0">
          {tradeMode === "auto" && isBotRunning ? (
            <Button
              onClick={() => setIsBotRunning(false)}
              className="w-full h-[56px] lg:h-14 rounded-2xl text-base font-bold bg-gradient-to-r from-red-700 to-red-500 hover:from-red-600 hover:to-red-400 text-white shadow-xl shadow-red-900/50 animate-pulse transition-all"
            >
              ⏹ STOP BOT
            </Button>
          ) : (
            <div className="flex lg:flex-col gap-3">
              {sidePayouts.map((s) => (
                <Button key={s.dir} onClick={() => {
                  if (tradeMode === "auto") {
                    setBotDirection(s.dir);
                    setIsBotRunning(true);
                  } else {
                    place(s.dir);
                  }
                }} disabled={busy || !asset}
                  className={`flex-1 h-[58px] lg:h-14 flex items-center justify-between px-4 lg:px-5 rounded-2xl font-bold border-0 relative overflow-hidden text-white transition-all duration-150 active:scale-[0.97] ${
                    s.tone === "call"
                      ? "bg-gradient-to-br from-emerald-400 to-teal-600 hover:from-emerald-300 hover:to-teal-500 shadow-lg shadow-emerald-900/40"
                      : "bg-gradient-to-br from-rose-400 to-pink-600 hover:from-rose-300 hover:to-pink-500 shadow-lg shadow-rose-900/40"
                  }`}>
                  {/* Shimmer overlay */}
                  <div className="absolute inset-0 bg-gradient-to-r from-white/0 via-white/10 to-white/0 pointer-events-none" />
                  <div className="flex flex-col items-start z-10 leading-none gap-1">
                    <span className="text-[16px] lg:text-base font-extrabold capitalize tracking-wide">
                      {s.label}
                    </span>
                    <span className="text-[10px] text-white/80 font-semibold">{s.pct.toFixed(1)}% payout</span>
                  </div>
                  <div className="text-right z-10 flex flex-col items-end leading-none gap-1">
                    <span className="text-[15px] font-bold font-mono">{fmtMoney(stake * (1 + s.pct / 100))}</span>
                    <span className="text-[9px] uppercase text-white/70 font-bold tracking-widest">Win</span>
                  </div>
                </Button>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

function DigitTicker({ ticks, compact }: { ticks: Tick[]; compact?: boolean }) {
  const lastDigits = ticks.slice(-120).map((tk) => lastDigit(tk.p));
  const last20 = lastDigits.slice(-20);
  const stats = Array.from({ length: 10 }, (_, digit) => {
    const count = lastDigits.filter((d) => d === digit).length;
    const pct = lastDigits.length ? (count / lastDigits.length) * 100 : 0;
    return { digit, count, pct };
  });
  const most = stats.reduce((best, item) => (item.count > best.count ? item : best), stats[0] ?? { digit: 0, count: 0, pct: 0 });
  const least = stats.reduce((best, item) => (item.count < best.count ? item : best), stats[0] ?? { digit: 0, count: 0, pct: 0 });

  // Compact mode: single row of digit circles overlaid on chart bottom (matches tagoption.ke)
  if (compact) {
    return (
      <div className="flex items-end justify-between px-1.5 lg:px-2 py-1 w-full border-t border-white/5 lg:border-transparent">
        {stats.map((item) => {
          const isMost = item.digit === most.digit && lastDigits.length > 0;
          const isLeast = item.digit === least.digit && lastDigits.length > 0 && most.digit !== least.digit;
          const isLastDigit = last20.length > 0 && last20[last20.length - 1] === item.digit;
          return (
            <div key={item.digit} className="flex flex-col items-center gap-0.5 relative">
              <div className={`w-7 h-7 lg:w-8 lg:h-8 rounded-full border grid place-items-center font-mono text-[11px] lg:text-sm font-bold transition-all ${
                isLastDigit
                  ? "border-orange-500 text-orange-500 scale-110 shadow-[0_0_10px_rgba(249,115,22,0.2)]"
                  : isMost
                  ? "border-emerald-500/80 bg-emerald-500/10 text-emerald-500"
                  : isLeast
                  ? "border-red-500/80 bg-red-500/10 text-red-500"
                  : "border-transparent bg-transparent text-slate-500"
              }`}>
                {item.digit}
              </div>
              <span className={`text-[8px] font-mono font-medium ${
                isMost ? "text-emerald-500" : isLeast ? "text-red-500" : "text-slate-500"
              }`}>
                {item.pct.toFixed(1)}%
              </span>
              {isLastDigit && (
                <div className="absolute -bottom-2 w-0 h-0 border-l-[4px] border-r-[4px] border-t-[4px] border-l-transparent border-r-transparent border-t-orange-500" />
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border/60 bg-gradient-card p-3 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs text-muted-foreground">Last digit stats</div>
          <div className="text-[11px] text-muted-foreground">Based on the latest {lastDigits.length || 0} ticks</div>
        </div>
        {last20.length > 0 && (
          <div className="flex gap-1 overflow-x-auto max-w-[50%]">
            {last20.map((digit, i) => {
              const isLast = i === last20.length - 1;
              return (
                <div
                  key={`${digit}-${i}`}
                  className={`min-w-8 h-8 grid place-items-center rounded-md font-mono text-sm font-bold ${isLast ? "bg-primary text-primary-foreground" : digit % 2 === 0 ? "bg-call/20 text-call" : "bg-put/20 text-put"}`}
                >
                  {digit}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!!lastDigits.length && (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-call/30 bg-call/10 p-3">
            <div className="text-[11px] uppercase text-call font-semibold">Most appearing</div>
            <div className="mt-1 flex items-end justify-between">
              <span className="font-mono text-2xl font-bold text-call">{most.digit}</span>
              <span className="text-sm text-call">{most.pct.toFixed(1)}%</span>
            </div>
          </div>
          <div className="rounded-lg border border-put/30 bg-put/10 p-3">
            <div className="text-[11px] uppercase text-put font-semibold">Least appearing</div>
            <div className="mt-1 flex items-end justify-between">
              <span className="font-mono text-2xl font-bold text-put">{least.digit}</span>
              <span className="text-sm text-put">{least.pct.toFixed(1)}%</span>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-5 md:grid-cols-10 gap-2">
        {stats.map((item) => {
          const isMost = item.digit === most.digit && lastDigits.length > 0;
          const isLeast = item.digit === least.digit && lastDigits.length > 0 && most.digit !== least.digit;
          const ringColor = isMost ? "oklch(0.72 0.18 150)" : isLeast ? "oklch(0.65 0.22 25)" : "oklch(0.62 0.18 250)";
          const trackColor = "oklch(0.30 0.02 240)";
          const labelClass = isMost ? "text-call" : isLeast ? "text-put" : "text-foreground";
          return (
            <div key={item.digit} className="flex flex-col items-center gap-1">
              <DigitDonut pct={item.pct} color={ringColor} trackColor={trackColor}>
                <span className={`font-mono text-base font-bold ${labelClass}`}>{item.digit}</span>
              </DigitDonut>
              <span className={`text-[10px] font-mono font-semibold ${isMost ? "text-call" : isLeast ? "text-put" : "text-muted-foreground"}`}>
                {item.pct.toFixed(1)}%
              </span>
            </div>
          );
        })}
      </div>

      {!lastDigits.length && <span className="text-xs text-muted-foreground">Waiting for ticks…</span>}
    </div>
  );
}

function DigitDonut({ pct, color, trackColor, children }: { pct: number; color: string; trackColor: string; children: ReactNode }) {
  const size = 56;
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const dash = (clamped / 100) * c;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke={trackColor} strokeOpacity={0.5} strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${dash} ${c - dash}`}
          style={{ transition: "stroke-dasharray 400ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

function OpenTradeRow({ t }: { t: { id: string; asset_symbol: string; direction: string; contract_type: string; stake: number | string; expires_at: string; payout_pct: number | string; barrier?: number | string | null; digit_prediction?: number | null } }) {
  const { fmtMoney } = useCurrency();
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    const tick = () => setRemaining(Math.max(0, Math.ceil((new Date(t.expires_at).getTime() - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [t.expires_at]);
  const callish = ["call","higher","touch","even","matches","over"].includes(t.direction);
  return (
    <div className="px-4 py-3 flex items-center justify-between text-sm">
      <div className="flex items-center gap-3 min-w-0">
        <span className={`font-bold text-xs uppercase ${callish ? "text-call" : "text-put"}`}>{t.direction}</span>
        <span className="font-mono">{t.asset_symbol}</span>
        <span className="text-xs text-muted-foreground hidden sm:inline">{t.contract_type.replace("_", "/")}</span>
        <span className="text-muted-foreground">{fmtMoney(Number(t.stake))}</span>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-xs text-muted-foreground">{t.payout_pct}%</span>
        <span className="font-mono font-semibold text-primary tabular-nums">{remaining}s</span>
      </div>
    </div>
  );
}

// Simulated live community trades feed — same vibe as the TagOption landing page.
const TRADER_NAMES = ["Maria","Kevin","Alex","James","Sarah","David","Lisa","John","Grace","Peter","Amina","Yuki"];
function LiveTradesFeed({ symbol }: { symbol: string }) {
  const [items, setItems] = useState<{ id: number; name: string; stake: number; dir: "Higher" | "Lower"; ago: number }[]>(() => {
    const seed = Date.now();
    return Array.from({ length: 6 }, (_, i) => ({
      id: seed - i * 1000,
      name: TRADER_NAMES[Math.floor(Math.random() * TRADER_NAMES.length)],
      stake: [5, 10, 25, 50, 100, 200, 500][Math.floor(Math.random() * 7)],
      dir: Math.random() > 0.5 ? "Higher" : "Lower",
      ago: 5 + i * 7,
    }));
  });

  useEffect(() => {
    const id = setInterval(() => {
      setItems((prev) => {
        const next = {
          id: Date.now(),
          name: TRADER_NAMES[Math.floor(Math.random() * TRADER_NAMES.length)],
          stake: [5, 10, 25, 50, 100, 200, 500][Math.floor(Math.random() * 7)],
          dir: (Math.random() > 0.5 ? "Higher" : "Lower") as "Higher" | "Lower",
          ago: 1,
        };
        return [next, ...prev.map((p) => ({ ...p, ago: p.ago + 1 }))].slice(0, 8);
      });
    }, 3500 + Math.random() * 2500);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="rounded-xl border border-border/60 bg-gradient-card overflow-hidden">
      <div className="px-4 py-2.5 border-b border-border/60 text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
        <span>Live trades · {symbol}</span>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-call animate-pulse" />LIVE</span>
      </div>
      <div className="divide-y divide-border/60 max-h-60 overflow-y-auto">
        {items.map((it) => (
          <div key={it.id} className="px-4 py-2.5 flex items-center justify-between text-sm">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className={`h-7 w-7 rounded-full grid place-items-center text-xs font-bold ${it.dir === "Higher" ? "bg-call/20 text-call" : "bg-put/20 text-put"}`}>
                {it.dir === "Higher" ? "↑" : "↓"}
              </span>
              <div className="min-w-0">
                <div className="font-medium truncate">{it.name}</div>
                <div className="text-[11px] text-muted-foreground">{it.ago}s ago</div>
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono font-semibold">${it.stake}</div>
              <div className={`text-[11px] font-semibold ${it.dir === "Higher" ? "text-call" : "text-put"}`}>{it.dir}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Timeframe Progress Bar — visual sliding bar for current bucket ────────────
function TimeframeProgressBar({ timeframe }: { timeframe: Timeframe }) {
  const [pct, setPct] = useState(0);

  useEffect(() => {
    const tf = TIMEFRAMES[timeframe];
    // Update at 60fps for sub-second TFs, 10fps otherwise
    const interval = tf.ms <= 1000 ? 16 : 100;
    const tick = () => {
      const now = Date.now();
      setPct((now % tf.ms) / tf.ms * 100);
    };
    tick();
    const id = setInterval(tick, interval);
    return () => clearInterval(id);
  }, [timeframe]);

  return (
    <div className="h-[2px] w-full bg-trade-active rounded-full overflow-hidden">
      <div
        style={{ width: `${pct}%` }}
        className="h-full rounded-full bg-blue-500 transition-none shadow-[0_0_6px_rgba(59,130,246,0.6)]"
      />
    </div>
  );
}
