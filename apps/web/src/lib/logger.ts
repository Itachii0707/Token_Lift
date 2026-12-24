export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogFields {
  requestId?: string;
  jobId?: string;
  extractionId?: string;
  [key: string]: unknown;
}

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function getMinLevel(): number {
  const raw = (process.env.LOG_LEVEL || 'info').toLowerCase() as LogLevel;
  return LEVEL_RANK[raw] ?? LEVEL_RANK.info;
}

function writeLog(level: LogLevel, msg: string, fields: LogFields = {}): void {
  if (LEVEL_RANK[level] < getMinLevel()) return;
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    service: 'tokenlift-web',
    msg,
    ...fields,
  });
  if (level === 'error' || level === 'warn') {
    process.stderr?.write?.(`${line}\n`);
  } else {
    process.stdout?.write?.(`${line}\n`);
  }
}

export const logger = {
  debug: (msg: string, fields?: LogFields) => writeLog('debug', msg, fields),
  info: (msg: string, fields?: LogFields) => writeLog('info', msg, fields),
  warn: (msg: string, fields?: LogFields) => writeLog('warn', msg, fields),
  error: (msg: string, fields?: LogFields) => writeLog('error', msg, fields),
};

export function getRequestId(headers?: Headers | null): string {
  const incoming = headers?.get('x-request-id')?.trim();
  if (incoming && /^[a-zA-Z0-9_-]{8,128}$/.test(incoming)) {
    return incoming;
  }
  return crypto.randomUUID();
}

/**
 * Optional Sentry-compatible error reporting hook (same envelope protocol as the
 * worker logger). No-op when SENTRY_DSN is unset so local dev stays zero-config.
 */
export async function reportError(err: unknown, context: LogFields = {}): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  logger.error(message, {
    ...context,
    errorName: err instanceof Error ? err.name : 'Error',
  });
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) return;
  try {
    const parsed = new URL(dsn);
    const projectId = parsed.pathname.replace(/^\/+/, '');
    if (!projectId || !parsed.username) return;
    const envelopeUrl = `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`;
    const eventId = crypto.randomUUID().replace(/-/g, '');
    const header = JSON.stringify({ event_id: eventId, dsn });
    const itemHeader = JSON.stringify({ type: 'event', content_type: 'application/json' });
    const payload = JSON.stringify({
      event_id: eventId,
      timestamp: Date.now() / 1000,
      platform: 'node',
      level: 'error',
      logger: 'tokenlift-web',
      message,
      extra: context,
    });
    await fetch(envelopeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-sentry-envelope' },
      body: `${header}\n${itemHeader}\n${payload}\n`,
      signal: AbortSignal.timeout(3_000),
    }).catch(() => {});
  } catch {
    // Never let error reporting break the request path
  }
}
