CREATE OR REPLACE FUNCTION public.voice_settle(_id uuid, _end timestamptz, _status text, _reason text, _turns int)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.voice_sessions; secs int; mins numeric; cost numeric;
  today date := (now() AT TIME ZONE 'America/New_York')::date; mon text := to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM');
BEGIN
  SELECT * INTO s FROM public.voice_sessions WHERE id = _id AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  secs := GREATEST(0, EXTRACT(EPOCH FROM (GREATEST(_end, s.started_at) - s.started_at)))::int;
  mins := secs / 60.0;
  cost := round(mins * 0.08 + GREATEST(0, LEAST(COALESCE(_turns, 0), 500)) * 0.004, 4);
  UPDATE public.voice_sessions SET status = _status, ended_at = GREATEST(_end, s.started_at), duration_seconds = secs, cost_estimate_usd = cost, end_reason = _reason WHERE id = _id;
  UPDATE public.voice_usage_quotas SET
    minutes_used_today = CASE WHEN day_key = today THEN minutes_used_today ELSE 0 END + mins,
    minutes_used_month = CASE WHEN month_key = mon THEN minutes_used_month ELSE 0 END + mins,
    day_key = today, month_key = mon, updated_at = now() WHERE user_id = s.user_id;
  UPDATE public.voice_runtime_config SET spend_today_usd = CASE WHEN spend_day = today THEN spend_today_usd ELSE 0 END + cost, spend_day = today WHERE id = true;
END $$;