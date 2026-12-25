ALTER TABLE public.bot_signals ADD COLUMN bar_time timestamptz;
CREATE UNIQUE INDEX bot_signals_unique_bar_idx ON public.bot_signals (user_id, mode, strategy, symbol, direction, bar_time);
ALTER TABLE public.bot_orders ADD COLUMN exit_broker_order_id text, ADD COLUMN exit_price numeric, ADD COLUMN peak_pnl_pct numeric;
CREATE UNIQUE INDEX bot_orders_one_per_signal_idx ON public.bot_orders (signal_id) WHERE signal_id IS NOT NULL;
CREATE INDEX bot_orders_working_idx ON public.bot_orders (user_id, status);
ALTER TABLE public.bot_shadow_ab_ledger ADD COLUMN qty integer, ADD COLUMN peak_pnl_pct numeric;
CREATE INDEX bot_shadow_ab_ledger_open_idx ON public.bot_shadow_ab_ledger (user_id, track) WHERE closed_at IS NULL;