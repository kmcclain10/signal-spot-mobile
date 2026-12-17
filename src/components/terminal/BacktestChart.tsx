import { useEffect, useRef } from "react";
import { ColorType, CrosshairMode, LineSeries, createChart, createSeriesMarkers, type Time } from "lightweight-charts";
import type { BacktestPoint, BacktestTrade } from "@/lib/terminal-backtest";
import { tokenColor } from "./PriceChart";

type Props = { symbol: string; points: BacktestPoint[]; trades: BacktestTrade[]; splitTime: string };

/** Equity curves on top (growth of 100), the adjusted close with fills underneath, and a dashed line where out-of-sample begins. */
export default function BacktestChart({ symbol, points, trades, splitTime }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const boundary = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const gain = tokenColor(el, "--gain", "#00d26a"), loss = tokenColor(el, "--loss", "#ff3b30");
    const text = tokenColor(el, "--muted-foreground", "#c9a45c"), border = tokenColor(el, "--border", "#4a3d1f");
    const grid = tokenColor(el, "--muted", "#1a1400", 0.6);
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: tokenColor(el, "--background", "#000000") }, textColor: text, fontFamily: getComputedStyle(el).fontFamily, fontSize: 10, attributionLogo: true, panes: { separatorColor: border, enableResize: false } },
      grid: { vertLines: { color: grid }, horzLines: { color: grid } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: text, labelBackgroundColor: border }, horzLine: { color: text, labelBackgroundColor: border } },
      rightPriceScale: { borderColor: border },
      handleScroll: { vertTouchDrag: false },
      timeScale: { borderColor: border, minBarSpacing: 0.05 },
    });
    const line = (color: string, width: 1 | 2, pane: number) => chart.addSeries(LineSeries, { color, lineWidth: width, priceLineVisible: false, lastValueVisible: pane === 0, crosshairMarkerVisible: false }, pane);
    line(tokenColor(el, "--terminal-slow-average", "#4da3ff"), 1, 0).setData(points.map(point => ({ time: point.time as Time, value: point.buyHold * 100 })));
    line(tokenColor(el, "--foreground", "#ffb000"), 2, 0).setData(points.map(point => ({ time: point.time as Time, value: point.strategy * 100 })));
    const price = line(text, 1, 1);
    price.setData(points.map(point => ({ time: point.time as Time, value: point.close })));
    // Many fills would bury the price under letters, so busy runs keep small arrows only.
    const busy = trades.length > 12, size = busy ? 0.5 : 1;
    createSeriesMarkers(price, trades.flatMap(trade => [
      { time: trade.entryTime as Time, position: "belowBar" as const, shape: "arrowUp" as const, color: gain, size, ...(busy ? {} : { text: "B" }) },
      ...(trade.exitTime ? [{ time: trade.exitTime as Time, position: "aboveBar" as const, shape: "arrowDown" as const, color: loss, size, ...(busy ? {} : { text: "S" }) }] : []),
    ]).sort((a, b) => String(a.time).localeCompare(String(b.time))));
    const [top, bottom] = chart.panes();
    top?.setStretchFactor(3);
    bottom?.setStretchFactor(2);
    chart.timeScale().fitContent();
    // The library has no vertical line, so a dashed rule follows the boundary date as the chart moves or resizes.
    const place = () => {
      const mark = boundary.current;
      if (!mark) return;
      const x = chart.timeScale().timeToCoordinate(splitTime as Time);
      mark.style.display = x === null ? "none" : "block";
      if (x !== null) mark.style.transform = `translateX(${x}px)`;
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(place);
    // On a phone the curve is built while its tab is hidden, so it is fitted again once it has a real width.
    chart.timeScale().subscribeSizeChange(() => { chart.timeScale().fitContent(); place(); });
    place();
    return () => chart.remove();
  }, [points, trades, splitTime]);

  return <div className="relative h-80 w-full min-w-0 overflow-hidden sm:h-96 lg:h-[26rem]">
    <div ref={host} role="img" aria-label={`${symbol} backtest equity curve against buy and hold, with the price and fills below`} className="h-full w-full" />
    <div ref={boundary} aria-hidden="true" className="pointer-events-none absolute bottom-7 left-0 top-0 z-10 hidden border-l border-dashed border-foreground">
      <span className="absolute left-1 top-1 whitespace-nowrap bg-background px-1 text-[10px] text-foreground">OUT-OF-SAMPLE →</span>
    </div>
  </div>;
}
