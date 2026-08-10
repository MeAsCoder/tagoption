import { getInitialCandles } from "./src/api/trades.functions";
async function test() {
  try {
    const res = await getInitialCandles({ data: { symbol: "BTCUSD", interval: "1m" }, context: {} as any });
    console.log("Success. Candles count:", res.candles.length);
  } catch (e) {
    console.error("Error:", e);
  }
}
test();
