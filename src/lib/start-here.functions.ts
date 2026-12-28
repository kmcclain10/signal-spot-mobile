import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { START_HERE_IDS, cleanStartHereDone } from './start-here';

export const getStartHere = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = context.supabase;
  const [profile, devices, paper] = await Promise.all([
    db.from('profiles').select('start_here_done,start_here_dismissed').eq('user_id', context.userId).maybeSingle(),
    db.from('push_devices').select('id', { count: 'exact', head: true }).eq('user_id', context.userId),
    db.from('connections').select('id', { count: 'exact', head: true }).eq('user_id', context.userId).eq('provider', 'alpaca').eq('environment', 'paper'),
  ]);
  if (profile.error) throw new Error('Could not load your Start Here progress');
  return {
    done: cleanStartHereDone(profile.data?.start_here_done),
    dismissed: profile.data?.start_here_dismissed ?? false,
    // A failed lookup just means the member ticks the step themselves.
    detected: { notifications: (devices.count ?? 0) > 0, alpaca: (paper.count ?? 0) > 0 },
  };
});

const saveSchema = z.object({
  done: z.array(z.string()).max(START_HERE_IDS.length * 2).optional(),
  dismissed: z.boolean().optional(),
});

export const saveStartHere = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => saveSchema.parse(input))
  .handler(async ({ data, context }) => {
    const patch: { start_here_done?: string[]; start_here_dismissed?: boolean } = {};
    if (data.done) patch.start_here_done = cleanStartHereDone(data.done);
    if (data.dismissed !== undefined) patch.start_here_dismissed = data.dismissed;
    if (!Object.keys(patch).length) return { saved: true };
    const r = await context.supabase.from('profiles').update(patch).eq('user_id', context.userId).select('user_id');
    if (r.error || !r.data.length) throw new Error('Could not save your progress');
    return { saved: true };
  });
