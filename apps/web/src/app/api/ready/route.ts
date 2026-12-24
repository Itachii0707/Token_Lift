import { collectHealthSnapshot } from '@/lib/health';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Readiness probe: returns 200 only when a durable storage backend is ready to serve
 * traffic, 503 otherwise. Optional subsystems (Redis, browser cache) are reported in
 * checks but do not fail readiness because the app has explicit fallback paths.
 */
export async function GET() {
  const snapshot = await collectHealthSnapshot();
  return NextResponse.json(
    {
      ready: snapshot.checks.storage.ready,
      status: snapshot.checks.storage.ready ? 'ready' : 'not-ready',
      checks: snapshot.checks,
      warnings: snapshot.warnings,
      timestamp: snapshot.timestamp,
    },
    {
      status: snapshot.checks.storage.ready ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
