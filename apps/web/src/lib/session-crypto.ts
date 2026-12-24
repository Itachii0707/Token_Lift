import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DemoUser } from './demo-auth';

declare global {
   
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

export function getSessionSecret(): string {
  // Never derive session HMACs from the Supabase service-role key: that couples the
  // blast radius of cookie forgery to the most privileged credential in the app.
  // Production deployments must set AUTH_SECRET (>= 32 chars); the file-backed
  // runtime secret below is a local-development fallback only.
  return process.env.AUTH_SECRET?.trim() || getOrCreateRuntimeSecret();
}

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const WORKSPACE_RESTORE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const WORKSPACE_COOKIE_TTL_SECONDS_SYNC = 60 * 60 * 24 * 30;

/**
 * Synchronous sibling of workspace-cookie's WebCrypto signer (identical format:
 * `<wsId>.<expSeconds>.<hmac-base64url>`), for Node route handlers.
 */
export function signWorkspaceCookieSync(
  workspaceId: string,
  ttlSeconds: number = WORKSPACE_COOKIE_TTL_SECONDS_SYNC
): string {
  const exp = String(Math.floor(Date.now() / 1000) + ttlSeconds);
  const sig = createHmac('sha256', getSessionSecret())
    .update(`workspace:${workspaceId}.${exp}`)
    .digest('base64url');
  return `${workspaceId}.${exp}.${sig}`;
}

/**
 * Signs a session payload into a compact `<base64url>.<hmac>` token with an embedded
 * expiry (`exp`, seconds). Tokens without `exp` (pre-hardening) are rejected on verify.
 */
export function signSessionCookie(user: DemoUser, ttlMs: number = SESSION_TTL_MS): string {
  const exp = Math.floor((Date.now() + ttlMs) / 1000);
  const payload = Buffer.from(JSON.stringify({ ...user, exp }), 'utf-8').toString('base64url');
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
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as Partial<DemoUser> & {
      exp?: unknown;
    };
    if (!parsed.id || !parsed.email) return null;
    const exp = typeof parsed.exp === 'number' ? parsed.exp : NaN;
    if (!Number.isFinite(exp) || exp * 1000 <= Date.now()) return null;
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
 * Signs a cross-device OSS workspace sync token (`<wsId>.<expSeconds>.<hmac>`).
 * Tokens expire after WORKSPACE_RESTORE_TTL_MS; legacy non-expiring tokens are rejected.
 */
export function signWorkspaceRestoreToken(
  workspaceId: string,
  ttlMs: number = WORKSPACE_RESTORE_TTL_MS
): string {
  const exp = String(Math.floor((Date.now() + ttlMs) / 1000));
  const sig = createHmac('sha256', getSessionSecret())
    .update(`restore:${workspaceId}.${exp}`)
    .digest('base64url');
  return `${workspaceId}.${exp}.${sig}`;
}

/**
 * Verifies a workspace sync token in constant time and returns the workspace ID or null.
 */
export function verifyWorkspaceRestoreToken(token?: string | null): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [wsId, exp, providedSig] = parts;
  if (!/^ws_[a-f0-9]{24,64}$/.test(wsId) || !providedSig) return null;
  const expSeconds = Number(exp);
  if (!Number.isFinite(expSeconds) || expSeconds * 1000 <= Date.now()) return null;
  try {
    const expected = createHmac('sha256', getSessionSecret())
      .update(`restore:${wsId}.${exp}`)
      .digest('base64url');
    const a = Buffer.from(providedSig, 'utf-8');
    const b = Buffer.from(expected, 'utf-8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return wsId;
  } catch {
    return null;
  }
}
