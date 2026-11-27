import { NextResponse } from 'next/server';
import { DEMO_COOKIE_NAME, DEFAULT_DEMO_USER } from '@/lib/demo-auth';
import { signSessionCookie } from '@/lib/session-crypto';
import { createSupabaseServerClient } from '@/lib/supabase/server';

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/dashboard';
  }
  return raw;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const nextPath = sanitizeNextPath(searchParams.get('next'));

  const supabase = await createSupabaseServerClient();
  if (supabase && code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}/welcome?next=${encodeURIComponent(nextPath)}`);
    }
  }

  // Graceful fallback to demo workspace session so user is never locked out
  const response = NextResponse.redirect(`${origin}/welcome?next=${encodeURIComponent(nextPath)}`);
  response.cookies.set({
    name: DEMO_COOKIE_NAME,
    value: signSessionCookie(DEFAULT_DEMO_USER),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 7,
    path: '/',
  });

  return response;
}
