export const DEMO_COOKIE_NAME = 'tokenlift_demo_session';
export const WORKSPACE_COOKIE_NAME = 'tokenlift_workspace_id';

export interface DemoUser {
  id: string;
  email: string;
  name: string;
  provider: string;
}

export const DEFAULT_DEMO_USER: DemoUser = {
  id: 'usr_demo_studio',
  email: 'designer@tokenlift.dev',
  name: 'Studio Designer',
  provider: 'github',
};

export function parseDemoCookie(cookieValue?: string | null): DemoUser | null {
  if (!cookieValue) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(cookieValue)) as Partial<DemoUser>;
    return {
      id: parsed.id || DEFAULT_DEMO_USER.id,
      email: parsed.email || DEFAULT_DEMO_USER.email,
      name: parsed.name || DEFAULT_DEMO_USER.name,
      provider: parsed.provider || DEFAULT_DEMO_USER.provider,
    };
  } catch {
    return null;
  }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('your-project')
  );
}
