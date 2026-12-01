import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { DEMO_COOKIE_NAME, isSupabaseConfigured } from '@/lib/demo-auth';
import { verifySessionCookie } from '@/lib/session-crypto';

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (url && key && isSupabaseConfigured()) {
    return createServerClient(url, key, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: Parameters<typeof cookieStore.set>[2] }>) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Server Component context
          }
        },
      },
    });
  }

  // Native Signed Session Fallback when remote Supabase credentials are not configured
  const demoCookie = cookieStore.get(DEMO_COOKIE_NAME);
  const activeUser = verifySessionCookie(demoCookie?.value);

  return {
    auth: {
      async getUser() {
        return {
          data: {
            user: activeUser
              ? {
                  id: activeUser.id,
                  email: activeUser.email,
                  user_metadata: {
                    full_name: activeUser.name,
                    name: activeUser.name,
                    user_name: activeUser.name.toLowerCase().replace(/\s+/g, ''),
                  },
                  app_metadata: { provider: activeUser.provider },
                }
              : null,
          },
          error: null,
        };
      },
    },
    from(_tableName: string) {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => ({
                limit: () => Promise.resolve({ data: [], error: null }),
              }),
              single: () => Promise.resolve({ data: null, error: null }),
            }),
            order: () => ({
              limit: () => Promise.resolve({ data: [], error: null }),
            }),
            single: () => Promise.resolve({ data: null, error: null }),
          }),
          order: () => ({
            limit: () => Promise.resolve({ data: [], error: null }),
          }),
        }),
      };
    },
  } as unknown as ReturnType<typeof createServerClient>;
}
