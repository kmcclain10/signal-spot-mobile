import { createServerFn } from '@tanstack/react-start';
import { loadPublicSignals } from './server/public-signals.server';

/** Public by design: returns only counts, tickers and the one featured signal. */
export const getPublicSignals = createServerFn({ method: 'GET' }).handler(async () => {
  try { return await loadPublicSignals(); }
  catch { console.error('Public signal snapshot unavailable'); return null; }
});
