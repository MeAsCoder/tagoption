import { useEffect, useMemo, useRef, useState } from "react";
import type { Candle } from "@/lib/candles";
import { fmtPrice } from "@/lib/format";

export type ChartMode = "candle" | "line" | "area";

interface Props {
  candles: Candle[];
  livePrice: number | null;
  mode: ChartMode;
  category?: string;
  // Optional overlays
  openPrice?: number | null;
  barrier?: number | null;
  expiresAt?: number | null;
  startedAt?: number | null;
  showGrid?: boolean;
}

export function PriceChart({ candles, livePrice, mode, category, openPrice, barrier, expiresAt, startedAt, showGrid = true }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 480 });

  useEffect(() => {
    if (!wrapRef.current) return;
    const obs = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setSize({ w: Math.floor(width), h: Math.floor(height) });
    });
    obs.observe(wrapRef.current);
    return () => obs.disconnect();
  }, []);

  // Layout
  const padR = 64; // price axis
  const padB = 22; // time axis
  const padT = 8;
  const innerW = Math.max(50, size.w - padR);
  const innerH = Math.max(50, size.h - padB - padT);

  // Compose data: append a "live" partial candle if we have a price newer than last close
  const data = useMemo(() => {
    if (!candles.length) return candles;
    if (livePrice == null) return candles;
    const last = candles[candles.length - 1];
    if (livePrice === last.c) return candles;
    const updated: Candle = { ...last, h: Math.max(last.h, livePrice), l: Math.min(last.l, livePrice), c: livePrice };
    return [...candles.slice(0, -1), updated];
  }, [candles, livePrice]);

  // Price domain
  const { lo, hi } = useMemo(() => {
    if (!data.length) return { lo: 0, hi: 1 };
    let mn = Infinity, mx = -Infinity;
    for (const c of data) {
      if (c.l < mn) mn = c.l;
      if (c.h > mx) mx = c.h;
    }
    if (openPrice != null) { mn = Math.min(mn, openPrice); mx = Math.max(mx, openPrice); }
    if (barrier != null) { mn = Math.min(mn, barrier); mx = Math.max(mx, barrier); }
    const pad = (mx - mn) * 0.12 || mx * 0.001 || 1;
    return { lo: mn - pad, hi: mx + pad };
  }, [data, openPrice, barrier]);

  const yToPx = (p: number) => padT + (1 - (p - lo) / (hi - lo)) * innerH;
  const xToPx = (i: number) => (data.length <= 1 ? innerW : (i / (data.length - 1)) * (innerW - 8) + 4);

  // Future projection: if we have expiresAt, place a vertical line proportional to time remaining vs candle width
  const expiryX = useMemo(() => {
    if (!expiresAt || !startedAt || !data.length) return null;
    const now = Date.now();
    const lastT = data[data.length - 1].t;
    const candleSpan = data.length > 1 ? (data[data.length - 1].t - data[0].t) / (data.length - 1) : 60_000;
    const futureCandles = Math.max(0, (expiresAt - lastT) / candleSpan);
    const totalCandles = (data.length - 1) + futureCandles;
    const ratio = futureCandles / Math.max(1, totalCandles);
    const x = innerW - ratio * (innerW * 0.4); // squeeze projection into right portion
    return { x, now, lastT };
  }, [expiresAt, startedAt, data, innerW]);

  if (!data.length) {
    return (
      <div ref={wrapRef} className="w-full h-full grid place-items-center text-sm text-muted-foreground">
        Loading market data…
      </div>
    );
  }

  const last = data[data.length - 1];
  const first = data[0];
  const up = last.c >= first.o;
  const upColor = "oklch(0.72 0.18 150)";
  const downColor = "oklch(0.65 0.22 25)";
  const lineColor = up ? upColor : downColor;

  // Y ticks
  const ticks = 5;
  const tickValues = Array.from({ length: ticks }, (_, i) => lo + ((hi - lo) * i) / (ticks - 1));

  // Candle width
  const cw = data.length > 1 ? Math.max(1.5, ((innerW - 8) / data.length) * 0.7) : 6;

  return (
    <div ref={wrapRef} className="relative w-full h-full">
      <svg width={size.w} height={size.h} className="block">
        <defs>
          <linearGradient id="areaG" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lineColor} stopOpacity="0.35" />
            <stop offset="100%" stopColor={lineColor} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Grid */}
        {showGrid && tickValues.map((v, i) => (
          <g key={i}>
            <line x1={0} x2={innerW} y1={yToPx(v)} y2={yToPx(v)} stroke="oklch(0.30 0.02 240)" strokeOpacity={0.35} strokeDasharray="2 4" />
            <text x={size.w - 4} y={yToPx(v) + 4} textAnchor="end" fontSize={10} fill="oklch(0.70 0.02 240)" fontFamily="ui-monospace, monospace">{fmtPrice(v, category)}</text>
          </g>
        ))}

        {/* Mode rendering */}
        {(mode === "line" || mode === "area") && (() => {
          // Build a step-after path: for each point, go horizontal then vertical
          const stepPath = data.map((c, i) => {
            const x = xToPx(i).toFixed(2);
            const y = yToPx(c.c).toFixed(2);
            if (i === 0) return `M ${x} ${y}`;
            const prevX = xToPx(i - 1).toFixed(2);
            return `H ${x} L ${x} ${y}`;
          }).join(" ");
          const lastX = xToPx(data.length - 1);
          const area = `${stepPath} V ${padT + innerH} H ${xToPx(0)} Z`;
          return (
            <g>
              {mode === "area" && <path d={area} fill="url(#areaG)" />}
              <path d={stepPath} fill="none" stroke={lineColor} strokeWidth={2} strokeLinejoin="round" />
            </g>
          );
        })()}

        {mode === "candle" && data.map((c, i) => {
          const isUp = c.c >= c.o;
          const color = isUp ? upColor : downColor;
          const x = xToPx(i);
          const yO = yToPx(c.o), yC = yToPx(c.c), yH = yToPx(c.h), yL = yToPx(c.l);
          const top = Math.min(yO, yC), bot = Math.max(yO, yC);
          return (
            <g key={c.t + "-" + i}>
              <line x1={x} x2={x} y1={yH} y2={yL} stroke={color} strokeWidth={1} />
              <rect x={x - cw / 2} y={top} width={cw} height={Math.max(1, bot - top)} fill={isUp ? color : color} fillOpacity={isUp ? 0.85 : 0.85} stroke={color} />
            </g>
          );
        })}

        {/* Open price line */}
        {openPrice != null && (
          <g>
            <line x1={0} x2={innerW} y1={yToPx(openPrice)} y2={yToPx(openPrice)} stroke="oklch(0.85 0.02 240)" strokeOpacity={0.6} strokeDasharray="4 4" />
            <rect x={innerW + 2} y={yToPx(openPrice) - 8} width={padR - 4} height={16} fill="oklch(0.30 0.02 240)" rx={3} />
            <text x={innerW + padR / 2} y={yToPx(openPrice) + 4} textAnchor="middle" fontSize={10} fill="oklch(0.95 0 0)" fontFamily="ui-monospace, monospace">{fmtPrice(openPrice, category)}</text>
          </g>
        )}

        {/* Barrier line */}
        {barrier != null && (
          <g>
            <line x1={0} x2={innerW} y1={yToPx(barrier)} y2={yToPx(barrier)} stroke="oklch(0.78 0.18 70)" strokeWidth={1.2} strokeDasharray="2 3" />
            <rect x={innerW + 2} y={yToPx(barrier) - 8} width={padR - 4} height={16} fill="oklch(0.55 0.18 70)" rx={3} />
            <text x={innerW + padR / 2} y={yToPx(barrier) + 4} textAnchor="middle" fontSize={10} fill="oklch(0.98 0 0)" fontFamily="ui-monospace, monospace" fontWeight={600}>B {fmtPrice(barrier, category)}</text>
          </g>
        )}

        {/* Live price marker */}
        {livePrice != null && (
          <g>
            <line x1={0} x2={innerW} y1={yToPx(livePrice)} y2={yToPx(livePrice)} stroke={lineColor} strokeOpacity={0.4} strokeDasharray="3 4" />
            <rect x={innerW + 2} y={yToPx(livePrice) - 9} width={padR - 4} height={18} fill={lineColor} rx={3} />
            <text x={innerW + padR / 2} y={yToPx(livePrice) + 4} textAnchor="middle" fontSize={11} fill="oklch(0.10 0 0)" fontFamily="ui-monospace, monospace" fontWeight={700}>{fmtPrice(livePrice, category)}</text>
            {/* Glowing dot at tip of line */}
            <circle cx={xToPx(data.length - 1)} cy={yToPx(livePrice)} r={4} fill={lineColor} />
            <circle cx={xToPx(data.length - 1)} cy={yToPx(livePrice)} r={4} fill={lineColor} fillOpacity={0.5}>
              <animate attributeName="r" values="4;14;4" dur="1.8s" repeatCount="indefinite" />
              <animate attributeName="fill-opacity" values="0.5;0;0.5" dur="1.8s" repeatCount="indefinite" />
            </circle>
            <circle cx={xToPx(data.length - 1)} cy={yToPx(livePrice)} r={2.5} fill="white" />
          </g>
        )}

        {/* Expiry vertical */}
        {expiryX && (
          <g>
            <line x1={expiryX.x} x2={expiryX.x} y1={padT} y2={padT + innerH} stroke="oklch(0.78 0.18 70)" strokeOpacity={0.6} strokeDasharray="4 4" />
            <text x={expiryX.x + 4} y={padT + 12} fontSize={10} fill="oklch(0.78 0.18 70)" fontFamily="ui-monospace, monospace">EXPIRY</text>
          </g>
        )}

        {/* X axis time labels */}
        {data.length > 1 && [0, Math.floor(data.length / 2), data.length - 1].map((i) => (
          <text key={i} x={xToPx(i)} y={size.h - 6} textAnchor="middle" fontSize={10} fill="oklch(0.65 0.02 240)" fontFamily="ui-monospace, monospace">
            {new Date(data[i].t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
          </text>
        ))}
      </svg>
    </div>
  );
}
