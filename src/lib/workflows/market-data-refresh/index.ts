import { createWorkflow } from "@lovable.dev/workflows-sdk";

export const marketDataRefresh = createWorkflow({
  id: "market-data-refresh",
  version: "v1",
  description: "Keeps the Signal Desk's shared market data fresh: top movers, news, at-the-money implied volatility and, once a calendar provider is connected, earnings and economic events.",
}).handler(async (ctx) => {
  const job = (ctx.input as { job?: unknown } | null | undefined)?.job;
  return await ctx.step("refresh-market-data", async () => {
    const { runMarketRefresh } = await import("@/lib/server/voice-desk.server");
    return runMarketRefresh({ job: typeof job === "string" ? job : undefined });
  }, { timeout: 120000, meta: {
    title: "Refresh market data",
    description: `Updates the shared market data the Signal Desk reads from. It only reads data and never places an order.
- Movers and news: every 5 minutes from 8:00 AM to 5:00 PM ET on trading days, and every 30 minutes otherwise.
- Implied volatility for SPY, QQQ, IWM and eight large caps: every 5 minutes during the regular session.
- Earnings and economic events: 6:00 AM and 5:00 PM ET on trading days, only once a calendar provider key is saved.
- Does nothing on a tick where no job is due, so the database can rest overnight.
- Reads through an existing Alpaca paper connection with read-only requests.
- If a source fails, the previous data stays in place and nothing is made up.
- A test run can pass a job of movers, news, iv, events or all to force it.`,
  } });
});
