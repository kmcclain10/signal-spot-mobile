CREATE TABLE public.public_signal_feature (
  id text PRIMARY KEY CHECK (id = 'home'),
  strategy_id text NOT NULL,
  symbol text NOT NULL CHECK (symbol ~ '^[A-Z][A-Z0-9.-]{0,9}$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.public_signal_feature TO authenticated;
GRANT ALL ON public.public_signal_feature TO service_role;
ALTER TABLE public.public_signal_feature ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read featured signal" ON public.public_signal_feature FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY "Admins change featured signal" ON public.public_signal_feature FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
INSERT INTO public.public_signal_feature (id, strategy_id, symbol) VALUES ('home', 'orb', 'SPY');

CREATE INDEX IF NOT EXISTS strategy_alerts_created_at_idx ON public.strategy_alerts (created_at DESC);

CREATE FUNCTION public.public_signal_snapshot() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH cfg AS (SELECT strategy_id, symbol FROM public.public_signal_feature WHERE id = 'home'),
  uni AS (
    SELECT unnest(ARRAY['SPY','IWM','QQQ'] || COALESCE((SELECT symbols FROM public.strategy_scan_universe WHERE id = 'us_market_cap'), ARRAY[]::text[])) AS symbol
  ),
  recent AS (
    SELECT DISTINCT ON (a.strategy_id, a.symbol, a.bar_time, a.side)
      a.strategy_id, a.symbol, a.side, a.bar_time, a.price, a.reason, a.timeframe_min, a.created_at,
      (a.created_at AT TIME ZONE 'America/New_York')::date AS session_date
    FROM public.strategy_alerts a
    WHERE a.created_at > now() - interval '10 days' AND a.symbol IN (SELECT symbol FROM uni)
    ORDER BY a.strategy_id, a.symbol, a.bar_time, a.side, a.created_at
  ),
  latest AS (SELECT max(session_date) AS d FROM recent),
  feat AS (
    SELECT r.side, r.bar_time, r.price, r.reason, r.timeframe_min, r.created_at, r.session_date
    FROM recent r JOIN cfg ON r.strategy_id = cfg.strategy_id AND r.symbol = cfg.symbol
    ORDER BY r.session_date DESC, r.bar_time ASC LIMIT 1
  ),
  teaser AS (
    SELECT r.symbol, max(r.created_at) AS last_at
    FROM recent r, latest, cfg
    WHERE r.session_date = latest.d AND r.symbol <> cfg.symbol
    GROUP BY r.symbol ORDER BY last_at DESC LIMIT 4
  )
  SELECT jsonb_build_object(
    'session_date', (SELECT d FROM latest),
    'alert_count', (SELECT count(*) FROM recent r, latest WHERE r.session_date = latest.d),
    'strategy_id', (SELECT strategy_id FROM cfg),
    'symbol', (SELECT symbol FROM cfg),
    'featured', (SELECT to_jsonb(feat) FROM feat),
    'teaser_symbols', COALESCE((SELECT jsonb_agg(symbol ORDER BY last_at DESC) FROM teaser), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.public_signal_snapshot() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_signal_snapshot() TO anon, authenticated, service_role;