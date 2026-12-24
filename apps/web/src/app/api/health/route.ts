import { collectHealthSnapshot } from '@/lib/health';
import { getRequestId, logger } from '@/lib/logger';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const requestId = getRequestId(req.headers);
  const snapshot = await collectHealthSnapshot();
  logger.info('health snapshot', { requestId, status: snapshot.status, storage: snapshot.storage });
  return NextResponse.json(snapshot, {
    // Honest healthcheck semantics: degraded storage must not report HTTP 200,
    // otherwise Docker/Render/Railway probes treat a data-losing instance as healthy.
    status: snapshot.status === 'ok' ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
