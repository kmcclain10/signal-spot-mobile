import { createWorkflow } from "@lovable.dev/workflows-sdk";

export const grokSignalScan = createWorkflow({
  id: "grok-signal-scan",
  version: "v1",
  description: "Every 5 minutes during market hours: manages open bot positions, scans for strategy signals, applies the risk guard and Grok gate, and places approved limit orders.",
}).handler(async (ctx) => {
  const userIds = await ctx.step("list-accounts", async () => {
    const { listEngineUsers } = await import("@/lib/server/grok-engine.server");
    return listEngineUsers();
  }, { meta: {
    title: "Find active bot accounts",
    description: `Lists the members whose bot engine needs attention right now.
- Returns nobody outside NYSE regular hours, on weekends and on holidays.
- Includes members whose bot is switched on.
- Also includes members who still have an open engine position, even if their bot or kill switch has since changed.`,
  } });
  const results = await Promise.all(userIds.map((userId) =>
    ctx.step(`cycle-${userId}`, async () => {
      const { runGrokUserCycle } = await import("@/lib/server/grok-engine.server");
      return runGrokUserCycle(userId);
    }, { timeout: 180000, meta: {
      title: "Run one account's cycle",
      description: `Runs one pass of the bot engine for one member on their own Alpaca account (paper unless live mode is confirmed).
- Stops immediately when Alpaca's clock says the market is closed.
- Manages open positions first: +40% take-profit, -30% stop-loss, a trailing stop after +25%, and a full close at the flatten time (3:45 PM ET by default).
- Turns on the kill switch and closes the engine's positions when the daily loss limit is reached.
- Until the entry cutoff (3:00 PM ET by default), scans the member's symbols on 5- and 15-minute bars with their enabled strategies.
- Logs every signal with the exact reason it passed or failed the risk limits.
- Asks Grok (grok-4.3) to approve, skip or reduce each signal that passed; a Grok error skips the trade unless the member chose otherwise.
- Places approved trades as limit day orders only, waits about 20 seconds for a fill and cancels what is left.
- Only ever closes positions this engine opened.`,
      group: { id: "account-cycles", label: "Account cycles" },
    } }),
  ));
  return { accounts: userIds.length, results };
});
