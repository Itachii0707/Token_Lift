import { cookies } from 'next/headers';
import { isSupabaseConfigured, WORKSPACE_COOKIE_NAME } from './demo-auth';
import type { LocalExtractionRecord } from './extractions-store';
import { createSupabaseServerClient } from './supabase/server';

const WORKSPACE_ID_RE = /^ws_[a-f0-9]{24,64}$/;

export function isValidWorkspaceId(value?: string | null): value is string {
  return Boolean(value && WORKSPACE_ID_RE.test(value));
}

export function generateWorkspaceId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `ws_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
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
 * - In Open-Source mode: returns the visitor's browser-scoped `ws_...` cookie ID (never a shared global bucket).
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
    if (isValidWorkspaceId(raw)) {
      return raw;
    }
  } catch {
    // Outside request context
  }
  return null;
}
