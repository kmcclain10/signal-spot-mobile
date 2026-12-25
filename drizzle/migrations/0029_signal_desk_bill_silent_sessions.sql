CREATE OR REPLACE FUNCTION public.voice_session_start(_user uuid, _mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE cfg public.voice_runtime_config; q public.voice_usage_quotas; r record; tier text; daily numeric; sid uuid; remaining numeric;
  today date := (now() AT TIME ZONE 'America/New_York')::date; mon text := to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM');
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('voice_session_start'));
  SELECT * INTO cfg FROM public.voice_runtime_config;
  IF NOT cfg.feature_enabled AND NOT public.has_role(_user, 'admin') THEN RETURN jsonb_build_object('ok', false, 'code', 'disabled'); END IF;
  IF cfg.global_kill_switch THEN RETURN jsonb_build_object('ok', false, 'code', 'paused'); END IF;
  -- Sessions that stopped checking in are billed through the 90-second grace window, so every issued token counts.
  FOR r IN SELECT id, last_heartbeat_at FROM public.voice_sessions WHERE status = 'active' AND last_heartbeat_at < now() - interval '90 seconds' LOOP
    PERFORM public.voice_settle(r.id, LEAST(now(), r.last_heartbeat_at + interval '90 seconds'), 'expired', 'heartbeat_lost', 0);
  END LOOP;
  -- One session per member: a new one replaces any the member still has open.
  FOR r IN SELECT id FROM public.voice_sessions WHERE status = 'active' AND user_id = _user LOOP
    PERFORM public.voice_settle(r.id, now(), 'ended', 'replaced', 0);
  END LOOP;
  SELECT * INTO cfg FROM public.voice_runtime_config;
  IF cfg.spend_day = today AND cfg.spend_today_usd >= cfg.global_daily_spend_cap_usd THEN RETURN jsonb_build_object('ok', false, 'code', 'spend_cap'); END IF;
  IF (SELECT count(*) FROM public.voice_sessions WHERE status = 'active') >= cfg.max_concurrent_sessions THEN RETURN jsonb_build_object('ok', false, 'code', 'busy'); END IF;
  tier := public.plan_tier(_user);
  IF tier IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'plan'); END IF;
  IF EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = _user AND s.status = 'trialing' AND (s.current_period_end IS NULL OR s.current_period_end > now()))
     AND NOT EXISTS (SELECT 1 FROM public.plan_grants g WHERE g.user_id = _user) THEN
    tier := 'trial'; daily := cfg.trial_daily_minutes;
  ELSIF tier = 'bots' THEN daily := cfg.automation_daily_minutes;
  ELSE daily := cfg.alerts_daily_minutes; END IF;
  INSERT INTO public.voice_usage_quotas (user_id, plan_tier, daily_minute_cap, monthly_minute_cap, day_key, month_key)
    VALUES (_user, tier, daily, daily * 20, today, mon)
  ON CONFLICT (user_id) DO UPDATE SET plan_tier = EXCLUDED.plan_tier, daily_minute_cap = EXCLUDED.daily_minute_cap, monthly_minute_cap = EXCLUDED.monthly_minute_cap,
    minutes_used_today = CASE WHEN public.voice_usage_quotas.day_key = today THEN public.voice_usage_quotas.minutes_used_today ELSE 0 END,
    minutes_used_month = CASE WHEN public.voice_usage_quotas.month_key = mon THEN public.voice_usage_quotas.minutes_used_month ELSE 0 END,
    day_key = today, month_key = mon, updated_at = now()
  RETURNING * INTO q;
  IF q.voice_disabled THEN RETURN jsonb_build_object('ok', false, 'code', 'disabled'); END IF;
  remaining := LEAST(q.daily_minute_cap - q.minutes_used_today, q.monthly_minute_cap - q.minutes_used_month);
  IF remaining <= 0 THEN RETURN jsonb_build_object('ok', false, 'code', 'quota', 'remaining_minutes_today', 0); END IF;
  INSERT INTO public.voice_sessions (user_id, mode) VALUES (_user, _mode) RETURNING id INTO sid;
  RETURN jsonb_build_object('ok', true, 'session_id', sid, 'remaining_minutes_today', round(remaining, 2),
    'voice', COALESCE((SELECT voice_name FROM public.user_voice_prefs WHERE user_id = _user), 'lux'));
END $function$;
