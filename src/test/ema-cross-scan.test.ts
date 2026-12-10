import { describe, it, expect, vi, afterEach } from "vitest";
import { ema, resampleFromOpen, classifyCross, completedBars, matchesFilters, emaScanSettingsSchema, defaultEmaScanSettings, type ScanBar } from "@/lib/ema-cross-scan";
import { fetchBarsPage, resetScanState, runEmaScan } from "@/lib/server/ema-scan.server";
import { IwmAlpacaError } from "@/lib/server/iwm-alpaca.server";

const bar = (t: string, c: number, extra: Partial<ScanBar> = {}): ScanBar => ({ t, o: c, h: c, l: c, c, v: 100, ...extra });
const s = { fast: 3, slow: 5, gapPct: 0.3, converging: 3, recent: 2 };

describe("EMA math", () => {
  it("seeds from the first value and uses alpha 2/(len+1)", () => {
    expect(ema([1, 2, 3], 3)).toEqual([1, 1.5, 2.25]);
    expect(ema([10, 10, 10], 9)).toEqual([10, 10, 10]);
  });
});

describe("9:30-anchored resampling", () => {
  // Dec 8 2026 is EST (UTC-5): 09:30 ET = 14:30Z. Thirteen 30-minute regular-hours bars.
  const day = Array.from({ length: 13 }, (_, i) => bar(new Date(Date.parse("2026-12-08T14:30:00Z") + i * 1800000).toISOString(), 100 + i, { h: 200 + i, l: 50 - i }));
  it("builds 1h bars starting 9:30 with a final 15:30–16:00 partial bar", () => {
    const h = resampleFromOpen([bar("2026-12-08T14:00:00Z", 1), ...day], 60);
    expect(h.map(b => b.t)).toEqual(["14:30", "15:30", "16:30", "17:30", "18:30", "19:30", "20:30"].map(t => `2026-12-08T${t}:00.000Z`));
    expect(h[0]).toMatchObject({ o: 100, c: 101, h: 201, l: 49, v: 200 });
    expect(h[6]).toMatchObject({ c: 112, v: 100, end: "2026-12-08T21:00:00.000Z" });
  });
  it("builds 4h bars 9:30–13:30 and 13:30–16:00", () => {
    const h = resampleFromOpen(day, 240);
    expect(h.map(b => [b.t, b.end, b.c])).toEqual([["2026-12-08T14:30:00.000Z", "2026-12-08T18:30:00.000Z", 107], ["2026-12-08T18:30:00.000Z", "2026-12-08T21:00:00.000Z", 112]]);
  });
  it("drops a still-forming bar unless the live bar is requested", () => {
    const h = resampleFromOpen(day.slice(0, 3), 60), now = new Date("2026-12-08T16:00:00Z");
    expect(completedBars(h, "1h", now, false)).toHaveLength(1);
    expect(completedBars(h, "1h", now, true)).toHaveLength(2);
  });
});

describe("cross detection", () => {
  const flat = Array(20).fill(100);
  it("flags a fresh bullish cross", () => expect(classifyCross([...flat.map((v, i) => v - i * 0.2), 98, 103], s)?.status).toBe("crossed-up"));
  it("flags a fresh bearish cross", () => expect(classifyCross([...flat.map((v, i) => v + i * 0.2), 102, 97], s)?.status).toBe("crossed-down"));
  it("flags a converging near-bullish setup", () => {
    const down = flat.map((v, i) => v - i * 0.5);
    const r = classifyCross([...down, 90.4, 90.4, 90.5, 90.6], { ...s, gapPct: 1 });
    expect(r?.status).toBe("near-bullish");
  });
  it("ignores a diverging trend", () => expect(classifyCross(flat.map((v, i) => v - i), { ...s, gapPct: 5 })).toBeNull());
  it("quick filters split fresh crosses from coiling setups", () => {
    expect(matchesFilters("crossed-up", "all", "bull-cross")).toBe(true);
    expect(matchesFilters("near-bearish", "all", "bull-cross")).toBe(false);
    expect(matchesFilters("near-bearish", "all", "coiling")).toBe(true);
    expect(matchesFilters("crossed-down", "bullish", "all")).toBe(false);
  });
  it("requires the fast EMA to be shorter than the slow EMA", () => expect(emaScanSettingsSchema.safeParse({ fast: 20, slow: 9 }).success).toBe(false));
});

