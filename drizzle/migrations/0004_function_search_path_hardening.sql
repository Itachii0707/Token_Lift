-- Hardens SECURITY DEFINER and trigger functions flagged by Supabase security advisor:
-- 1. Pin explicit search_path on all public functions.
-- 2. Revoke public/anon/authenticated RPC execute on trigger function handle_new_user().

ALTER FUNCTION public.touch_updated_at() SET search_path = public, pg_temp;
ALTER FUNCTION public.handle_new_user() SET search_path = public, pg_temp;
ALTER FUNCTION public.start_extraction(UUID, TEXT, JSONB) SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM authenticated;
