import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { DEFAULT_DEMO_USER, DEMO_COOKIE_NAME, type DemoUser } from '@/lib/demo-auth';
import { hashPassword, signSessionCookie, verifyPassword } from '@/lib/session-crypto';
import { createLocalUser, findLocalUserByEmail } from '@/lib/sqlite-store';

interface AuthRequestBody extends Partial<DemoUser> {
  mode?: 'demo' | 'signin' | 'signup';
  password?: string;
}

export async function POST(req: Request) {
  let body: AuthRequestBody = {};
  try {
    body = (await req.json()) as AuthRequestBody;
  } catch {
    // empty body
  }

  const mode = body.mode || 'demo';
  const normalizedEmail = body.email?.trim().toLowerCase() || '';
  const password = body.password || '';

  let user: DemoUser;

  if (mode === 'signup') {
    if (!normalizedEmail || password.length < 6) {
      return NextResponse.json(
        { error: 'Please enter a valid email and a password of at least 6 characters.' },
        { status: 400 }
      );
    }
    const existing = findLocalUserByEmail(normalizedEmail);
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists. Please sign in.' },
        { status: 409 }
      );
    }
    const digest = createHash('sha256').update(normalizedEmail).digest('hex').slice(0, 12);
    const id = `usr_${digest}`;
    const name = body.name?.trim() || normalizedEmail.split('@')[0] || 'User';
    createLocalUser({
      email: normalizedEmail,
      id,
      name,
      passwordHash: hashPassword(password),
    });
    user = { id, email: normalizedEmail, name, provider: 'email' };
  } else if (mode === 'signin') {
    if (!normalizedEmail || !password) {
      return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
    }
    const existing = findLocalUserByEmail(normalizedEmail);
    if (!existing) {
      return NextResponse.json(
        { error: 'No account found for this email. Switch to "Need an account? Sign up".' },
        { status: 401 }
      );
    }
    if (!verifyPassword(password, existing.password_hash)) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }
    user = {
      id: existing.id,
      email: existing.email,
      name: existing.name,
      provider: 'email',
    };
  } else {
    let resolvedId = body.id?.trim() || '';
    if (!resolvedId) {
      if (!normalizedEmail || normalizedEmail === DEFAULT_DEMO_USER.email) {
        resolvedId = DEFAULT_DEMO_USER.id;
      } else if (normalizedEmail.endsWith('@tokenlift.local')) {
        // Isolate every beta OAuth preview visitor into their own workspace ID
        resolvedId = `usr_${randomBytes(6).toString('hex')}`;
      } else {
        const digest = createHash('sha256').update(normalizedEmail).digest('hex').slice(0, 12);
        resolvedId = `usr_${digest}`;
      }
    }

    user = {
      id: resolvedId,
      email: normalizedEmail || DEFAULT_DEMO_USER.email,
      name: body.name?.trim() || (normalizedEmail ? normalizedEmail.split('@')[0] : DEFAULT_DEMO_USER.name),
      provider: body.provider || 'github',
    };
  }

  const response = NextResponse.json({ ok: true, user });

  response.cookies.set({
    name: DEMO_COOKIE_NAME,
    value: signSessionCookie(user),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });

  return response;
}
