CREATE OR REPLACE FUNCTION public.public_signal_snapshot() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH today AS (SELECT (now() AT TIME ZONE 'America/New_York')::date AS d),
  uni AS (
    SELECT unnest(ARRAY['SPY','IWM','QQQ'] || COALESCE((SELECT symbols FROM public.strategy_scan_universe WHERE id = 'us_market_cap'), ARRAY[]::text[])) AS symbol
  ),
  recent AS (
    SELECT DISTINCT ON (a.strategy_id, a.symbol, a.bar_time, a.side)
      a.strategy_id, a.symbol, a.side, a.bar_time, a.price, a.reason, a.timeframe_min, a.created_at,
      (a.created_at AT TIME ZONE 'America/New_York')::date AS session_date
    FROM public.strategy_alerts a
    WHERE a.created_at > now() - interval '10 days' AND a.created_at <= now() AND a.symbol IN (SELECT symbol FROM uni)
    ORDER BY a.strategy_id, a.symbol, a.bar_time, a.side, a.created_at
  ),
  feat AS (
    SELECT r.* FROM recent r
    WHERE r.symbol IN ('SPY','QQQ','IWM')
    ORDER BY r.session_date DESC, r.created_at ASC, r.bar_time ASC, r.symbol ASC, r.strategy_id ASC, r.side ASC LIMIT 1
  ),
  teaser AS (
    SELECT r.symbol, max(r.created_at) AS last_at
    FROM recent r, today
    WHERE r.session_date = today.d AND r.symbol IS DISTINCT FROM (SELECT symbol FROM feat)
    GROUP BY r.symbol ORDER BY last_at DESC, r.symbol ASC LIMIT 4
  )
  SELECT jsonb_build_object(
    'session_date', (SELECT d FROM today),
    'alert_count', (SELECT count(*) FROM recent r, today WHERE r.session_date = today.d),
    'strategy_id', COALESCE((SELECT strategy_id FROM feat), 'orb'),
    'symbol', COALESCE((SELECT symbol FROM feat), 'SPY'),
    'featured', (SELECT jsonb_build_object('side',side,'bar_time',bar_time,'price',price,'reason',reason,'timeframe_min',timeframe_min,'created_at',created_at,'session_date',session_date) FROM feat),
    'teaser_symbols', COALESCE((SELECT jsonb_agg(symbol ORDER BY last_at DESC, symbol ASC) FROM teaser), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.public_signal_snapshot() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_signal_snapshot() TO anon, authenticated, service_role;
COMMENT ON TABLE public.public_signal_feature IS 'DEPRECATED: fixed weekly picker replaced by automatic first daily SPY/QQQ/IWM signal selection.';