import { validateWebEnv } from '@/lib/env';
import { logger } from '@/lib/logger';

/**
 * Next.js instrumentation: runs once at server boot (Node runtime).
 * Production fails fast on invalid/missing required environment (see lib/env.ts);
 * local development only warns so zero-config `npm run dev` keeps working.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const result = validateWebEnv(process.env);
  if (result.ok) return;
  for (const error of result.errors) {
    logger.error('Invalid environment configuration', { error });
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      `TokenLift refusing to boot with invalid environment: ${result.errors.join('; ')}`
    );
  }
  logger.warn('Continuing with development defaults despite env issues listed above.');
}
