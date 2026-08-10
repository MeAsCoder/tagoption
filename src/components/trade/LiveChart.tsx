import { useEffect, useRef } from "react";
import {
  createChart,
  LineSeries,
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from "lightweight-charts";
import { TIMEFRAMES, type Timeframe, type ChartOHLC, type ChartPoint } from "@/lib/candles";

export type LiveChartMode = "line" | "area" | "candle";

interface Props {
  /** Pre-computed historical OHLC from generateHistoricalCandles */
  historicalData: ChartOHLC[];
  /** High-frequency line points for Tick/1s views */
  activeBuffer: ChartPoint[];
  /** The current live price tick — only calls .update() */
  livePrice: number | null;
  /** When this string changes, the chart resets */
  symbolKey: string;
  mode: LiveChartMode;
  timeframe: Timeframe;
  category?: string;
  barrier?: number | null;
}

const UP_COLOR   = "#22c55e";
const DOWN_COLOR = "#ef4444";
const LINE_COLOR = "#ffffff";
const BG_COLOR   = "transparent"; // We will let the container's background show through
const GRID_COLOR = "rgba(255,255,255,0.02)";
const TEXT_COLOR = "#64748b"; // Lighter grey so the time axis is visible

export function LiveChart({
  historicalData,
  activeBuffer,
  livePrice,
  symbolKey,
  mode,
  timeframe,
  category,
  barrier,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef     = useRef<IChartApi | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const seriesRef    = useRef<ISeriesApi<any> | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const barrierRef   = useRef<ISeriesApi<any> | null>(null);
  const prevKeyRef   = useRef<string>("");

  // Stable refs so live-tick effect doesn't need them as deps
  const historicalRef = useRef<ChartOHLC[]>(historicalData);
  historicalRef.current = historicalData;
  const activeBufferRef = useRef<ChartPoint[]>(activeBuffer);
  activeBufferRef.current = activeBuffer;

  // ─── Create chart once on mount ──────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "#141722" },
        textColor: TEXT_COLOR,
        fontFamily: "'Inter', 'ui-monospace', monospace",
        fontSize: 10,
      },
      grid: {
        vertLines: { color: "transparent" },
        horzLines: { color: "transparent" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(255,255,255,0.15)", width: 1, style: LineStyle.Dashed, labelBackgroundColor: "#1e2130" },
        horzLine: { color: "rgba(255,255,255,0.15)", width: 1, style: LineStyle.Dashed, labelBackgroundColor: "#1e2130" },
      },
      rightPriceScale: {
        borderColor: "rgba(255,255,255,0.08)",
        textColor: TEXT_COLOR,
        scaleMargins: { top: 0.05, bottom: 0.05 },
        autoScale: true,
      },
      timeScale: {
        borderColor: "rgba(255,255,255,0.08)",
        timeVisible: true,
        secondsVisible: true,
        rightOffset: 8,
        barSpacing: 5,
        minBarSpacing: 1,
      },
      handleScale:  { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      width:  containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
    });

    chartRef.current = chart;

    const obs = new ResizeObserver(() => {
      if (!containerRef.current || !chartRef.current) return;
      chartRef.current.applyOptions({
        width:  containerRef.current.clientWidth,
        height: containerRef.current.clientHeight,
      });
    });
    obs.observe(containerRef.current);

    return () => {
      obs.disconnect();
      chart.remove();
      chartRef.current  = null;
      seriesRef.current = null;
      barrierRef.current = null;
    };
  }, []);

  // ─── Apply X-axis formatter whenever timeframe changes ────────────────────
  // Must use applyOptions (not chart recreation) so we don't lose series data.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const tf = TIMEFRAMES[timeframe];

    const formatLocalTime = (scaledTime: number) => {
      const realSec = scaledTime / tf.scaleFactor;
      const d = new Date(realSec * 1000);
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      const ss = String(d.getSeconds()).padStart(2, "0");
      if (tf.ms < 1000) {
        const dec = Math.floor(d.getMilliseconds() / 100);
        return `${hh}:${mm}:${ss}.${dec}`;
      }
      return `${hh}:${mm}:${ss}`;
    };

    chart.applyOptions({
      localization: {
        timeFormatter: formatLocalTime,
      },
      timeScale: {
        tickMarkFormatter: formatLocalTime,
        secondsVisible: tf.seconds < 60,
      },
    });
  }, [timeframe]);

  // ─── Rebuild series + load data when symbolKey changes (TF/asset switch) ──
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (prevKeyRef.current === symbolKey && seriesRef.current) return;
    prevKeyRef.current = symbolKey;

    // Remove existing series cleanly
    if (seriesRef.current) { chart.removeSeries(seriesRef.current); seriesRef.current = null; }
    if (barrierRef.current) { chart.removeSeries(barrierRef.current); barrierRef.current = null; }

    const tf = TIMEFRAMES[timeframe];
    const isLineView = tf.type === "line";

    // Create the appropriate series type
    if (isLineView && mode === "area") {
      seriesRef.current = chart.addSeries(AreaSeries, {
        lineColor: LINE_COLOR,
        topColor: "rgba(255,255,255,0.03)",
        bottomColor: "rgba(255,255,255,0)",
        lineWidth: 2,
        crosshairMarkerVisible: true,
        crosshairMarkerRadius: 4,
        crosshairMarkerBorderColor: LINE_COLOR,
        crosshairMarkerBackgroundColor: "#141722",
        lastValueVisible: true,
        priceLineVisible: true,
        priceLineStyle: LineStyle.Dashed,
        priceLineColor: "rgba(255,255,255,0.2)",
      });
    } else if (isLineView || mode === "line") {
      seriesRef.current = chart.addSeries(LineSeries, {
        color: LINE_COLOR,
        lineWidth: 2,
        crosshairMarkerVisible: true,
        crosshairMarkerRadius: 4,
        crosshairMarkerBorderColor: LINE_COLOR,
        crosshairMarkerBackgroundColor: "#141722",
        lastValueVisible: true,
        priceLineVisible: true,
        priceLineStyle: LineStyle.Dashed,
        priceLineColor: "rgba(255,255,255,0.2)",
      });
    } else if (mode === "area") {
      seriesRef.current = chart.addSeries(AreaSeries, {
        lineColor: LINE_COLOR,
        topColor: "rgba(255,255,255,0.02)",
        bottomColor: "rgba(255,255,255,0)",
        lineWidth: 2,
        lastValueVisible: true,
        priceLineVisible: true,
        priceLineStyle: LineStyle.Dashed,
        priceLineColor: "rgba(255,255,255,0.2)",
      });
    } else {
      // Candlestick
      seriesRef.current = chart.addSeries(CandlestickSeries, {
        upColor: UP_COLOR, downColor: DOWN_COLOR,
        borderUpColor: UP_COLOR, borderDownColor: DOWN_COLOR,
        wickUpColor: UP_COLOR, wickDownColor: DOWN_COLOR,
      });
    }

    // Load data immediately
    if (isLineView) {
      const buf = activeBufferRef.current;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (buf.length) seriesRef.current.setData(buf.map((d) => ({ ...d, time: d.time as unknown as Time })) as any);
    } else {
      const hist = historicalRef.current;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (hist.length) seriesRef.current.setData(hist.map((d) => ({ ...d, time: d.time as unknown as Time })) as any);
    }

    chart.timeScale().scrollToRealTime();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbolKey]);

  // ─── Reload data when historicalData or activeBuffer array is replaced ────
  // (fires when asset first loads or TF changes and backfill completes)
  useEffect(() => {
    const s = seriesRef.current;
    if (!s) return;
    const tf = TIMEFRAMES[timeframe];
    if (tf.type === "line") {
      if (activeBuffer.length) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        s.setData(activeBuffer.map((d) => ({ ...d, time: d.time as unknown as Time })) as any);
        chartRef.current?.timeScale().scrollToRealTime();
      }
    } else {
      if (historicalData.length) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        s.setData(historicalData.map((d) => ({ ...d, time: d.time as unknown as Time })) as any);
        chartRef.current?.timeScale().scrollToRealTime();
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historicalData.length, activeBuffer.length]);

  // ─── Live tick: .update() only — never setData ───────────────────────────
  useEffect(() => {
    if (livePrice == null || !seriesRef.current) return;
    const tf = TIMEFRAMES[timeframe];
    const now = Date.now();
    const bucketMs   = tf.ms;
    const bucketTime = now - (now % bucketMs);
    const scaledTime = Math.floor((bucketTime / 1000) * tf.scaleFactor);

    if (tf.type === "line") {
      seriesRef.current.update({ time: scaledTime as unknown as Time, value: livePrice });
    } else {
      const hist = historicalRef.current;
      const last  = hist[hist.length - 1];
      if (!last) return;
      seriesRef.current.update({
        time:  scaledTime as unknown as Time,
        open:  last.time === scaledTime ? last.open  : livePrice,
        high:  last.time === scaledTime ? Math.max(last.high, livePrice) : livePrice,
        low:   last.time === scaledTime ? Math.min(last.low,  livePrice) : livePrice,
        close: livePrice,
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [livePrice]);

  // ─── Barrier line ────────────────────────────────────────────────────────
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (barrierRef.current) { chart.removeSeries(barrierRef.current); barrierRef.current = null; }
    if (barrier == null) return;

    const tf = TIMEFRAMES[timeframe];
    const dataset = tf.type === "line" ? activeBuffer : historicalData;
    if (!dataset.length) return;

    const bs = chart.addSeries(LineSeries, {
      color: "rgba(251,191,36,0.85)", lineWidth: 1, lineStyle: LineStyle.Dashed,
      lastValueVisible: true, priceLineVisible: false, crosshairMarkerVisible: false, title: "Barrier",
    });
    bs.setData(dataset.map((d) => ({ time: d.time as unknown as Time, value: barrier })));
    barrierRef.current = bs;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barrier, historicalData.length, activeBuffer.length]);

  return <div ref={containerRef} className="w-full h-full" />;
}
