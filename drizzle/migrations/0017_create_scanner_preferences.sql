CREATE TABLE public.scanner_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  ema_cross jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scanner_preferences TO authenticated;
GRANT ALL ON public.scanner_preferences TO service_role;
ALTER TABLE public.scanner_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read scanner preferences" ON public.scanner_preferences FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Owners insert scanner preferences" ON public.scanner_preferences FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Owners update scanner preferences" ON public.scanner_preferences FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Owners delete scanner preferences" ON public.scanner_preferences FOR DELETE TO authenticated USING (auth.uid() = user_id);