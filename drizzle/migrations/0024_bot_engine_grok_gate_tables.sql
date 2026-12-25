CREATE TABLE public.bot_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'paper' CHECK (mode IN ('paper','live')),
  live_confirm boolean NOT NULL DEFAULT false,
  is_enabled boolean NOT NULL DEFAULT false,
  kill_switch_active boolean NOT NULL DEFAULT false,
  kill_switch_reason text,
  account_type text NOT NULL DEFAULT 'cash' CHECK (account_type IN ('cash','margin')),
  universe text[] NOT NULL DEFAULT ARRAY['SPY','QQQ','NVDA','AAPL','MSFT','META','TSLA','AMZN','AMD','GOOGL'],
  iwm_enabled boolean NOT NULL DEFAULT false,
  enabled_strategies jsonb NOT NULL DEFAULT '{"orb":true,"vwap_reclaim":true,"ema_9_20":true,"ema_pullback":true,"ttm_squeeze":true,"macd_cross":true,"band_bounce":true,"supertrend":true,"scalpers":true,"rsi2":false,"donchian":false}'::jsonb,
  max_allocation_usd numeric NOT NULL DEFAULT 300 CHECK (max_allocation_usd > 0),
  max_position_usd numeric NOT NULL DEFAULT 150 CHECK (max_position_usd > 0),
  max_daily_loss_usd numeric NOT NULL DEFAULT 100 CHECK (max_daily_loss_usd > 0),
  max_concurrent_positions integer NOT NULL DEFAULT 2 CHECK (max_concurrent_positions >= 1),
  max_trades_per_day integer NOT NULL DEFAULT 6 CHECK (max_trades_per_day >= 1),
  max_spread_pct numeric NOT NULL DEFAULT 0.08 CHECK (max_spread_pct > 0 AND max_spread_pct <= 1),
  min_open_interest integer NOT NULL DEFAULT 100 CHECK (min_open_interest >= 0),
  min_volume integer NOT NULL DEFAULT 25 CHECK (min_volume >= 0),
  entry_cutoff_et text NOT NULL DEFAULT '15:00' CHECK (entry_cutoff_et ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  flatten_time_et text NOT NULL DEFAULT '15:45' CHECK (flatten_time_et ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  on_llm_error text NOT NULL DEFAULT 'skip' CHECK (on_llm_error IN ('skip','proceed')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (max_position_usd <= max_allocation_usd)
);
GRANT SELECT, INSERT, UPDATE ON public.bot_settings TO authenticated;
GRANT ALL ON public.bot_settings TO service_role;
ALTER TABLE public.bot_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read own bot settings" ON public.bot_settings FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Members create own bot settings" ON public.bot_settings FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Members update own bot settings" ON public.bot_settings FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

CREATE FUNCTION public.guard_bot_settings() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE sensitive boolean;
BEGIN
  NEW.updated_at := now();
  IF auth.role() IS DISTINCT FROM 'authenticated' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'Owner cannot change'; END IF;
  IF NEW.is_enabled AND (TG_OP = 'INSERT' OR NOT OLD.is_enabled) AND public.plan_tier(NEW.user_id) IS DISTINCT FROM 'bots' THEN
    RAISE EXCEPTION 'The AI Bots plan is required to turn on automated bots.';
  END IF;
  IF TG_OP = 'INSERT' THEN
    sensitive := NEW.mode = 'live' OR NEW.live_confirm OR NEW.is_enabled;
  ELSE
    sensitive := (NEW.mode = 'live' AND OLD.mode <> 'live') OR (NEW.live_confirm AND NOT OLD.live_confirm)
      OR (OLD.kill_switch_active AND NOT NEW.kill_switch_active)
      OR NEW.account_type IS DISTINCT FROM OLD.account_type
      OR NEW.max_allocation_usd IS DISTINCT FROM OLD.max_allocation_usd OR NEW.max_position_usd IS DISTINCT FROM OLD.max_position_usd
      OR NEW.max_daily_loss_usd IS DISTINCT FROM OLD.max_daily_loss_usd OR NEW.max_concurrent_positions IS DISTINCT FROM OLD.max_concurrent_positions
      OR NEW.max_trades_per_day IS DISTINCT FROM OLD.max_trades_per_day OR NEW.max_spread_pct IS DISTINCT FROM OLD.max_spread_pct
      OR NEW.min_open_interest IS DISTINCT FROM OLD.min_open_interest OR NEW.min_volume IS DISTINCT FROM OLD.min_volume
      OR NEW.entry_cutoff_et IS DISTINCT FROM OLD.entry_cutoff_et OR NEW.flatten_time_et IS DISTINCT FROM OLD.flatten_time_et
      OR NEW.on_llm_error IS DISTINCT FROM OLD.on_llm_error;
  END IF;
  IF sensitive AND NOT public.has_recent_password_auth() THEN
    RAISE EXCEPTION 'Confirm your password before changing risk limits, enabling LIVE or turning off the kill switch.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_bot_settings() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_bot_settings BEFORE INSERT OR UPDATE ON public.bot_settings FOR EACH ROW EXECUTE FUNCTION public.guard_bot_settings();

CREATE TABLE public.grok_regime_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_date date NOT NULL,
  mode text NOT NULL DEFAULT 'paper' CHECK (mode IN ('paper','live')),
  model text NOT NULL,
  regime text NOT NULL CHECK (regime IN ('trend','chop','event_heavy')),
  bias text,
  volatility_regime text,
  catalysts jsonb NOT NULL DEFAULT '[]'::jsonb,
  risk_notes text,
  allowed_strategies text[] NOT NULL DEFAULT ARRAY[]::text[],
  size_bias numeric,
  prompt_tokens integer,
  completion_tokens integer,
  est_cost_usd numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (trade_date, mode)
);
GRANT SELECT ON public.grok_regime_daily TO authenticated;
GRANT ALL ON public.grok_regime_daily TO service_role;
ALTER TABLE public.grok_regime_daily ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read the daily regime" ON public.grok_regime_daily FOR SELECT TO authenticated USING (true);

CREATE TABLE public.bot_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  trade_date date NOT NULL,
  mode text NOT NULL DEFAULT 'paper' CHECK (mode IN ('paper','live')),
  strategy text NOT NULL,
  symbol text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('CALL','PUT')),
  timeframe text,
  underlying_price numeric,
  reason text,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  option_symbol text,
  option_bid numeric,
  option_ask numeric,
  option_mid numeric,
  option_spread_pct numeric,
  option_oi integer,
  option_volume integer,
  risk_passed boolean,
  risk_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bot_signals_user_date_idx ON public.bot_signals (user_id, trade_date DESC, created_at DESC);

