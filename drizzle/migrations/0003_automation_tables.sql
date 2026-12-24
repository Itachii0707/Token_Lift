-- TokenLift automation tables for Postgres (canonical hosted schema).
--
-- Mirrors the local SQLite automation store (schedules / webhooks /
-- webhook_deliveries in lib/sqlite-store.ts). The app currently reads/writes
-- automation data through the SQLite store locally; this migration is the
-- Postgres source of truth for the hosted cutover, with owner-scoped RLS
-- matching the extractions policies in 0000_init.sql.

CREATE TABLE IF NOT EXISTS public.schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  extraction_id UUID NOT NULL REFERENCES public.extractions(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  interval_minutes INTEGER NOT NULL CHECK (interval_minutes BETWEEN 1 AND 43200),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  next_run_at TIMESTAMPTZ NOT NULL,
  last_run_at TIMESTAMPTZ,
  max_pages INTEGER CHECK (max_pages BETWEEN 1 AND 10),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_schedules_due
  ON public.schedules (enabled, next_run_at);

CREATE TABLE IF NOT EXISTS public.webhooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  events TEXT[] NOT NULL DEFAULT ARRAY['*'],
  secret TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhooks_user_active
  ON public.webhooks (user_id, active);

CREATE TABLE IF NOT EXISTS public.webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id UUID NOT NULL REFERENCES public.webhooks(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  url TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('delivered', 'failed', 'dead_letter')),
  status_code INTEGER,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 1,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_delivered
  ON public.webhook_deliveries (delivered_at DESC);

-- Row Level Security: owners only (deliveries via parent webhook owner).
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_deliveries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "schedules_owner_all" ON public.schedules
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "webhooks_owner_all" ON public.webhooks
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "webhook_deliveries_owner_select" ON public.webhook_deliveries
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.webhooks w
      WHERE w.id = webhook_deliveries.webhook_id AND auth.uid() = w.user_id
    )
  );

CREATE POLICY "webhook_deliveries_owner_insert" ON public.webhook_deliveries
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.webhooks w
      WHERE w.id = webhook_deliveries.webhook_id AND auth.uid() = w.user_id
    )
  );
