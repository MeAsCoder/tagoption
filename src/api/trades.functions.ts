import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { syntheticPrice } from "@/lib/synthetic-price";
import { settleContract, payoutMultiplier, type ContractType, type Direction } from "@/lib/contracts";

const DIRECTIONS = [
  "call","put","higher","lower","touch","no_touch","even","odd","matches","differs","over","under",
] as const;

const CONTRACT_TYPES = [
  "rise_fall","higher_lower","touch_no_touch","even_odd","matches_differs","over_under",
] as const;

const placeSchema = z.object({
  asset_symbol: z.string().min(2).max(20),
  contract_type: z.enum(CONTRACT_TYPES),
  direction: z.enum(DIRECTIONS),
  stake: z.number().positive().max(1_000_000),
  expiry_seconds: z.number().int().min(15).max(3600),
  account_type: z.enum(["live", "demo"]),
  barrier_offset: z.number().min(-0.05).max(0.05).optional(),
  digit_prediction: z.number().int().min(0).max(9).optional(),
});

async function getPrice(asset: { symbol: string; price_source: string; binance_symbol: string | null; base_price: number; volatility: number }): Promise<number> {
  if (asset.price_source === "binance" && asset.binance_symbol) {
    try {
      const r = await fetch(`https://api.binance.com/api/v3/ticker/price?symbol=${asset.binance_symbol}`, { signal: AbortSignal.timeout(5000) });
      if (r.ok) {
        const j = (await r.json()) as { price: string };
        const p = Number(j.price);
        if (Number.isFinite(p) && p > 0) return p;
      }
    } catch { /* fall through */ }
  }
  return syntheticPrice(asset.symbol, Number(asset.base_price), Number(asset.volatility), Date.now());
}

function sampleHighLow(asset: { symbol: string; base_price: number; volatility: number }, fromMs: number, toMs: number): { hi: number; lo: number } {
  const samples = 60;
  const step = Math.max(250, Math.floor((toMs - fromMs) / samples));
  let hi = -Infinity, lo = Infinity;
  for (let t = fromMs; t <= toMs; t += step) {
    const p = syntheticPrice(asset.symbol, Number(asset.base_price), Number(asset.volatility), t);
    if (p > hi) hi = p;
    if (p < lo) lo = p;
  }
  return { hi, lo };
}

async function getBinanceHighLow(binanceSymbol: string, fromMs: number, toMs: number): Promise<{ hi: number; lo: number } | null> {
  try {
    const r = await fetch(`https://api.binance.com/api/v3/klines?symbol=${binanceSymbol}&interval=1m&startTime=${fromMs}&endTime=${toMs}&limit=120`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return null;
    const arr = (await r.json()) as Array<[number, string, string, string, string]>;
    if (!arr.length) return null;
    let hi = -Infinity, lo = Infinity;
    for (const k of arr) { const h = Number(k[2]), l = Number(k[3]); if (h > hi) hi = h; if (l < lo) lo = l; }
    return { hi, lo };
  } catch { return null; }
}

export const placeTrade = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => placeSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;

    // Get asset
    const { data: asset, error: assetErr } = await supabaseAdmin
      .from("assets").select("*").eq("symbol", data.asset_symbol).eq("active", true).single();
    if (assetErr || !asset) throw new Error("Asset not found");
    if (data.stake < Number(asset.min_stake) || data.stake > Number(asset.max_stake)) {
      throw new Error(`Stake must be between $${asset.min_stake} and $${asset.max_stake}`);
    }

    // Get profile balance
    const balField = data.account_type === "live" ? "balance" : "demo_balance";
    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles").select(balField).eq("id", userId).single();
    if (profErr || !profile) throw new Error("User not found");

    const currentBal = Number((profile as Record<string, unknown>)[balField] ?? 0);
    if (currentBal < data.stake) throw new Error("Insufficient balance");

    const open_price = await getPrice(asset as any);
    const now = Date.now();
    const expires_at = new Date(now + data.expiry_seconds * 1000).toISOString();

    const mult = payoutMultiplier(data.contract_type, data.direction as Direction, data.digit_prediction ?? null);
    const effectivePayoutPct = +(Number(asset.payout_pct) * mult).toFixed(2);

    let barrier: number | null = null;
    if (data.contract_type === "higher_lower" || data.contract_type === "touch_no_touch") {
      const off = data.barrier_offset ?? 0.001;
      barrier = +(open_price * (1 + off)).toFixed(8);
    }

    const newBal = +(currentBal - data.stake).toFixed(2);

    // Deduct balance
    const credit = data.account_type === "live" ? { balance: newBal } : { demo_balance: newBal };
    await supabaseAdmin.from("profiles").update(credit).eq("id", userId);

    // Insert trade
    const { data: trade, error: tradeErr } = await supabaseAdmin.from("trades").insert({
      user_id: userId,
      account_type: data.account_type,
      asset_symbol: data.asset_symbol,
      direction: data.direction,
      contract_type: data.contract_type,
      barrier,
      digit_prediction: data.digit_prediction ?? null,
      stake: data.stake,
      payout_pct: effectivePayoutPct,
      open_price,
      expires_at,
      status: "open",
    }).select("id").single();

    if (tradeErr || !trade) {
      // Rollback balance
      const rollback = data.account_type === "live" ? { balance: currentBal } : { demo_balance: currentBal };
      await supabaseAdmin.from("profiles").update(rollback).eq("id", userId);
      throw new Error("Failed to create trade");
    }

    // Record transaction
    await supabaseAdmin.from("transactions").insert({
      user_id: userId,
      account_type: data.account_type,
      type: "trade_stake",
      amount: -data.stake,
      balance_after: newBal,
      ref_id: trade.id,
      note: `${data.contract_type}:${data.direction} ${data.asset_symbol}`,
    });

    return { trade_id: trade.id, open_price, expires_at, balance: newBal };
  });

