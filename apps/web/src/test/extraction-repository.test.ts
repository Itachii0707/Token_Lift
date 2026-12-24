import { beforeEach, describe, expect, it, vi } from 'vitest';

const localRecords = new Map<string, Record<string, unknown>>();
let activeWorkspaceId: string | null = 'ws_owner';
let supabaseRow: Record<string, unknown> | null = null;
let supabaseUser: { id: string } | null = null;

vi.mock('@/lib/workspace', () => ({
  getActiveWorkspaceId: async () => activeWorkspaceId,
  canAccessLocalExtraction: (
    record: { user_id?: string; is_public?: boolean } | null | undefined,
    workspace: string | null,
    mode: 'read' | 'write'
  ) => {
    if (!record) return false;
    if (!record.user_id) return mode === 'read' && Boolean(record.is_public);
    if (workspace && record.user_id === workspace) return true;
    return mode === 'read' && Boolean(record.is_public);
  },
}));

vi.mock('@/lib/extractions-store', () => ({
  getLocalExtraction: (id: string) => localRecords.get(id) ?? null,
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: async () =>
    supabaseRow === null
      ? null
      : {
          from: () => ({
            select: () => ({
              eq: () => ({
                single: async () => ({ data: supabaseRow, error: null }),
              }),
            }),
          }),
          auth: {
            getUser: async () => ({ data: { user: supabaseUser } }),
          },
        },
}));

import { resolveExtractionAccess } from '@/lib/extraction-repository';

beforeEach(() => {
  localRecords.clear();
  activeWorkspaceId = 'ws_owner';
  supabaseRow = null;
  supabaseUser = null;
});

describe('extraction repository authorization boundary', () => {
  it('denies cross-workspace writes to local records but allows public reads', async () => {
    localRecords.set('local-1', { id: 'local-1', user_id: 'ws_owner', is_public: true });
    activeWorkspaceId = 'ws_other';
    expect((await resolveExtractionAccess('local-1', 'write')).source).toBe('none');
    expect((await resolveExtractionAccess('local-1', 'read')).source).toBe('local');
    localRecords.set('local-2', { id: 'local-2', user_id: 'ws_owner', is_public: false });
    expect((await resolveExtractionAccess('local-2', 'read')).source).toBe('none');
  });

  it('treats ownerless local records as fail-closed', async () => {
    localRecords.set('orphan', { id: 'orphan', is_public: true });
    expect((await resolveExtractionAccess('orphan', 'write')).source).toBe('none');
    expect((await resolveExtractionAccess('orphan', 'read')).source).toBe('local');
    localRecords.set('orphan-private', { id: 'orphan-private', is_public: false });
    expect((await resolveExtractionAccess('orphan-private', 'read')).source).toBe('none');
  });

  it('keeps showcase presets immutable', async () => {
    expect((await resolveExtractionAccess('ext_demo_linear', 'read')).source).toBe('preset');
    expect((await resolveExtractionAccess('ext_demo_linear', 'write')).source).toBe('none');
  });

  it('closes BOLA on Supabase rows regardless of RLS', async () => {
    supabaseRow = { id: 'uuid-1', user_id: 'other-user', is_public: false, status: 'done' };
    supabaseUser = { id: 'me' };
    expect((await resolveExtractionAccess('uuid-1', 'read')).source).toBe('none');
    expect((await resolveExtractionAccess('uuid-1', 'write')).source).toBe('none');

    supabaseRow = { id: 'uuid-1', user_id: 'other-user', is_public: true, status: 'done' };
    expect((await resolveExtractionAccess('uuid-1', 'read')).source).toBe('supabase');
    expect((await resolveExtractionAccess('uuid-1', 'write')).source).toBe('none');

    supabaseRow = { id: 'uuid-1', user_id: 'me', is_public: false, status: 'running' };
    expect((await resolveExtractionAccess('uuid-1', 'write')).source).toBe('supabase');
  });
});
