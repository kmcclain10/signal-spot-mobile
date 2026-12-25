import { defineSchedule, every, registerWorkflows, weekly } from "@lovable.dev/workflows-sdk";
import { grokPremarketRegime } from "./grok-premarket-regime";
import { grokSignalScan } from "./grok-signal-scan";
import { grokPostcloseReview } from "./grok-postclose-review";
import { marketDataRefresh } from "./market-data-refresh";

const weekdays = ["mon", "tue", "wed", "thu", "fri"] as const;
// Eastern time zone, so daylight saving needs no manual change.
const premarket = defineSchedule({ id: "grok-premarket-regime", workflow: grokPremarketRegime, cadence: weekly({ on: [...weekdays], at: [8] }), timeZone: "America/New_York", input: {}, overlapPolicy: "skip" });
const scan = defineSchedule({ id: "grok-signal-scan", workflow: grokSignalScan, cadence: every({ minutes: 5 }), timeZone: "America/New_York", input: {}, overlapPolicy: "skip" });
const postclose = defineSchedule({ id: "grok-postclose-review", workflow: grokPostcloseReview, cadence: weekly({ on: [...weekdays], at: [16] }), timeZone: "America/New_York", input: {}, overlapPolicy: "skip" });
const marketData = defineSchedule({ id: "market-data-refresh", workflow: marketDataRefresh, cadence: every({ minutes: 5 }), timeZone: "America/New_York", input: {}, overlapPolicy: "skip" });

export default registerWorkflows({ workflows: [grokPremarketRegime, grokSignalScan, grokPostcloseReview, marketDataRefresh], triggers: [premarket, scan, postclose, marketData] });