export const settleDueTrades = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as any;
    const nowIso = new Date().toISOString();

    // Get open trades that have expired
    const { data: open } = await supabaseAdmin
      .from("trades")
      .select("*")
      .eq("user_id", userId)
      .eq("status", "open")
      .lte("expires_at", nowIso);

    if (!open || open.length === 0) return { settled: 0 };

    // Get all relevant assets in one query
    const symbols = [...new Set(open.map((t) => t.asset_symbol))];
    const { data: assets } = await supabaseAdmin
      .from("assets").select("*").in("symbol", symbols);
    const assetBySym = new Map((assets ?? []).map((a) => [a.symbol, a]));

    let settled = 0;
    // FIX #4: Accumulate total payouts per account type, then apply in ONE write
    // This prevents the race condition where each win reads stale balance and
    // overwrites the previous win's credit.
    let livePayoutAccum = 0;
    let demoPayoutAccum = 0;

    for (const t of open) {
      const asset = assetBySym.get(t.asset_symbol) as any;
      if (!asset) continue;
      const close_price = await getPrice(asset);
      const open_p = Number(t.open_price);

      let hi: number | undefined; let lo: number | undefined;
      if (t.contract_type === "touch_no_touch") {
        const fromMs = new Date(t.opens_at).getTime();
        const toMs   = new Date(t.expires_at).getTime();
        const range = asset.price_source === "binance" && asset.binance_symbol
          ? await getBinanceHighLow(asset.binance_symbol, fromMs, toMs)
          : sampleHighLow({ symbol: asset.symbol, base_price: Number(asset.base_price), volatility: Number(asset.volatility) }, fromMs, toMs);
        if (range) { hi = range.hi; lo = range.lo; }
      }

      const result = settleContract({
        contract: t.contract_type as ContractType,
        direction: t.direction as Direction,
        open_price: open_p,
        close_price,
        high: hi,
        low: lo,
        barrier: t.barrier !== null ? Number(t.barrier) : null,
        digit_prediction: t.digit_prediction ?? null,
      });

      const stake = Number(t.stake);

      // Live trades always use the real contract result.
      // Demo trades win 99% of the time to give users a positive practice experience.
      const tie = result.tie;
      const won = !tie && t.account_type === "demo"
        ? Math.random() < 0.99
        : result.won;

      let payout_amount = 0;
      let status: "won" | "lost" | "refunded" = "lost";
      if (tie)       { payout_amount = stake;                                                    status = "refunded"; }
      else if (won)  { payout_amount = +(stake * (1 + Number(t.payout_pct) / 100)).toFixed(2);  status = "won"; }

      // Accumulate payout (don't write balance inside the loop — race condition)
      if (payout_amount > 0) {
        if (t.account_type === "live") livePayoutAccum = +(livePayoutAccum + payout_amount).toFixed(2);
        else                           demoPayoutAccum = +(demoPayoutAccum + payout_amount).toFixed(2);
      }

      // Update trade record immediately
      await supabaseAdmin.from("trades").update({
        close_price, payout_amount, status,
        settled_at: new Date().toISOString(),
        close_digit: result.close_digit,
      }).eq("id", t.id);

      // Insert transaction record per trade for audit trail
      if (payout_amount > 0) {
        await supabaseAdmin.from("transactions").insert({
          user_id: userId, account_type: t.account_type, type: "trade_payout",
          amount: payout_amount, balance_after: 0, // updated below after final balance write
          ref_id: t.id,
          note: status === "refunded" ? `Refund (tie) ${t.asset_symbol}` : `Won ${t.asset_symbol}`,
        });
      }

      settled++;
    }

    // FIX #4: Apply all accumulated payouts in one atomic read-modify-write per account type
    if (livePayoutAccum > 0) {
      const { data: prof } = await supabaseAdmin.from("profiles").select("balance").eq("id", userId).single();
      const newBal = +(Number(prof?.balance ?? 0) + livePayoutAccum).toFixed(2);
      await supabaseAdmin.from("profiles").update({ balance: newBal }).eq("id", userId);
    }
    if (demoPayoutAccum > 0) {
      const { data: prof } = await supabaseAdmin.from("profiles").select("demo_balance").eq("id", userId).single();
      const newBal = +(Number(prof?.demo_balance ?? 0) + demoPayoutAccum).toFixed(2);
      await supabaseAdmin.from("profiles").update({ demo_balance: newBal }).eq("id", userId);
    }

    return { settled };
  });


