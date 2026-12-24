-- TokenLift security hardening (applied after 0000_init.sql)
--
-- 1. extraction_versions held full tokens/markdown with RLS disabled, so any
--    holder of the public anon key could read private snapshots via PostgREST.
--    Enable RLS and scope access to the parent extraction's owner (or a public
--    done extraction, mirroring the extractions policies).
ALTER TABLE public.extraction_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "extraction_versions_select_owner" ON public.extraction_versions;
CREATE POLICY "extraction_versions_select_owner" ON public.extraction_versions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.extractions e
      WHERE e.id = extraction_versions.extraction_id
        AND (auth.uid() = e.user_id OR (e.is_public = TRUE AND e.status = 'done'))
    )
  );

DROP POLICY IF EXISTS "extraction_versions_insert_owner" ON public.extraction_versions;
CREATE POLICY "extraction_versions_insert_owner" ON public.extraction_versions
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.extractions e
      WHERE e.id = extraction_versions.extraction_id
        AND auth.uid() = e.user_id
    )
  );

DROP POLICY IF EXISTS "extraction_versions_delete_owner" ON public.extraction_versions;
CREATE POLICY "extraction_versions_delete_owner" ON public.extraction_versions
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.extractions e
      WHERE e.id = extraction_versions.extraction_id
        AND auth.uid() = e.user_id
    )
  );

-- 2. start_extraction is SECURITY DEFINER and was callable by PUBLIC with any
--    p_user_id. Require the caller to be the authenticated user (service-role
--    server calls carry auth.uid() = NULL only when invoked via a trusted
--    backend with an explicit opt-in below), and revoke anon/PUBLIC execute.
CREATE OR REPLACE FUNCTION public.start_extraction(
  p_user_id UUID,
  p_url TEXT,
  p_viewports JSONB DEFAULT '["desktop"]'::jsonb
)
RETURNS UUID AS $$
DECLARE
  v_extraction_id UUID;
  v_role TEXT := current_setting('role', true);
BEGIN
  -- Authenticated clients may only create extractions for themselves.
  -- The service role (used server-side after verifying the session) bypasses.
  IF v_role IS DISTINCT FROM 'service_role' AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'start_extraction: caller does not match p_user_id';
  END IF;

  INSERT INTO public.extractions (user_id, url, viewports, status, step)
  VALUES (p_user_id, p_url, p_viewports, 'queued', 'Queued')
  RETURNING id INTO v_extraction_id;

  RETURN v_extraction_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

REVOKE ALL ON FUNCTION public.start_extraction(UUID, TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.start_extraction(UUID, TEXT, JSONB) FROM anon;
GRANT EXECUTE ON FUNCTION public.start_extraction(UUID, TEXT, JSONB) TO authenticated, service_role;
