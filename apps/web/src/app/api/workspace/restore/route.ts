import { NextResponse } from 'next/server';
import { WORKSPACE_COOKIE_NAME } from '@/lib/demo-auth';
import { signWorkspaceRestoreToken, verifyWorkspaceRestoreToken } from '@/lib/session-crypto';
import { generateWorkspaceId, getActiveWorkspaceId } from '@/lib/workspace';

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
    const isHttps = req.headers.get('x-forwarded-proto') === 'https' || req.url.startsWith('https://');
    res.cookies.set(WORKSPACE_COOKIE_NAME, wsId, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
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
  const isHttps = req.headers.get('x-forwarded-proto') === 'https' || req.url.startsWith('https://');
  const res = NextResponse.redirect(`${origin}/dashboard`);
  res.cookies.set(WORKSPACE_COOKIE_NAME, wsId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    secure: isHttps,
  });
  return res;
}