describe("scans outside regular market hours", () => {
  afterEach(() => resetScanState());

  const hourlyBars = (day: string) => [
    bar(`${day}T14:30:00Z`, 10),
    ...[15, 16, 17, 18, 19, 20].map((hour, i) => bar(`${day}T${String(hour).padStart(2, "0")}:00:00Z`, [9, 8, 7, 6, 5, 20][i]!)),
  ];
  const settings = defaultEmaScanSettings();
  const regularSettings = { ...settings, fast: 3, slow: 5, universe: "custom" as const, customSymbols: ["AAPL"], alignment: "clock" as const };

  it.each([
    ["after hours", "2026-12-08T23:00:00Z", "2026-12-08"],
    ["overnight", "2026-12-09T07:00:00Z", "2026-12-08"],
    ["premarket", "2026-12-09T12:00:00Z", "2026-12-08"],
    ["on a weekend", "2026-12-05T18:00:00Z", "2026-12-04"],
  ])("uses the latest completed session bars %s", async (_label, nowValue, day) => {
    const now = new Date(nowValue);
    const call = vi.fn().mockResolvedValue({ bars: { AAPL: hourlyBars(day) } });
    const result = await runEmaScan({ call }, regularSettings, now, vi.fn(async () => {}));

    expect(result.scanned).toBe(1);
    expect(result.rows[0]).toMatchObject({ symbol: "AAPL", status: "crossed-up", lastBar: `${day} 15:00` });
    expect(result.latestBar).toBe(`${day} 15:00`);
    const params = new URLSearchParams(String(call.mock.calls[0]![0]).split("?")[1]);
    expect(params.get("end")).toBe(now.toISOString());
  });

  it("includes completed premarket and after-hours bars only in extended-hours mode", async () => {
    const withExtended = [
      ...hourlyBars("2026-12-08"),
      bar("2026-12-08T22:00:00Z", 21), // 17:00 ET after hours
      bar("2026-12-09T09:00:00Z", 22), // 04:00 ET premarket
    ];
    const call = vi.fn().mockResolvedValue({ bars: { AAPL: withExtended } });
    const result = await runEmaScan({ call }, { ...regularSettings, session: "extended", recent: 3 }, new Date("2026-12-09T12:00:00Z"), vi.fn(async () => {}));

    expect(result.latestBar).toBe("2026-12-09 04:00");
    expect(result.rows[0]?.lastBar).toBe("2026-12-09 04:00");
  });
});

describe("Alpaca download safety", () => {
  afterEach(() => resetScanState());
  const sleep = vi.fn(async () => {});
  it("backs off and retries after HTTP 429", async () => {
    const call = vi.fn().mockRejectedValueOnce(new IwmAlpacaError(429, "rate")).mockResolvedValueOnce({ bars: {} });
    await expect(fetchBarsPage({ call }, { end: new Date().toISOString() }, sleep)).resolves.toEqual({ bars: {} });
    expect(call).toHaveBeenCalledTimes(2);
  });
  it("retries with end 16 minutes ago when recent SIP data is blocked", async () => {
    const now = Date.now();
    const call = vi.fn().mockRejectedValueOnce(new IwmAlpacaError(403, "sip")).mockResolvedValueOnce({ bars: {} });
    await fetchBarsPage({ call }, { end: new Date(now).toISOString() }, sleep);
    const end = Date.parse(new URLSearchParams(String(call.mock.calls[1]![0]).split("?")[1]).get("end")!);
    expect(now - end).toBeGreaterThanOrEqual(16 * 60000 - 1000);
  });
});
