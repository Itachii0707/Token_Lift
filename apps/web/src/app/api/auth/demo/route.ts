import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { DEFAULT_DEMO_USER, DEMO_COOKIE_NAME, type DemoUser } from '@/lib/demo-auth';
import { checkRouteRateLimit } from '@/lib/queue';
import { hashPassword, signSessionCookie, verifyPassword } from '@/lib/session-crypto';
import { createLocalUser, findLocalUserByEmail } from '@/lib/sqlite-store';

interface AuthRequestBody extends Partial<DemoUser> {
  mode?: 'demo' | 'signin' | 'signup';
  password?: string;
}

// Precomputed at module load (one scrypt pass) for timing-equalized unknown-user signins.
const DUMMY_PASSWORD_HASH = hashPassword('tokenlift-timing-equalizer');

export async function POST(req: Request) {
  // Bounded attempts per IP: every signin/signup attempt costs a scrypt pass, so an
  // unthrottled endpoint is a trivial CPU-exhaustion / credential-stuffing vector.
  const authIp =
    req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'anonymous';
  const authRate = await checkRouteRateLimit('auth-demo', `ip:${authIp}`, 10, 3600);
  if (!authRate.allowed) {
    return NextResponse.json(
      { error: 'Too many authentication attempts. Please wait a while and try again.' },
      { status: 429 }
    );
  }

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
    if (!normalizedEmail || password.length < 8) {
      return NextResponse.json(
        { error: 'Please enter a valid email and a password of at least 8 characters.' },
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
    const id = `usr_${randomBytes(8).toString('hex')}`;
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
      // Dummy scrypt pass keeps timing indistinguishable and the error generic,
      // so responses cannot be used to enumerate registered emails.
      verifyPassword(password, DUMMY_PASSWORD_HASH);
      return NextResponse.json(
        { error: 'Invalid email or password.' },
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
    // Demo mode cannot claim arbitrary client IDs or collide with password-protected signup (`usr_<sha256>`) IDs
    const isDefaultStudio = !normalizedEmail || normalizedEmail === DEFAULT_DEMO_USER.email;
    const resolvedId = isDefaultStudio
      ? DEFAULT_DEMO_USER.id
      : `demo_${randomBytes(8).toString('hex')}`;

    user = {
      id: resolvedId,
      email: normalizedEmail || DEFAULT_DEMO_USER.email,
      name: body.name?.trim() || (normalizedEmail ? normalizedEmail.split('@')[0] : DEFAULT_DEMO_USER.name),
      provider: body.provider || 'github',
    };
  }

  const response = NextResponse.json({ ok: true, user });
  const isHttps =
    req.headers.get('x-forwarded-proto') === 'https' || req.url.startsWith('https://');

  response.cookies.set({
    name: DEMO_COOKIE_NAME,
    value: signSessionCookie(user),
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });

  return response;
}
