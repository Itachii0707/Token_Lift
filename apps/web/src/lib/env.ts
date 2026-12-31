import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  AUTH_SECRET: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  RATE_LIMIT_REDIS_URL: z.string().optional(),
  STRICT_RATE_LIMIT: z.enum(['true', 'false', '1', '0']).optional(),
  TOKENLIFT_DATA_DIR: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
  BACKUP_S3_BUCKET: z.string().optional(),
  BACKUP_S3_REGION: z.string().optional(),
  BACKUP_S3_ACCESS_KEY_ID: z.string().optional(),
  BACKUP_S3_SECRET_ACCESS_KEY: z.string().optional(),
  BACKUP_S3_ENDPOINT: z.string().optional(),
  BACKUP_S3_URL_STYLE: z.enum(['virtual-host', 'path']).optional(),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).optional(),
});

export type ValidatedWebEnv = z.infer<typeof envSchema>;

export interface EnvValidationResult {
  ok: boolean;
  errors: string[];
  env?: ValidatedWebEnv;
}

/**
 * Validates web environment variables with strict production requirements.
 * - Production fails fast without AUTH_SECRET (>= 32 chars) and durable storage
 *   (Supabase or DATABASE_URL).
 * - Local dev/test boots with sensible defaults.
 */
export function validateWebEnv(rawEnv: NodeJS.ProcessEnv = process.env): EnvValidationResult {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    };
  }

  const env = parsed.data;
  const errors: string[] = [];
  const isProd = env.NODE_ENV === 'production';

  if (env.REDIS_URL && !/^rediss?:\/\//i.test(env.REDIS_URL)) {
    errors.push('REDIS_URL must start with redis:// or rediss://');
  }
  if (env.RATE_LIMIT_REDIS_URL && !/^rediss?:\/\//i.test(env.RATE_LIMIT_REDIS_URL)) {
    errors.push('RATE_LIMIT_REDIS_URL must start with redis:// or rediss://');
  }

  if (isProd) {
    if (!env.AUTH_SECRET || env.AUTH_SECRET.trim().length < 32) {
      errors.push('AUTH_SECRET must be at least 32 characters in production');
    }
    const hasSupabase = Boolean(
      env.NEXT_PUBLIC_SUPABASE_URL &&
        env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
        !env.NEXT_PUBLIC_SUPABASE_URL.includes('your-project')
    );
    const hasPostgres = Boolean(env.DATABASE_URL?.trim());
    const hasPersistentDir = Boolean(env.TOKENLIFT_DATA_DIR?.trim());
    if (!hasSupabase && !hasPostgres && !hasPersistentDir) {
      errors.push(
        'Production requires durable storage: configure Supabase (NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY), DATABASE_URL, or TOKENLIFT_DATA_DIR'
      );
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, errors: [], env };
}

export function assertWebEnv(rawEnv: NodeJS.ProcessEnv = process.env): ValidatedWebEnv {
  const result = validateWebEnv(rawEnv);
  if (!result.ok || !result.env) {
    throw new Error(`Invalid environment configuration:\n- ${result.errors.join('\n- ')}`);
  }
  return result.env;
}
