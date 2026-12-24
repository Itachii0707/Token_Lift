import { getOpenApiDocument } from '@/lib/openapi';
import { NextResponse } from 'next/server';

export const dynamic = 'force-static';

export async function GET() {
  return NextResponse.json(getOpenApiDocument(), {
    headers: { 'Cache-Control': 'public, max-age=300' },
  });
}
