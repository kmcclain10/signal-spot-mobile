import { createClient } from '@supabase/supabase-js';
import { mapPublicSignals } from '@/lib/public-signals';

/** Anonymous read of the aggregate-only snapshot. Uses the publishable key, never the service role. */
export async function loadPublicSignals(now = new Date()) {
  const url = process.env['SUPABASE_URL'], key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (!url || !key) throw new Error('Public signal snapshot is not configured');
  const db = createClient(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith('sb_') && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization');
      headers.set('apikey', key);
      return fetch(input, { ...init, headers });
    } },
  });
  const result = await db.rpc('public_signal_snapshot');
  if (result.error) throw new Error('Public signal snapshot unavailable');
  return mapPublicSignals(result.data, now);
}
