import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { WORKSPACE_COOKIE_NAME } from '@/lib/demo-auth';
import {
  WORKSPACE_COOKIE_TTL_SECONDS,
  generateWorkspaceId,
  signWorkspaceCookieValue,
  verifyWorkspaceCookieValue,
} from '@/lib/workspace-cookie';

export async function middleware(request: NextRequest) {
  const requestId =
    request.headers.get('x-request-id')?.trim() &&
    /^[a-zA-Z0-9_-]{8,128}$/.test(request.headers.get('x-request-id')!.trim())
      ? request.headers.get('x-request-id')!.trim()
      : crypto.randomUUID();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('x-request-id', requestId);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes('your-project')) {
    const authSecret = process.env.AUTH_SECRET?.trim() || null;
    const existing = request.cookies.get(WORKSPACE_COOKIE_NAME)?.value;
    const verified = await verifyWorkspaceCookieValue(existing, authSecret);
    if (!verified) {
      const wsId = generateWorkspaceId();
      const cookieVal = authSecret ? await signWorkspaceCookieValue(wsId, authSecret) : wsId;
      request.cookies.set(WORKSPACE_COOKIE_NAME, cookieVal);
      response = NextResponse.next({ request: { headers: requestHeaders } });
      response.headers.set('x-request-id', requestId);
      const isHttps =
        request.nextUrl.protocol === 'https:' ||
        request.headers.get('x-forwarded-proto') === 'https';
      response.cookies.set(WORKSPACE_COOKIE_NAME, cookieVal, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: WORKSPACE_COOKIE_TTL_SECONDS,
        secure: isHttps,
      });
    }
    return response;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options?: Parameters<typeof response.cookies.set>[2];
        }>
      ) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request: { headers: requestHeaders } });
        response.headers.set('x-request-id', requestId);
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|figma-plugin|logo.svg|icon.svg).*)'],
};
