-- Grants table-level privileges to Supabase API roles so Row Level Security
-- policies govern access cleanly (needed when tables are created outside Studio).

GRANT SELECT ON public.extractions, public.extraction_versions TO anon;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, DELETE ON public.extractions TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.extraction_versions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.schedules, public.webhooks TO authenticated;
GRANT SELECT, INSERT ON public.webhook_deliveries TO authenticated;

GRANT ALL ON TABLE
  public.profiles,
  public.extractions,
  public.extraction_versions,
  public.schedules,
  public.webhooks,
  public.webhook_deliveries
TO service_role;
