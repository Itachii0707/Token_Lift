import { NextResponse } from 'next/server';
import { verifyCronRequest } from '@/lib/cron-auth';
import { runDueSchedules } from '@/lib/schedule-runner';

export const dynamic = 'force-dynamic';

async function handle(req: Request) {
  const auth = verifyCronRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status ?? 401 });
  }
  const summary = await runDueSchedules();
  return NextResponse.json(summary, { headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(req: Request) {
  return handle(req);
}

export async function POST(req: Request) {
  return handle(req);
}
