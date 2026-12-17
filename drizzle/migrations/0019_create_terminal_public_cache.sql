CREATE TABLE public.terminal_public_cache (
  key text PRIMARY KEY,
  payload jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
GRANT ALL ON public.terminal_public_cache TO service_role;
ALTER TABLE public.terminal_public_cache ENABLE ROW LEVEL SECURITY;