import { extractionEvents, getLocalExtraction, requestExtractionCancellation } from '@/lib/extractions-store';
import { resolveExtractionAccess } from '@/lib/extraction-repository';
import { createRedisSubscriber } from '@/lib/queue';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_CONCURRENT_SSE_PER_CLIENT = 8;
declare global {
   
  var __tokenlift_sse_connections: Map<string, number> | undefined;
}
const activeSse = (globalThis.__tokenlift_sse_connections ??= new Map<string, number>());

/** Approximate pipeline progress from the persisted step label (DB rows carry no progress column). */
function progressForStep(step: string | null | undefined): number {
  const s = (step ?? '').toLowerCase();
  if (s.includes('validat')) return 10;
  if (s.includes('launch')) return 20;
  if (s.includes('loading') || s.includes('hydrat')) return 34;
  if (s.includes('scroll')) return 38;
  if (s.includes('extracting computed')) return 54;
  if (s.includes('mobile') || s.includes('responsive')) return 76;
  if (s.includes('synthes')) return 88;
  if (s.includes('generating') || s.includes('markdown')) return 96;
  return 45;
}

function acquireSseSlot(clientKey: string): (() => void) | null {
  const current = activeSse.get(clientKey) ?? 0;
  if (current >= MAX_CONCURRENT_SSE_PER_CLIENT) return null;
  activeSse.set(clientKey, current + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = (activeSse.get(clientKey) ?? 1) - 1;
    if (next <= 0) activeSse.delete(clientKey);
    else activeSse.set(clientKey, next);
  };
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const access = await resolveExtractionAccess(id, 'read');
  if (access.source === 'none' || access.source === 'preset') {
    return new Response('Extraction not found', { status: 404 });
  }
  const clientKey =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'local';
  const releaseSlot = acquireSseSlot(clientKey);
  if (!releaseSlot) {
    return new Response('Too many concurrent event streams', { status: 429 });
  }
  const encoder = new TextEncoder();

  // 1. Local extractions in-process stream
  const local = access.source === 'local' ? access.local : null;
  if (local) {
    const stream = new ReadableStream({
      start(controller) {
        const send = (payload: unknown) => {
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
          } catch {
            // Controller closed
          }
        };

        // Send current status immediately
        send({
          extractionId: local.id,
          status: local.status,
          step: local.step,
          progress: local.progress,
          error: local.error ?? undefined,
          preview: local.live_preview,
        });

        if (local.status === 'done' || local.status === 'failed') {
          releaseSlot();
          try {
            controller.close();
          } catch {
            // Already closed
          }
          return;
        }

        const onProgress = (event: {
          extractionId: string;
          status: string;
          step: string;
          progress: number;
          error?: string;
          preview?: unknown;
        }) => {
          send(event);
          if (event.status === 'done' || event.status === 'failed') {
            cleanup();
          }
        };

        const eventName = `progress:${id}`;
        extractionEvents.on(eventName, onProgress);

        let pollInterval: ReturnType<typeof setInterval> | null = setInterval(() => {
          const latest = getLocalExtraction(id);
          if (latest) {
            send({
              extractionId: latest.id,
              status: latest.status,
              step: latest.step,
              progress: latest.progress,
              error: latest.error ?? undefined,
              preview: latest.live_preview,
            });
            if (latest.status === 'done' || latest.status === 'failed') {
              cleanup();
            }
          }
        }, 800);

        let closed = false;
        const cleanup = () => {
          if (closed) return;
          closed = true;
          releaseSlot();
          if (pollInterval) {
            clearInterval(pollInterval);
            pollInterval = null;
          }
          extractionEvents.off(eventName, onProgress);
          try {
            controller.close();
          } catch {
            // Already closed
          }
        };

        req.signal.addEventListener('abort', () => {
          const eventName = `progress:${id}`;
          cleanup();
          // Grace period: page transitions/remounts close the old stream a
          // moment before the new one connects. Only cancel the extraction
          // if nobody is listening after a short window — an immediate cancel
          // killed healthy extractions started from the dashboard UI.
          setTimeout(() => {
            if (extractionEvents.listenerCount(eventName) === 0) {
              requestExtractionCancellation(id);
            }
          }, 3000).unref?.();
        });
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
        Connection: 'keep-alive',
      },
    });
  }

  // 2. Supabase/Redis compressed progress stream (already owner/public authorized)
  const supabase = await createSupabaseServerClient();
  if (access.source !== 'supabase' || !supabase) {
    return new Response('Extraction not found', { status: 404 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          // Closed
        }
      };

      const sub = createRedisSubscriber();
      const channel = `extraction:${id}`;
      let closed = false;
      let pollTimer: ReturnType<typeof setInterval> | null = null;

      const cleanup = async () => {
        if (closed) return;
        closed = true;
        releaseSlot();
        if (pollTimer) clearInterval(pollTimer);
        await sub.unsubscribe(channel).catch(() => {});
        await sub.quit().catch(() => {});
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      req.signal.addEventListener('abort', () => {
        void cleanup();
      });

      sub.on('message', (_ch, message) => {
        try {
          const evt = JSON.parse(message) as { status?: string };
          send(evt);
          if (evt.status === 'done' || evt.status === 'failed') {
            void cleanup();
          }
        } catch {
          // Ignore malformed event
        }
      });

      try {
        await sub.connect();
        await sub.subscribe(channel);
      } catch {
        // Fallback polling below handles DB updates if Redis pub/sub is unreachable
      }

      const { data: latest } = await supabase
        .from('extractions')
        .select('status, step, error')
        .eq('id', id)
        .single();

      if (latest) {
        send({
          extractionId: id,
          status: latest.status,
          step: latest.step,
          progress: latest.status === 'done' || latest.status === 'failed' ? 100 : progressForStep(latest.step),
          error: latest.error ?? undefined,
        });

        if (latest.status === 'done' || latest.status === 'failed') {
          controller.close();
          return;
        }
      }

      pollTimer = setInterval(async () => {
        if (closed) return;
        const { data: pollData } = await supabase
          .from('extractions')
          .select('status, step, error')
          .eq('id', id)
          .single();

        if (pollData) {
          send({
            extractionId: id,
            status: pollData.status,
            step: pollData.step,
            progress:
              pollData.status === 'done' || pollData.status === 'failed' ? 100 : progressForStep(pollData.step),
            error: pollData.error ?? undefined,
          });

          if (pollData.status === 'done' || pollData.status === 'failed') {
            void cleanup();
          }
        }
      }, 2000);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
