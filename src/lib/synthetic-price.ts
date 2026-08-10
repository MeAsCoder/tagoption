// Pseudo-random but deterministic synthetic price using time-seeded sine waves.
// For non-Binance assets — gives a believable wandering chart and a server-derivable price.
export function syntheticPrice(symbol: string, basePrice: number, volatility: number, atMs: number): number {
  // Hash symbol to a stable seed
  let h = 0;
  for (let i = 0; i < symbol.length; i++) h = (h * 31 + symbol.charCodeAt(i)) >>> 0;
  const seed = (h % 10000) / 10000;

  const t = atMs / 1000;
  
  // Dramatically stretched periods to eliminate the jagged 'seismograph' effect.
  // This creates a smooth, continuous random-walk illusion that is 100% time-deterministic.
  const w1 = Math.sin(t / 85 + seed * Math.PI * 2);           // Main underlying macro trend
  const w2 = Math.sin(t / 37 + seed * Math.PI * 4) * 0.6;     // Secondary trend
  const w3 = Math.sin(t / 17 + seed * Math.PI * 8) * 0.3;     // Mid-frequency momentum
  
  // Micro-fluctuations (candles breathing)
  const noise1 = Math.sin(t / 4.1 + seed * 100) * 0.1;
  const noise2 = Math.cos(t / 1.7 + seed * 200) * 0.05;       // Fast twitch

  const drift = (w1 + w2 + w3 + noise1 + noise2);
  
  // Volatility is scaled relative to base price
  return basePrice * (1 + volatility * drift);
}
