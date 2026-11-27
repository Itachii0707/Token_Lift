import { createBrowserClient } from '@supabase/ssr';
import { isSupabaseConfigured } from '@/lib/demo-auth';

export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !isSupabaseConfigured()) {
    return null;
  }
  return createBrowserClient(url, key);
}
