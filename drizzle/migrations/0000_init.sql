-- Tokenlift initial schema: profiles, extractions, RLS, RPC, and storage bucket

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Extractions
CREATE TABLE IF NOT EXISTS public.extractions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  viewports JSONB NOT NULL DEFAULT '["desktop"]'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  step TEXT NOT NULL DEFAULT 'Queued',
  error TEXT,
  title TEXT,
  screenshot_url TEXT,
  tokens JSONB,
  markdown TEXT,
  figma JSONB,
  icons JSONB,
  pages_scanned JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_extractions_user_created
  ON public.extractions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_extractions_public_done
  ON public.extractions (id)
  WHERE is_public = TRUE AND status = 'done';

CREATE INDEX IF NOT EXISTS idx_extractions_status_updated
  ON public.extractions (status, updated_at DESC);

-- Design system versioning history
CREATE TABLE IF NOT EXISTS public.extraction_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  extraction_id UUID NOT NULL REFERENCES public.extractions (id) ON DELETE CASCADE,
  version_number TEXT NOT NULL,
  tokens JSONB,
  markdown TEXT,
  change_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_extraction_versions_extraction_id
  ON public.extraction_versions (extraction_id, created_at DESC);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_extractions_updated_at ON public.extractions;
CREATE TRIGGER trg_extractions_updated_at
  BEFORE UPDATE ON public.extractions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Auto-create profile on user signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (
    NEW.id,
    COALESCE(
      NEW.raw_user_meta_data->>'full_name',
      NEW.raw_user_meta_data->>'user_name',
      NEW.raw_user_meta_data->>'name',
      split_part(NEW.email, '@', 1)
    )
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Atomic job creation RPC (no direct client INSERT on extractions)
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

-- Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extractions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extraction_versions ENABLE ROW LEVEL SECURITY;

-- Profiles: users read/update their own profile
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Extractions: owner can read/delete own; anyone can read public done extractions
CREATE POLICY "extractions_select_owner" ON public.extractions
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "extractions_select_public" ON public.extractions
  FOR SELECT USING (is_public = TRUE AND status = 'done');

CREATE POLICY "extractions_delete_owner" ON public.extractions
  FOR DELETE USING (auth.uid() = user_id);

-- Version snapshots: owner (or public-done parent) only. Full RLS set also in 0002_security_hardening.sql.
CREATE POLICY "extraction_versions_select_owner" ON public.extraction_versions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.extractions e
      WHERE e.id = extraction_versions.extraction_id
        AND (auth.uid() = e.user_id OR (e.is_public = TRUE AND e.status = 'done'))
    )
  );

CREATE POLICY "extraction_versions_insert_owner" ON public.extraction_versions
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.extractions e
      WHERE e.id = extraction_versions.extraction_id
        AND auth.uid() = e.user_id
    )
  );

CREATE POLICY "extraction_versions_delete_owner" ON public.extraction_versions
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.extractions e
      WHERE e.id = extraction_versions.extraction_id
        AND auth.uid() = e.user_id
    )
  );

-- Private screenshots bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('screenshots', 'screenshots', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "screenshots_owner_read" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'screenshots'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );
