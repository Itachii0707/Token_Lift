import { cookies } from 'next/headers';
import { isSupabaseConfigured, WORKSPACE_COOKIE_NAME } from './demo-auth';
import type { LocalExtractionRecord } from './extractions-store';
import { createSupabaseServerClient } from './supabase/server';
import {
  generateWorkspaceId,
  isRawWorkspaceId,
  verifyWorkspaceCookieValue,
} from './workspace-cookie';

export { generateWorkspaceId };

export function isValidWorkspaceId(value?: string | null): value is string {
  return isRawWorkspaceId(value);
}

/**
 * Enforces workspace ownership (and public share visibility on reads) for local extraction records.
 */
export function canAccessLocalExtraction(
  record: Pick<LocalExtractionRecord, 'user_id' | 'is_public'> | null | undefined,
  activeWorkspaceId: string | null,
  mode: 'read' | 'write' = 'read'
): boolean {
  if (!record) return false;
  // Fail closed: ownerless records are read-only and visible only when explicitly public.
  if (!record.user_id) return mode === 'read' && Boolean(record.is_public);
  if (activeWorkspaceId && record.user_id === activeWorkspaceId) return true;
  return mode === 'read' && Boolean(record.is_public);
}

/**
 * Resolves the active user/workspace identifier cleanly.
 * - In Supabase mode: returns the authenticated Supabase user ID (or null).
 * - In Open-Source mode: verifies the signed `ws_...` cookie when AUTH_SECRET is set.
 */
export async function getActiveWorkspaceId(): Promise<string | null> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;
    return user?.id ?? null;
  }

  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(WORKSPACE_COOKIE_NAME)?.value;
    const authSecret = process.env.AUTH_SECRET?.trim() || null;
    return await verifyWorkspaceCookieValue(raw, authSecret);
  } catch {
    // Outside request context
  }
  return null;
}
