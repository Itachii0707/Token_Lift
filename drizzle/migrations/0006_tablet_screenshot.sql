-- Hosted tablet screenshot path (Phase 9).
-- The worker uploads tablet.png to the screenshots bucket (best-effort) and
-- stores its object path here; the detail page signs it like screenshot_url.
-- Local SQLite mode already persists tablet screenshots as files and does not
-- need this column.
ALTER TABLE public.extractions
  ADD COLUMN IF NOT EXISTS tablet_screenshot_url TEXT;
