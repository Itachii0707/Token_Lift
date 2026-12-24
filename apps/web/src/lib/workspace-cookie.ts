const WORKSPACE_ID_RE = /^ws_[a-f0-9]{24,64}$/;
export const WORKSPACE_COOKIE_TTL_SECONDS = 60 * 60 * 24 * 30;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function computeHmac(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return toBase64Url(new Uint8Array(sig));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isRawWorkspaceId(value?: string | null): value is string {
  return Boolean(value && WORKSPACE_ID_RE.test(value));
}

export function generateWorkspaceId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `ws_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Signs a workspace ID into `<wsId>.<expSeconds>.<hmac>` using WebCrypto so it
 * works identically in Edge middleware and Node route handlers.
 */
export async function signWorkspaceCookieValue(
  workspaceId: string,
  secret: string,
  ttlSeconds: number = WORKSPACE_COOKIE_TTL_SECONDS
): Promise<string> {
  const exp = String(Math.floor(Date.now() / 1000) + ttlSeconds);
  const sig = await computeHmac(secret, `workspace:${workspaceId}.${exp}`);
  return `${workspaceId}.${exp}.${sig}`;
}

/**
 * Verifies a signed workspace cookie value (`<wsId>.<expSeconds>.<hmac>`).
 * Rejects tampered, expired, or unsigned values when a secret is provided.
 */
export async function verifyWorkspaceCookieValue(
  raw: string | undefined | null,
  secret?: string | null
): Promise<string | null> {
  if (!raw) return null;
  const trimmedSecret = secret?.trim();

  if (trimmedSecret) {
    const parts = raw.split('.');
    if (parts.length !== 3) return null;
    const [wsId, exp, providedSig] = parts;
    if (!isRawWorkspaceId(wsId) || !exp || !providedSig) return null;
    const expSeconds = Number(exp);
    if (!Number.isFinite(expSeconds) || expSeconds * 1000 <= Date.now()) return null;
    const expectedSig = await computeHmac(trimmedSecret, `workspace:${wsId}.${exp}`);
    if (!constantTimeEqual(providedSig, expectedSig)) return null;
    return wsId;
  }

  // No secret configured → nothing is trusted. Callers resolve a secret via
  // getSessionSecret() (AUTH_SECRET or the local file-backed runtime secret),
  // so unsigned workspace cookies are never accepted.
  if (!trimmedSecret) return null;
  return null;
}
