-- Signal Desk step 4: first-use notice, refusal log and staff usage figures.
ALTER TABLE public.user_voice_prefs ADD COLUMN notice_acknowledged_at timestamptz;

-- Voice requests the desk refused (minutes used up, desk busy, daily spend cap, paused). No audio and no transcripts.
CREATE TABLE public.voice_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('quota','busy','spend_cap','paused','plan','disabled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX voice_events_created_idx ON public.voice_events (created_at DESC);
CREATE INDEX voice_events_user_idx ON public.voice_events (user_id);
GRANT SELECT ON public.voice_events TO authenticated;
GRANT ALL ON public.voice_events TO service_role;
ALTER TABLE public.voice_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read voice events" ON public.voice_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- Daily usage figures by Eastern date, newest first. Called by server code only, after it has verified staff access.
CREATE FUNCTION public.voice_telemetry(_days int)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  WITH bounds AS (SELECT (now() AT TIME ZONE 'America/New_York')::date AS today, LEAST(GREATEST(COALESCE(_days, 14), 1), 60) AS n),
  days AS (SELECT (b.today - g)::date AS day FROM bounds b, generate_series(0, (SELECT n - 1 FROM bounds)) g),
  s AS (
    SELECT (started_at AT TIME ZONE 'America/New_York')::date AS day,
      count(*) AS sessions,
      COALESCE(sum(duration_seconds) FILTER (WHERE mode = 'push_to_talk'), 0) / 60.0 AS push_to_talk_minutes,
      COALESCE(sum(duration_seconds) FILTER (WHERE mode = 'hands_free'), 0) / 60.0 AS hands_free_minutes,
      COALESCE(sum(duration_seconds) FILTER (WHERE mode = 'text'), 0) / 60.0 AS text_minutes,
      COALESCE(sum(cost_estimate_usd), 0) AS cost_usd,
      COALESCE(avg(duration_seconds) FILTER (WHERE status <> 'active'), 0) AS avg_seconds,
      count(*) FILTER (WHERE status = 'capped') AS capped,
      count(*) FILTER (WHERE status = 'expired' OR end_reason IN ('token_failed', 'connect_failed', 'socket_closed')) AS errors
    FROM public.voice_sessions, bounds b
    WHERE started_at >= ((b.today - b.n)::timestamp AT TIME ZONE 'America/New_York')
    GROUP BY 1),
  e AS (
    SELECT (created_at AT TIME ZONE 'America/New_York')::date AS day,
      count(*) FILTER (WHERE kind = 'quota') AS quota, count(*) FILTER (WHERE kind = 'busy') AS busy,
      count(*) FILTER (WHERE kind IN ('spend_cap', 'paused')) AS paused
    FROM public.voice_events, bounds b
    WHERE created_at >= ((b.today - b.n)::timestamp AT TIME ZONE 'America/New_York')
    GROUP BY 1)
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'day', d.day, 'sessions', COALESCE(s.sessions, 0),
    'push_to_talk_minutes', round(COALESCE(s.push_to_talk_minutes, 0), 1), 'hands_free_minutes', round(COALESCE(s.hands_free_minutes, 0), 1), 'text_minutes', round(COALESCE(s.text_minutes, 0), 1),
    'cost_usd', round(COALESCE(s.cost_usd, 0), 2), 'avg_seconds', round(COALESCE(s.avg_seconds, 0)),
    'quota_hits', COALESCE(s.capped, 0) + COALESCE(e.quota, 0), 'busy_rejections', COALESCE(e.busy, 0), 'paused_rejections', COALESCE(e.paused, 0), 'errors', COALESCE(s.errors, 0)
  ) ORDER BY d.day DESC), '[]'::jsonb)
  FROM days d LEFT JOIN s ON s.day = d.day LEFT JOIN e ON e.day = d.day;
$$;
REVOKE ALL ON FUNCTION public.voice_telemetry(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voice_telemetry(int) TO service_role;
