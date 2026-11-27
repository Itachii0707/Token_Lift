import fs from 'node:fs';
import path from 'node:path';
import { listLocalExtractions } from '@/lib/extractions-store';
import { isSqliteActive } from '@/lib/sqlite-store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const started = process.uptime();
  const sqliteReady = isSqliteActive();
  const hasSupabase = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
  const hasRedis = Boolean(process.env.REDIS_URL?.trim());
  const cachedCount = listLocalExtractions().length;

  let playwrightReady = false;
  try {
    const pwCache = path.join(
      process.env.USERPROFILE || process.env.HOME || '',
      'AppData',
      'Local',
      'ms-playwright'
    );
    const linuxPwCache = '/ms-playwright';
    playwrightReady =
      Boolean(process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync(process.env.PLAYWRIGHT_BROWSERS_PATH)) ||
      (pwCache.length > 0 && fs.existsSync(pwCache)) ||
      fs.existsSync(linuxPwCache);
  } catch {
    playwrightReady = false;
  }

  return Response.json(
    {
      status: 'ok',
      service: 'tokenlift-web',
      authMode: hasSupabase ? 'supabase' : 'native-scrypt-hmac',
      storage: hasSupabase ? 'supabase+sqlite' : sqliteReady ? 'sqlite' : 'json-cache',
      queueMode: hasRedis ? 'bullmq-redis' : 'in-process-direct',
      llmMode: process.env.GEMINI_API_KEY
        ? 'gemini'
        : process.env.OPENAI_API_KEY
          ? 'openai'
          : process.env.FREE_LLM_ENABLED === 'false'
            ? 'deterministic'
            : 'free-auto',
      playwrightReady,
      cachedExtractionsCount: cachedCount,
      uptimeSec: Math.round(started),
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
