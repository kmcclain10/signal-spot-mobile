// Start Here: the five getting-started steps members see after signing up.
// Pure rules only — no broker, order or plan behavior lives here.
export const START_HERE_STEPS = [
  {
    id: 'notifications',
    title: 'Turn on notifications',
    body: 'Allow browser alerts on this device so rule triggers reach you when the app is in the background. We send the same alert to every member at the same time.',
  },
  {
    id: 'focus',
    title: 'Pick your starting focus',
    body: 'Choose one or two published strategies and a short list of tickers instead of following everything at once. Read the rules first so you know exactly what triggers each alert.',
  },
  {
    id: 'alpaca',
    title: 'Connect an Alpaca paper account',
    body: 'Paper trading uses simulated money in your own Alpaca account. Create paper API keys at Alpaca, then add them under Connections. We recommend staying on paper until the workflow feels familiar.',
  },
  {
    id: 'workspace',
    title: 'Learn the workspace',
    body: 'Each area does one job. Open them once so you know where things are.',
  },
  {
    id: 'practice',
    title: 'Practice and risk basics',
    body: 'Before testing anything, confirm the PAPER badge at the top of the screen, check your buying power and Alpaca options approval level, and find the daily loss cap and the pause and flatten controls on Bots. This is general education, not personalized investment advice.',
  },
] as const;

export type StartHereStepId = (typeof START_HERE_STEPS)[number]['id'];
export const START_HERE_IDS: readonly StartHereStepId[] = START_HERE_STEPS.map((s) => s.id);

/** Steps we can confirm from the member's own account without a checkmark. */
export type StartHereDetected = { notifications: boolean; alpaca: boolean };

export function cleanStartHereDone(done: readonly unknown[] | null | undefined): StartHereStepId[] {
  const seen = new Set((done ?? []).filter((d): d is string => typeof d === 'string'));
  return START_HERE_IDS.filter((id) => seen.has(id));
}

export function startHereProgress(done: readonly unknown[] | null | undefined, detected: StartHereDetected) {
  const checked = new Set<string>(cleanStartHereDone(done));
  const steps = START_HERE_STEPS.map((s) => {
    const auto = (s.id === 'notifications' && detected.notifications) || (s.id === 'alpaca' && detected.alpaca);
    return { ...s, auto, complete: auto || checked.has(s.id) };
  });
  const completed = steps.filter((s) => s.complete).length;
  return { steps, completed, total: steps.length, finished: completed === steps.length, next: steps.find((s) => !s.complete)?.id ?? null };
}

/** The Home card shows until the member hides it or finishes every step. */
export function showStartHereCard(dismissed: boolean, finished: boolean) {
  return !dismissed && !finished;
}