CREATE TABLE public.grok_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  signal_id uuid NOT NULL REFERENCES public.bot_signals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  trade_date date NOT NULL,
  mode text NOT NULL DEFAULT 'paper' CHECK (mode IN ('paper','live')),
  model text NOT NULL,
  decision text NOT NULL CHECK (decision IN ('APPROVE','SKIP','REDUCE')),
  confidence numeric,
  size_mult numeric,
  rationale text,
  risk_flags text[] NOT NULL DEFAULT ARRAY[]::text[],
  latency_ms integer,
  prompt_tokens integer,
  completion_tokens integer,
  est_cost_usd numeric,
  raw_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX grok_decisions_user_date_idx ON public.grok_decisions (user_id, trade_date DESC, created_at DESC);
CREATE INDEX grok_decisions_signal_idx ON public.grok_decisions (signal_id);

CREATE TABLE public.bot_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  signal_id uuid REFERENCES public.bot_signals(id) ON DELETE SET NULL,
  decision_id uuid REFERENCES public.grok_decisions(id) ON DELETE SET NULL,
  trade_date date NOT NULL,
  mode text NOT NULL DEFAULT 'paper' CHECK (mode IN ('paper','live')),
  broker_order_id text,
  symbol text NOT NULL,
  option_symbol text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('CALL','PUT')),
  side text NOT NULL CHECK (side IN ('buy','sell')),
  qty integer NOT NULL CHECK (qty > 0),
  limit_price numeric,
  fill_price numeric,
  slippage_usd numeric,
  fees_usd numeric NOT NULL DEFAULT 0,
  notional_usd numeric,
  status text NOT NULL DEFAULT 'pending',
  exit_reason text,
  pnl_usd numeric,
  pnl_pct numeric,
  opened_at timestamptz,
  closed_at timestamptz
);
CREATE INDEX bot_orders_user_date_idx ON public.bot_orders (user_id, trade_date DESC, opened_at DESC);
CREATE INDEX bot_orders_signal_idx ON public.bot_orders (signal_id);
CREATE INDEX bot_orders_decision_idx ON public.bot_orders (decision_id);
CREATE UNIQUE INDEX bot_orders_broker_order_idx ON public.bot_orders (mode, broker_order_id) WHERE broker_order_id IS NOT NULL;

CREATE TABLE public.bot_shadow_ab_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  signal_id uuid NOT NULL REFERENCES public.bot_signals(id) ON DELETE CASCADE,
  trade_date date NOT NULL,
  mode text NOT NULL DEFAULT 'paper' CHECK (mode IN ('paper','live')),
  track text NOT NULL CHECK (track IN ('raw','grok_filtered')),
  strategy text NOT NULL,
  symbol text NOT NULL,
  option_symbol text,
  direction text NOT NULL CHECK (direction IN ('CALL','PUT')),
  entry_price numeric,
  exit_price numeric,
  notional_usd numeric,
  pnl_usd numeric,
  pnl_pct numeric,
  exit_reason text,
  opened_at timestamptz,
  closed_at timestamptz,
  UNIQUE (signal_id, track)
);
CREATE INDEX bot_shadow_ab_ledger_user_date_idx ON public.bot_shadow_ab_ledger (user_id, trade_date DESC);

CREATE TABLE public.bot_daily_pnl (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  trade_date date NOT NULL,
  mode text NOT NULL DEFAULT 'paper' CHECK (mode IN ('paper','live')),
  realized_pnl_usd numeric NOT NULL DEFAULT 0,
  unrealized_pnl_usd numeric NOT NULL DEFAULT 0,
  capital_spent_usd numeric NOT NULL DEFAULT 0,
  trades_count integer NOT NULL DEFAULT 0,
  raw_pnl_usd numeric NOT NULL DEFAULT 0,
  grok_pnl_usd numeric NOT NULL DEFAULT 0,
  llm_spend_usd numeric NOT NULL DEFAULT 0,
  postclose_summary_md text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, trade_date, mode)
);

GRANT SELECT ON public.bot_signals, public.grok_decisions, public.bot_orders, public.bot_shadow_ab_ledger, public.bot_daily_pnl TO authenticated;
GRANT ALL ON public.bot_signals, public.grok_decisions, public.bot_orders, public.bot_shadow_ab_ledger, public.bot_daily_pnl TO service_role;
ALTER TABLE public.bot_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grok_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bot_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bot_shadow_ab_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bot_daily_pnl ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read own bot signals" ON public.bot_signals FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Members read own Grok decisions" ON public.grok_decisions FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Members read own bot orders" ON public.bot_orders FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Members read own A/B ledger" ON public.bot_shadow_ab_ledger FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Members read own daily P&L" ON public.bot_daily_pnl FOR SELECT TO authenticated USING (user_id = (select auth.uid()));