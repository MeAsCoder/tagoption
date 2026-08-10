// Candle aggregation utilities — turn a stream of ticks into OHLC candles.
import { syntheticPrice } from "./synthetic-price";

export type Tick = { t: number; p: number };
export type Candle = { t: number; o: number; h: number; l: number; c: number };

// ─── Timeframe Definitions ────────────────────────────────────────────────────
// scaleFactor > 1 is used for sub-second timeframes. lightweight-charts expects
// integer timestamps (Unix seconds). For 100ms bars, we multiply by 10 so each
// 100ms bucket gets a unique integer slot.
export const TIMEFRAMES = {
  '100ms': { seconds: 0.1,       ms: 100,        label: 'Tick', type: 'line'   as const, scaleFactor: 10 },
  '1s':    { seconds: 1,         ms: 1_000,      label: '1s',   type: 'line'   as const, scaleFactor: 1  },
  '1m':    { seconds: 60,        ms: 60_000,     label: '1m',   type: 'candle' as const, scaleFactor: 1  },
} as const;

export type Timeframe = keyof typeof TIMEFRAMES;
export type TFConfig  = typeof TIMEFRAMES[Timeframe];

// Converts a real Unix millisecond timestamp to the scaled integer lightweight-charts expects.
export function toChartTime(realMs: number, tf: TFConfig): number {
  return Math.floor((realMs / 1000) * tf.scaleFactor);
}

// ─── Chart Data Types ─────────────────────────────────────────────────────────
export type ChartOHLC  = { time: number; open: number; high: number; low: number; close: number };
export type ChartPoint = { time: number; value: number };

// ─── Deterministic Historical Candle Generator ────────────────────────────────
// Since syntheticPrice is pure math, we instantly calculate the last N bars.
// No network call needed — this is the key advantage of synthetic assets.
export function generateHistoricalCandles(
  asset: { symbol: string; base_price: number | string; volatility: number | string },
  timeframe: Timeframe,
  count = 100,
): ChartOHLC[] {
  const tf = TIMEFRAMES[timeframe];
  const basePrice = Number(asset.base_price);
  const volatility = Number(asset.volatility);
  const now = Date.now();

  // Snap to current bucket boundary
  let bucketEnd = now - (now % tf.ms);

  const candles: ChartOHLC[] = [];

  for (let i = 0; i < count; i++) {
    const bucketStart = bucketEnd - tf.ms;

    // Choose sampling resolution based on timeframe size:
    //   100ms → every 10ms (10 samples)
    //   1s    → every 100ms (10 samples)
    //   1m    → every 6s (10 samples)
    //   1h    → every 6m (10 samples)
    //   1d    → every 2.4h (10 samples)
    //   1mo   → every 3d (10 samples)
    const step = tf.ms / 10;

    let o: number | null = null;
    let h = -Infinity;
    let l = Infinity;
    let c = 0;

    for (let t = bucketStart; t <= bucketEnd; t += step) {
      const p = syntheticPrice(asset.symbol, basePrice, volatility, t);
      if (o === null) o = p;
      if (p > h) h = p;
      if (p < l) l = p;
      c = p;
    }

    if (o !== null) {
      candles.unshift({
        time:  toChartTime(bucketEnd, tf),
        open:  o,
        high:  h,
        low:   l,
        close: c,
      });
    }

    bucketEnd = bucketStart;
  }

  return candles;
}

// ─── Legacy helper — still used for Binance-sourced tick aggregation ──────────
export function bucketTicks(ticks: Tick[], bucketMs: number): Candle[] {
  if (!ticks.length) return [];
  const buckets = new Map<number, Candle>();
  for (const tk of ticks) {
    const b = Math.floor(tk.t / bucketMs) * bucketMs;
    const cur = buckets.get(b);
    if (!cur) buckets.set(b, { t: b, o: tk.p, h: tk.p, l: tk.p, c: tk.p });
    else {
      cur.h = Math.max(cur.h, tk.p);
      cur.l = Math.min(cur.l, tk.p);
      cur.c = tk.p;
    }
  }
  return [...buckets.values()].sort((a, b) => a.t - b.t);
}
