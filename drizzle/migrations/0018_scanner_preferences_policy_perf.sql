ALTER POLICY "Owners read scanner preferences" ON public.scanner_preferences USING ((select auth.uid()) = user_id);
ALTER POLICY "Owners insert scanner preferences" ON public.scanner_preferences WITH CHECK ((select auth.uid()) = user_id);
ALTER POLICY "Owners update scanner preferences" ON public.scanner_preferences USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
ALTER POLICY "Owners delete scanner preferences" ON public.scanner_preferences USING ((select auth.uid()) = user_id);