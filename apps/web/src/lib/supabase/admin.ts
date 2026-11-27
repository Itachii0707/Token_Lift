import { createClient } from '@supabase/supabase-js';

export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;

  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function signScreenshotUrl(storagePath: string | null): Promise<string | null> {
  if (!storagePath) return null;
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) {
    return storagePath;
  }
  const admin = createSupabaseAdminClient();
  if (!admin) return null;

  const { data } = await admin.storage
    .from('screenshots')
    .createSignedUrl(storagePath, 60 * 60 * 24);
  return data?.signedUrl ?? null;
}
