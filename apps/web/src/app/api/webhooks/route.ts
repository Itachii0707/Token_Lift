import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createWebhookAsync,
  listWebhookDeliveriesAsync,
  listWebhooksAsync,
  validateWebhookUrl,
} from '@/lib/automation-store';
import { checkRouteRateLimit } from '@/lib/queue';
import { getActiveWorkspaceId } from '@/lib/workspace';

const CreateWebhookSchema = z.object({
  url: z.string().min(1).max(2048),
  events: z.array(z.string().min(1).max(64)).max(8).optional(),
});

export async function GET() {
  const userId = await getActiveWorkspaceId();
  if (!userId) {
    return NextResponse.json({ error: 'Workspace session required.' }, { status: 401 });
  }
  const hooks = await listWebhooksAsync(userId);
  const webhooks = await Promise.all(
    hooks.map(async (hook) => ({
      ...hook,
      recentDeliveries: await listWebhookDeliveriesAsync(hook.id, 5),
    }))
  );
  return NextResponse.json(
    { webhooks },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

export async function POST(req: Request) {
  const userId = await getActiveWorkspaceId();
  if (!userId) {
    return NextResponse.json({ error: 'Workspace session required.' }, { status: 401 });
  }
  const rate = await checkRouteRateLimit('webhooks', userId, 20, 3600);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Webhook rate limit reached. Try again later.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const parsed = CreateWebhookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid webhook input.' },
      { status: 400 }
    );
  }

  // Validate destination at creation time (blocks loopback/private/metadata ranges).
  const safe = await validateWebhookUrl(parsed.data.url);
  if (!safe.ok) {
    return NextResponse.json({ error: safe.error }, { status: 400 });
  }

  const created = await createWebhookAsync({
    userId,
    url: safe.url,
    events: parsed.data.events,
  });
  if ('error' in created) {
    return NextResponse.json({ error: created.error }, { status: 400 });
  }
  return NextResponse.json(
    {
      webhook: created.record,
      secret: created.secret,
      note: 'Store this signing secret now. Verify deliveries with HMAC-SHA256 over `${timestamp}.${rawBody}`.',
    },
    { status: 201 }
  );
}
