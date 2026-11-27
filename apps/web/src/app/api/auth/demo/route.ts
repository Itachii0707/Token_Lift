import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { DEFAULT_DEMO_USER, DEMO_COOKIE_NAME, type DemoUser } from '@/lib/demo-auth';

export async function POST(req: Request) {
  let body: Partial<DemoUser> = {};
  try {
    body = (await req.json()) as Partial<DemoUser>;
  } catch {
    // empty body
  }

  const normalizedEmail = body.email?.trim().toLowerCase() || '';
  let resolvedId = body.id?.trim() || '';
  if (!resolvedId) {
    if (!normalizedEmail || normalizedEmail === DEFAULT_DEMO_USER.email) {
      resolvedId = DEFAULT_DEMO_USER.id;
    } else {
      const digest = createHash('sha256').update(normalizedEmail).digest('hex').slice(0, 12);
      resolvedId = `usr_${digest}`;
    }
  }

  const user: DemoUser = {
    id: resolvedId,
    email: normalizedEmail || DEFAULT_DEMO_USER.email,
    name: body.name?.trim() || (normalizedEmail ? normalizedEmail.split('@')[0] : DEFAULT_DEMO_USER.name),
    provider: body.provider || 'github',
  };

  const response = NextResponse.json({ ok: true, user });

  response.cookies.set({
    name: DEMO_COOKIE_NAME,
    value: encodeURIComponent(JSON.stringify(user)),
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });

  return response;
}
