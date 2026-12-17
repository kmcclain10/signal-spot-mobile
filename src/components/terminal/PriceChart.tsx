import { useEffect, useRef } from "react";
import { CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, TickMarkType, createChart, createSeriesMarkers, type Time } from "lightweight-charts";
import type { TerminalBar, TerminalCross } from "@/lib/terminal-data";

/** The chart draws on a canvas, which needs plain rgb values rather than theme tokens. */
export function tokenColor(scope: HTMLElement, token: string, fallback: string, alpha = 1) {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!ctx) return fallback;
  ctx.fillStyle = fallback;
  ctx.fillStyle = getComputedStyle(scope).getPropertyValue(token).trim() || fallback; // ignored when unsupported
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const et = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false, ...options });
const ET_TIME = et({ hour: "2-digit", minute: "2-digit" }), ET_DAY = et({ month: "short", day: "numeric" }), ET_MONTH = et({ month: "short" }), ET_YEAR = et({ year: "numeric" });
const pad = (value: number) => String(value).padStart(2, "0");
/** One key per bar, whichever of the library's time shapes comes back. */
export const chartTimeKey = (time: Time | string | number) => typeof time === "object" ? `${time.year}-${pad(time.month)}-${pad(time.day)}` : String(time);

type Props = { symbol: string; bars: TerminalBar[]; crosses: TerminalCross[]; onHover: (key: string | null) => void };

export default function PriceChart({ symbol, bars, crosses, onHover }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const hover = useRef(onHover);
  hover.current = onHover;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const gain = tokenColor(el, "--gain", "#00d26a"), loss = tokenColor(el, "--loss", "#ff3b30");
    const text = tokenColor(el, "--muted-foreground", "#c9a45c"), border = tokenColor(el, "--border", "#4a3d1f");
    const chart = createChart(el, {
      autoSize: true, // follows the panel through a ResizeObserver
      layout: { background: { type: ColorType.Solid, color: tokenColor(el, "--background", "#000000") }, textColor: text, fontFamily: getComputedStyle(el).fontFamily, fontSize: 10, attributionLogo: true, panes: { separatorColor: border, enableResize: false } },
      grid: { vertLines: { color: tokenColor(el, "--muted", "#1a1400", 0.6) }, horzLines: { color: tokenColor(el, "--muted", "#1a1400", 0.6) } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: text, labelBackgroundColor: border }, horzLine: { color: text, labelBackgroundColor: border } },
      rightPriceScale: { borderColor: border },
      // Vertical swipes keep scrolling the page on a phone; sideways drags and pinches move the chart.
      handleScroll: { vertTouchDrag: false },
      timeScale: { borderColor: border, minBarSpacing: 0.05, // lets ten years of daily bars fit a phone
        timeVisible: true, secondsVisible: false,
        tickMarkFormatter: (time: Time, type: TickMarkType) => {
          if (typeof time !== "number") return null;
          const date = new Date(time * 1000);
          return type === TickMarkType.Year ? ET_YEAR.format(date) : type === TickMarkType.Month ? ET_MONTH.format(date) : type === TickMarkType.DayOfMonth ? ET_DAY.format(date) : ET_TIME.format(date);
        } },
      localization: { timeFormatter: (time: Time) => typeof time === "number" ? `${ET_DAY.format(new Date(time * 1000))} ${ET_TIME.format(new Date(time * 1000))} ET` : chartTimeKey(time) },
    });
    const candles = chart.addSeries(CandlestickSeries, { upColor: gain, downColor: loss, borderUpColor: gain, borderDownColor: loss, wickUpColor: gain, wickDownColor: loss, priceLineColor: text });
    candles.setData(bars.map(bar => ({ time: bar.time as Time, open: bar.open, high: bar.high, low: bar.low, close: bar.close })));
    const line = (token: string, fallback: string, key: "sma50" | "sma200") => {
      const series = chart.addSeries(LineSeries, { color: tokenColor(el, token, fallback), lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      series.setData(bars.flatMap(bar => bar[key] === null ? [] : [{ time: bar.time as Time, value: bar[key] }]));
    };
    line("--foreground", "#ffb000", "sma50");
    line("--terminal-slow-average", "#4da3ff", "sma200");
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false }, 1);
    const up = tokenColor(el, "--gain", "#00d26a", 0.6), down = tokenColor(el, "--loss", "#ff3b30", 0.6);
    volume.setData(bars.map(bar => ({ time: bar.time as Time, value: bar.volume, color: bar.close >= bar.open ? up : down })));
    const [pricePane, volumePane] = chart.panes();
    pricePane?.setStretchFactor(4); // volume keeps about a fifth of the height
    volumePane?.setStretchFactor(1);
    createSeriesMarkers(candles, crosses.map(cross => cross.kind === "golden"
      ? { time: cross.time as Time, position: "belowBar" as const, shape: "arrowUp" as const, color: gain, text: "GC" }
      : { time: cross.time as Time, position: "aboveBar" as const, shape: "arrowDown" as const, color: loss, text: "DC" }));
    chart.timeScale().fitContent();
    chart.subscribeCrosshairMove(param => hover.current(param.time === undefined ? null : chartTimeKey(param.time)));
    return () => { hover.current(null); chart.remove(); };
  }, [bars, crosses]);

  return <div ref={host} role="img" aria-label={`${symbol} candlestick chart with SMA 50, SMA 200 and volume`} className="h-80 w-full min-w-0 sm:h-96 lg:h-[26rem]" />;
}
