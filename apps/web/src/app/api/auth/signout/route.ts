import { NextResponse } from 'next/server';
import { DEMO_COOKIE_NAME } from '@/lib/demo-auth';

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(DEMO_COOKIE_NAME);
  return response;
}
