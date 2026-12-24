import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { WORKSPACE_COOKIE_NAME } from '@/lib/demo-auth';
import { signWorkspaceRestoreToken, verifyWorkspaceRestoreToken } from '@/lib/session-crypto';
import { generateWorkspaceId, getActiveWorkspaceId } from '@/lib/workspace';
import {
  WORKSPACE_COOKIE_TTL_SECONDS,
  signWorkspaceCookieValue,
  verifyWorkspaceCookieValue,
} from '@/lib/workspace-cookie';

export async function POST(req: Request) {
  let wsId = await getActiveWorkspaceId();
  let minted = false;
  if (!wsId) {
    wsId = generateWorkspaceId();
    minted = true;
  }
  const token = signWorkspaceRestoreToken(wsId);
  const { origin } = new URL(req.url);
  const restoreUrl = `${origin}/api/workspace/restore?token=${encodeURIComponent(token)}`;
  const res = NextResponse.json({ restoreUrl, workspaceId: wsId });
  if (minted) {
    const authSecret = process.env.AUTH_SECRET?.trim() || null;
    const cookieVal = authSecret ? await signWorkspaceCookieValue(wsId, authSecret) : wsId;
    const isHttps = req.headers.get('x-forwarded-proto') === 'https' || req.url.startsWith('https://');
    res.cookies.set(WORKSPACE_COOKIE_NAME, cookieVal, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: WORKSPACE_COOKIE_TTL_SECONDS,
      secure: isHttps,
    });
  }
  return res;
}

export async function GET(req: Request) {
  const { searchParams, origin } = new URL(req.url);
  const wsId = verifyWorkspaceRestoreToken(searchParams.get('token'));
  if (!wsId) {
    return NextResponse.redirect(`${origin}/dashboard?error=invalid_restore_token`);
  }
  // Anti-fixation: a restore link must never overwrite an existing valid workspace.
  const authSecret = process.env.AUTH_SECRET?.trim() || null;
  const existingRaw = (await cookies()).get(WORKSPACE_COOKIE_NAME)?.value;
  const existing = await verifyWorkspaceCookieValue(existingRaw, authSecret);
  if (existing && existing !== wsId) {
    return NextResponse.redirect(`${origin}/dashboard?error=workspace_already_set`);
  }
  const cookieVal = authSecret ? await signWorkspaceCookieValue(wsId, authSecret) : wsId;
  const isHttps = req.headers.get('x-forwarded-proto') === 'https' || req.url.startsWith('https://');
  const res = NextResponse.redirect(`${origin}/dashboard`);
  res.cookies.set(WORKSPACE_COOKIE_NAME, cookieVal, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: WORKSPACE_COOKIE_TTL_SECONDS,
    secure: isHttps,
  });
  return res;
}
