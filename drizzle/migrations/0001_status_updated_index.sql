-- Speeds up worker orphan-recovery scans on long-running extraction rows.
CREATE INDEX IF NOT EXISTS idx_extractions_status_updated
  ON public.extractions (status, updated_at DESC);
