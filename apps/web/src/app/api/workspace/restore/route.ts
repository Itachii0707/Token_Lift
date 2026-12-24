import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { WORKSPACE_COOKIE_NAME } from '@/lib/demo-auth';
import { signWorkspaceRestoreToken, verifyWorkspaceRestoreToken } from '@/lib/session-crypto';
import { generateWorkspaceId, getActiveWorkspaceId, isValidWorkspaceId } from '@/lib/workspace';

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
      maxAge: 60 * 60 * 24 * 30,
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
  // Anti-fixation: a restore link must never overwrite an existing workspace.
  // (Middleware mints a workspace on first visit, so a victim with any history
  // keeps their own workspace even if tricked into opening an attacker's link.)
  const existing = (await cookies()).get(WORKSPACE_COOKIE_NAME)?.value;
  if (isValidWorkspaceId(existing) && existing !== wsId) {
    return NextResponse.redirect(`${origin}/dashboard?error=workspace_already_set`);
  }
  const isHttps = req.headers.get('x-forwarded-proto') === 'https' || req.url.startsWith('https://');
  const res = NextResponse.redirect(`${origin}/dashboard`);
  res.cookies.set(WORKSPACE_COOKIE_NAME, wsId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
    secure: isHttps,
  });
  return res;
}
