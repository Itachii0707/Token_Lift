import { getLocalExtraction, type LocalExtractionRecord } from './extractions-store';
import { createSupabaseServerClient } from './supabase/server';
import { canAccessLocalExtraction, getActiveWorkspaceId } from './workspace';

export interface LocalAccess {
  source: 'local';
  local: LocalExtractionRecord;
  activeWorkspaceId: string | null;
}
export interface PresetAccess {
  source: 'preset';
  activeWorkspaceId: string | null;
}
export interface SupabaseAccess {
  source: 'supabase';
  row: Record<string, unknown>;
  activeWorkspaceId: string | null;
}
export interface DeniedAccess {
  source: 'none';
  reason: 'not-found' | 'unauthorized';
  activeWorkspaceId: string | null;
}

export type ExtractionAccess = LocalAccess | PresetAccess | SupabaseAccess | DeniedAccess;

export function isPresetId(id: string): boolean {
  return id.startsWith('ext_demo_') || id.startsWith('preset-');
}

/** Normalizes a stored viewports value (JSON array or unknown) to desktop/mobile kinds. */
export function parseExtractionViewports(value: unknown): Array<'desktop' | 'mobile'> {
  if (!Array.isArray(value)) return ['desktop'];
  const parsed = value.filter(
    (v): v is 'desktop' | 'mobile' => v === 'desktop' || v === 'mobile'
  );
  return parsed.length > 0 ? parsed : ['desktop'];
}

/**
 * Single authorization boundary for all extraction routes:
 * local SQLite/memory -> immutable showcase presets -> Supabase (owner or public-done).
 */
export async function resolveExtractionAccess(
  id: string,
  mode: 'read' | 'write' = 'read'
): Promise<ExtractionAccess> {
  const activeWorkspaceId = await getActiveWorkspaceId();
  const local = getLocalExtraction(id);
  if (local) {
    if (!canAccessLocalExtraction(local, activeWorkspaceId, mode)) {
      return { source: 'none', reason: 'unauthorized', activeWorkspaceId };
    }
    return { source: 'local', local, activeWorkspaceId };
  }

  if (isPresetId(id)) {
    return mode === 'write'
      ? { source: 'none', reason: 'unauthorized', activeWorkspaceId }
      : { source: 'preset', activeWorkspaceId };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { source: 'none', reason: 'not-found', activeWorkspaceId };
  }

  const { data, error } = await supabase
    .from('extractions')
    .select('*')
    .eq('id', id)
    .single();
  if (error || !data) {
    return { source: 'none', reason: 'not-found', activeWorkspaceId };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const isOwner = Boolean(user && data.user_id === user.id);
  const isPublicDone = data.is_public === true && data.status === 'done';
  if (mode === 'write' ? !isOwner : !(isOwner || isPublicDone)) {
    return { source: 'none', reason: 'unauthorized', activeWorkspaceId };
  }
  return { source: 'supabase', row: data as Record<string, unknown>, activeWorkspaceId };
}
