import { describe, expect, it } from 'vitest';
import { canAccessLocalExtraction } from '@/lib/workspace';

describe('workspace ownership (fail-closed)', () => {
  it('never allows writes to ownerless records', () => {
    expect(canAccessLocalExtraction({ user_id: undefined, is_public: true }, 'ws_abc', 'write')).toBe(false);
    expect(canAccessLocalExtraction({ user_id: undefined, is_public: false }, 'ws_abc', 'write')).toBe(false);
    expect(canAccessLocalExtraction({ user_id: undefined, is_public: true }, 'ws_abc', 'read')).toBe(true);
    expect(canAccessLocalExtraction({ user_id: undefined, is_public: false }, 'ws_abc', 'read')).toBe(false);
  });

  it('requires an active workspace id for owner matches', () => {
    const record = { user_id: 'ws_owner', is_public: false };
    expect(canAccessLocalExtraction(record, null, 'read')).toBe(false);
    expect(canAccessLocalExtraction(record, 'ws_other', 'write')).toBe(false);
    expect(canAccessLocalExtraction(record, 'ws_owner', 'write')).toBe(true);
  });

  it('allows public reads but never public writes', () => {
    const record = { user_id: 'ws_owner', is_public: true };
    expect(canAccessLocalExtraction(record, 'ws_other', 'read')).toBe(true);
    expect(canAccessLocalExtraction(record, 'ws_other', 'write')).toBe(false);
  });

  it('denies null records', () => {
    expect(canAccessLocalExtraction(null, 'ws_owner', 'read')).toBe(false);
  });
});
