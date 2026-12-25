import { createWorkflow } from "@lovable.dev/workflows-sdk";

export const grokPremarketRegime = createWorkflow({
  id: "grok-premarket-regime",
  version: "v1",
  description: "Asks Grok for the day's market regime before the open and saves it for the bot engine.",
}).handler(async (ctx) => {
  const force = (ctx.input as { force?: unknown } | null | undefined)?.force === true;
  return await ctx.step("read-regime", async () => {
    const { runGrokPremarket } = await import("@/lib/server/grok-engine.server");
    return runGrokPremarket({ force });
  }, { timeout: 120000, meta: {
    title: "Read the market regime",
    description: `Asks Grok (grok-4.7) to classify today's session and saves one regime read per trading day.
- Reads SPY and QQQ prior close, pre-market gap and the last five days of moves through an existing Alpaca paper connection.
- Skips weekends and NYSE holidays unless a test run forces it.
- Saves trend, chop or event-heavy, the bias, volatility, catalysts, allowed strategies and a size bias that can only reduce trade size.
- Saves nothing when Grok's answer is not valid, and never writes a second read for the same day.
- Places no orders.`,
  } });
});
