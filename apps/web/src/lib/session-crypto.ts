import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DemoUser } from './demo-auth';

declare global {
  // eslint-disable-next-line no-var
  var __tokenlift_runtime_secret: string | undefined;
}

function getOrCreateRuntimeSecret(): string {
  if (globalThis.__tokenlift_runtime_secret) {
    return globalThis.__tokenlift_runtime_secret;
  }

  const secretDir = process.env.VERCEL
    ? path.join(os.tmpdir(), 'tokenlift-data')
    : path.resolve(process.cwd(), '.data');
  const secretPath = path.join(secretDir, '.session-secret');

  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf-8').trim();
      if (existing.length >= 32) {
        globalThis.__tokenlift_runtime_secret = existing;
        return existing;
      }
    }
    if (!fs.existsSync(secretDir)) {
      fs.mkdirSync(secretDir, { recursive: true });
    }
    const generated = randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { encoding: 'utf-8', mode: 0o600 });
    globalThis.__tokenlift_runtime_secret = generated;
    return generated;
  } catch {
    const ephemeral = randomBytes(32).toString('hex');
    globalThis.__tokenlift_runtime_secret = ephemeral;
    return ephemeral;
  }
}

function getSessionSecret(): string {
  return (
    process.env.AUTH_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    getOrCreateRuntimeSecret()
  );
}

/**
 * Signs a session payload into a compact `<base64url>.<hmac>` token.
 */
export function signSessionCookie(user: DemoUser): string {
  const payload = Buffer.from(JSON.stringify(user), 'utf-8').toString('base64url');
  const sig = createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

/**
 * Verifies an HMAC-signed session cookie and returns the embedded DemoUser, or null if invalid.
 */
export function verifySessionCookie(raw?: string | null): DemoUser | null {
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [payload, providedSig] = parts;
  if (!payload || !providedSig) return null;

  try {
    const expectedSig = createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
    const a = Buffer.from(providedSig, 'utf-8');
    const b = Buffer.from(expectedSig, 'utf-8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as Partial<DemoUser>;
    if (!parsed.id || !parsed.email) return null;
    return {
      id: parsed.id,
      email: parsed.email,
      name: parsed.name || parsed.email.split('@')[0] || 'User',
      provider: parsed.provider || 'email',
    };
  } catch {
    return null;
  }
}

/**
 * Hashes a user password using salted Node scrypt.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verifies a plaintext password against a stored `salt:hash` string in constant time.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Signs a cross-device OSS workspace sync token (`<wsId>.<hmac>`).
 */
export function signWorkspaceRestoreToken(workspaceId: string): string {
  const sig = createHmac('sha256', getSessionSecret())
    .update(`restore:${workspaceId}`)
    .digest('base64url');
  return `${workspaceId}.${sig}`;
}

/**
 * Verifies a workspace sync token in constant time and returns the workspace ID or null.
 */
export function verifyWorkspaceRestoreToken(token?: string | null): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [wsId, providedSig] = parts;
  if (!/^ws_[a-f0-9]{24,64}$/.test(wsId) || !providedSig) return null;
  try {
    const expected = createHmac('sha256', getSessionSecret())
      .update(`restore:${wsId}`)
      .digest('base64url');
    const a = Buffer.from(providedSig, 'utf-8');
    const b = Buffer.from(expected, 'utf-8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return wsId;
  } catch {
    return null;
  }
}
