import { createWorkflow } from "@lovable.dev/workflows-sdk";

export const grokPostcloseReview = createWorkflow({
  id: "grok-postclose-review",
  version: "v1",
  description: "After the close, writes each member's daily bot review comparing raw signals with Grok-filtered trades.",
}).handler(async (ctx) => {
  const accounts = await ctx.step("list-accounts", async () => {
    const { listPostcloseUsers } = await import("@/lib/server/grok-engine.server");
    return listPostcloseUsers();
  }, { meta: {
    title: "Find accounts with signals",
    description: "Lists the members whose bot engine logged at least one signal today. Returns nobody on weekends and NYSE holidays, so no review is written for a day without activity.",
  } });
  const results = await Promise.all(accounts.map((account) =>
    ctx.step(`review-${account.userId}-${account.mode}`, async () => {
      const { runGrokPostclose } = await import("@/lib/server/grok-engine.server");
      return runGrokPostclose(account);
    }, { timeout: 150000, meta: {
      title: "Write the daily review",
      description: `Writes one member's post-close review for today and saves it with their daily results.
- Adds up today's signals, risk-guard blocks, Grok decisions, orders, slippage and Grok API cost.
- Compares the raw track (every signal that passed the limits, hypothetical at the mid price) with the Grok-filtered track (actual fills): win rate and net P&L.
- Asks Grok (grok-4.7) for a short Markdown post-mortem using only those numbers.
- Writes at most one review per member, day and account type. Places no orders.`,
      group: { id: "daily-reviews", label: "Daily reviews" },
    } }),
  ));
  return { reviews: results.length };
});