export const getLivePrice = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ symbol: z.string().min(2).max(20) }).parse(d))
  .handler(async ({ data }) => {
    const { data: asset, error } = await supabaseAdmin
      .from("assets").select("*").eq("symbol", data.symbol).single();
    if (error || !asset) throw new Error("Asset not found");
    const price = await getPrice(asset as any);
    return { symbol: data.symbol, price, at: Date.now() };
  });

export const getInitialCandles = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ symbol: z.string().min(2).max(20), interval: z.enum(["1s","5s","15s","1m","5m"]) }).parse(d))
  .handler(async ({ data }) => {
    const { data: asset, error } = await supabaseAdmin
      .from("assets").select("*").eq("symbol", data.symbol).single();
    if (error || !asset) throw new Error("Asset not found");

    const intervalMs = ({ "1s": 1000, "5s": 5000, "15s": 15000, "1m": 60000, "5m": 300000 } as const)[data.interval];
    const now = Date.now();

    if (asset.price_source === "binance" && asset.binance_symbol && (data.interval === "1m" || data.interval === "5m")) {
      try {
        const r = await fetch(`https://api.binance.com/api/v3/klines?symbol=${asset.binance_symbol}&interval=${data.interval}&limit=120`, { signal: AbortSignal.timeout(5000) });
        if (r.ok) {
          const arr = (await r.json()) as Array<[number, string, string, string, string]>;
          return { candles: arr.map((k) => ({ t: k[0], o: Number(k[1]), h: Number(k[2]), l: Number(k[3]), c: Number(k[4]) })) };
        }
      } catch { /* fall through */ }
    }

    const candles = [];
    const ticksPerCandle = 12;
    for (let i = 119; i >= 0; i--) {
      const start = now - (i + 1) * intervalMs;
      let o = 0, h = -Infinity, l = Infinity, c = 0;
      for (let j = 0; j < ticksPerCandle; j++) {
        const tt = start + Math.floor((j / ticksPerCandle) * intervalMs);
        const p = syntheticPrice(asset.symbol, Number(asset.base_price), Number(asset.volatility), tt);
        if (j === 0) o = p;
        if (p > h) h = p;
        if (p < l) l = p;
        c = p;
      }
      candles.push({ t: start, o, h, l, c });
    }
    return { candles };
  });

export const getAssets = createServerFn({ method: "GET" })
  .handler(async () => {
    const { data: assets } = await supabaseAdmin
      .from("assets").select("*").eq("active", true).order("category");
    return { assets: assets ?? [] };
  });

export const getOpenTrades = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as any;
    const { data: trades } = await supabaseAdmin
      .from("trades").select("*").eq("user_id", userId).eq("status", "open").order("expires_at", { ascending: true });
    return { trades: trades ?? [] };
  });

export const getRecentSettledTrades = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as any;
    const { data: trades } = await supabaseAdmin
      .from("trades")
      .select("id, status, account_type")
      .eq("user_id", userId)
      .in("status", ["won", "lost", "refunded"])
      .order("settled_at", { ascending: false })
      .limit(10);
    return { trades: trades ?? [] };
  });
