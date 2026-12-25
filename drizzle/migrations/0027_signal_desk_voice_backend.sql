
CREATE TABLE public.market_movers_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('gainers','losers','most_actives')),
  rank int NOT NULL CHECK (rank >= 1),
  symbol text NOT NULL,
  price numeric, change numeric, percent_change numeric, volume bigint, trade_count bigint,
  source_last_updated timestamptz,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  feed_note text,
  UNIQUE (kind, rank)
);
CREATE TABLE public.market_news_cache (
  id bigint PRIMARY KEY,
  headline text NOT NULL, summary text, source text, author text, url text,
  symbols text[] NOT NULL DEFAULT '{}',
  created_at_source timestamptz NOT NULL, updated_at_source timestamptz,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_news_cache_created_idx ON public.market_news_cache (created_at_source DESC);
CREATE INDEX market_news_cache_symbols_idx ON public.market_news_cache USING gin (symbols);
CREATE TABLE public.market_events_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL UNIQUE,
  event_type text NOT NULL CHECK (event_type IN ('earnings','macro')),
  event_date date NOT NULL, event_time text, symbol text, title text NOT NULL, country text, impact text,
  eps_estimated numeric, eps_actual numeric, revenue_estimated numeric, revenue_actual numeric,
  source text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_events_cache_date_idx ON public.market_events_cache (event_date, event_type);
CREATE TABLE public.ticker_iv_cache (
  symbol text NOT NULL, expiration_date date NOT NULL,
  underlying_price numeric NOT NULL, atm_strike numeric NOT NULL,
  atm_call_iv numeric, atm_put_iv numeric, atm_iv numeric, atm_call_delta numeric, atm_put_delta numeric,
  feed text NOT NULL CHECK (feed IN ('opra','indicative')),
  snapshot_time timestamptz,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (symbol, expiration_date)
);
CREATE INDEX ticker_iv_cache_fetched_idx ON public.ticker_iv_cache (symbol, fetched_at DESC);
CREATE TABLE public.ticker_iv_daily_history (
  symbol text NOT NULL, trade_date date NOT NULL, atm_iv numeric NOT NULL,
  feed text NOT NULL CHECK (feed IN ('opra','indicative')),
  PRIMARY KEY (symbol, trade_date)
);
CREATE TABLE public.voice_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz,
  last_heartbeat_at timestamptz NOT NULL DEFAULT now(),
  duration_seconds int NOT NULL DEFAULT 0,
  mode text NOT NULL CHECK (mode IN ('push_to_talk','hands_free','text','briefing')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','expired','capped')),
  cost_estimate_usd numeric NOT NULL DEFAULT 0,
  end_reason text
);
CREATE INDEX voice_sessions_user_idx ON public.voice_sessions (user_id, started_at DESC);
CREATE INDEX voice_sessions_active_idx ON public.voice_sessions (status) WHERE status = 'active';
CREATE TABLE public.voice_usage_quotas (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  plan_tier text,
  daily_minute_cap numeric NOT NULL DEFAULT 0, monthly_minute_cap numeric NOT NULL DEFAULT 0,
  minutes_used_today numeric NOT NULL DEFAULT 0, minutes_used_month numeric NOT NULL DEFAULT 0,
  day_key date, month_key text,
  voice_disabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.user_voice_prefs (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  voice_name text NOT NULL DEFAULT 'lux' CHECK (voice_name ~ '^[a-z]{2,20}$'),
  briefing_enabled boolean NOT NULL DEFAULT true,
  continuous_listen_opt_in boolean NOT NULL DEFAULT false,
  muted boolean NOT NULL DEFAULT false,
  preferred_mode text NOT NULL DEFAULT 'push_to_talk' CHECK (preferred_mode IN ('push_to_talk','hands_free','text')),
  accent text NOT NULL DEFAULT 'amber' CHECK (accent IN ('amber','cyan','emerald')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.voice_runtime_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  feature_enabled boolean NOT NULL DEFAULT false,
  global_kill_switch boolean NOT NULL DEFAULT false,
  global_daily_spend_cap_usd numeric NOT NULL DEFAULT 25,
  spend_today_usd numeric NOT NULL DEFAULT 0,
  spend_day date,
  max_concurrent_sessions int NOT NULL DEFAULT 8,
  idle_sleep_seconds int NOT NULL DEFAULT 75,
  hands_free_idle_sleep_seconds int NOT NULL DEFAULT 60,
  alerts_daily_minutes numeric NOT NULL DEFAULT 10,
  automation_daily_minutes numeric NOT NULL DEFAULT 20,
  trial_daily_minutes numeric NOT NULL DEFAULT 5,
  options_feed text NOT NULL DEFAULT 'indicative' CHECK (options_feed IN ('opra','indicative')),
  stock_feed text NOT NULL DEFAULT 'iex' CHECK (stock_feed IN ('iex','sip','delayed_sip'))
);
CREATE TABLE public.briefing_audio_cache (
  text_hash text PRIMARY KEY, voice_name text NOT NULL, storage_path text NOT NULL,
  char_count int NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.market_movers_cache, public.market_news_cache, public.market_events_cache, public.ticker_iv_cache TO authenticated;
GRANT SELECT ON public.voice_sessions, public.voice_usage_quotas, public.voice_runtime_config TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.user_voice_prefs TO authenticated;
GRANT ALL ON public.market_movers_cache, public.market_news_cache, public.market_events_cache, public.ticker_iv_cache,
  public.ticker_iv_daily_history, public.voice_sessions, public.voice_usage_quotas, public.user_voice_prefs,
  public.voice_runtime_config, public.briefing_audio_cache TO service_role;

ALTER TABLE public.market_movers_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_news_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_events_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticker_iv_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticker_iv_daily_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_usage_quotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_voice_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_runtime_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.briefing_audio_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read market movers" ON public.market_movers_cache FOR SELECT TO authenticated USING (true);
CREATE POLICY "Members read market news" ON public.market_news_cache FOR SELECT TO authenticated USING (true);
CREATE POLICY "Members read market events" ON public.market_events_cache FOR SELECT TO authenticated USING (true);
CREATE POLICY "Members read implied volatility" ON public.ticker_iv_cache FOR SELECT TO authenticated USING (true);
CREATE POLICY "Members read own voice sessions" ON public.voice_sessions FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Members read own voice quota" ON public.voice_usage_quotas FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Members read own voice preferences" ON public.user_voice_prefs FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Members add own voice preferences" ON public.user_voice_prefs FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Members change own voice preferences" ON public.user_voice_prefs FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Staff read voice controls" ON public.voice_runtime_config FOR SELECT TO authenticated USING (public.has_role((SELECT auth.uid()), 'admin'));

INSERT INTO public.voice_runtime_config (id) VALUES (true);

-- Closes one active session, counting its minutes and estimated cost exactly once.
CREATE FUNCTION public.voice_settle(_id uuid, _end timestamptz, _status text, _reason text, _turns int)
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
  UPDATE public.voice_runtime_config SET spend_today_usd = CASE WHEN spend_day = today THEN spend_today_usd ELSE 0 END + cost, spend_day = today;
END $$;

CREATE FUNCTION public.voice_session_start(_user uuid, _mode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cfg public.voice_runtime_config; q public.voice_usage_quotas; r record; tier text; daily numeric; sid uuid; remaining numeric;
  today date := (now() AT TIME ZONE 'America/New_York')::date; mon text := to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM');
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('voice_session_start'));
  SELECT * INTO cfg FROM public.voice_runtime_config;
  IF NOT cfg.feature_enabled AND NOT public.has_role(_user, 'admin') THEN RETURN jsonb_build_object('ok', false, 'code', 'disabled'); END IF;
  IF cfg.global_kill_switch THEN RETURN jsonb_build_object('ok', false, 'code', 'paused'); END IF;
  -- Sessions that stopped checking in are closed at their last check-in and their minutes counted.
  FOR r IN SELECT id, last_heartbeat_at FROM public.voice_sessions WHERE status = 'active' AND last_heartbeat_at < now() - interval '90 seconds' LOOP
    PERFORM public.voice_settle(r.id, r.last_heartbeat_at, 'expired', 'heartbeat_lost', 0);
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
END $$;

CREATE FUNCTION public.voice_session_touch(_user uuid, _session uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.voice_sessions; q public.voice_usage_quotas; cfg public.voice_runtime_config; remaining numeric;
BEGIN
  SELECT * INTO s FROM public.voice_sessions WHERE id = _session AND user_id = _user AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'ended'); END IF;
  SELECT * INTO cfg FROM public.voice_runtime_config;
  SELECT * INTO q FROM public.voice_usage_quotas WHERE user_id = _user;
  IF cfg.global_kill_switch OR COALESCE(q.voice_disabled, false) THEN
    PERFORM public.voice_settle(_session, now(), 'ended', 'paused', 0);
    RETURN jsonb_build_object('ok', false, 'code', 'paused');
  END IF;
  remaining := LEAST(q.daily_minute_cap - q.minutes_used_today, q.monthly_minute_cap - q.minutes_used_month) - EXTRACT(EPOCH FROM (now() - s.started_at)) / 60.0;
  IF remaining <= 0 THEN
    PERFORM public.voice_settle(_session, now(), 'capped', 'quota', 0);
    RETURN jsonb_build_object('ok', false, 'code', 'quota', 'remaining_minutes_today', 0);
  END IF;
  UPDATE public.voice_sessions SET last_heartbeat_at = now(), duration_seconds = EXTRACT(EPOCH FROM (now() - started_at))::int WHERE id = _session;
  RETURN jsonb_build_object('ok', true, 'remaining_minutes_today', round(remaining, 2));
END $$;

CREATE FUNCTION public.voice_session_end(_user uuid, _session uuid, _reason text, _turns int)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.voice_sessions;
BEGIN
  SELECT * INTO s FROM public.voice_sessions WHERE id = _session AND user_id = _user;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  -- A late "end" cannot bill time the session was not checking in for.
  PERFORM public.voice_settle(_session, LEAST(now(), s.last_heartbeat_at + interval '90 seconds'), 'ended', left(COALESCE(_reason, 'closed'), 60), _turns);
  SELECT * INTO s FROM public.voice_sessions WHERE id = _session;
  RETURN jsonb_build_object('ok', true, 'status', s.status, 'duration_seconds', s.duration_seconds, 'cost_estimate_usd', s.cost_estimate_usd);
END $$;

REVOKE ALL ON FUNCTION public.voice_settle(uuid, timestamptz, text, text, int), public.voice_session_start(uuid, text),
  public.voice_session_touch(uuid, uuid), public.voice_session_end(uuid, uuid, text, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voice_settle(uuid, timestamptz, text, text, int), public.voice_session_start(uuid, text),
  public.voice_session_touch(uuid, uuid), public.voice_session_end(uuid, uuid, text, int) TO service_role;
