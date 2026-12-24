'use client';

import { BellRing, CalendarClock, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';

interface ScheduleItem {
  id: string;
  extraction_id: string;
  url: string;
  interval_minutes: number;
  enabled: boolean;
  next_run_at: string;
  last_run_at: string | null;
}

interface WebhookItem {
  id: string;
  url: string;
  events: string[];
  secretPreview: string;
  active: boolean;
  created_at: string;
  recentDeliveries?: Array<{ status: string; attempts?: number; delivered_at?: string }>;
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

/**
 * Workspace automation console: recurring re-scan schedules and signed webhooks.
 * Backed by /api/schedules and /api/webhooks (workspace-session scoped).
 */
export function AutomationPanel() {
  const { toast } = useToast();
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [extractionId, setExtractionId] = useState('');
  const [intervalMinutes, setIntervalMinutes] = useState('1440');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookEvent, setWebhookEvent] = useState<'*' | 'extraction.completed' | 'extraction.failed'>('*');
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const scheduleIdBase = useId();
  const webhookIdBase = useId();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [schedulesRes, webhooksRes] = await Promise.all([
        fetch('/api/schedules'),
        fetch('/api/webhooks'),
      ]);
      if (schedulesRes.ok) {
        const data = (await schedulesRes.json()) as { schedules?: ScheduleItem[] };
        setSchedules(data.schedules ?? []);
      }
      if (webhooksRes.ok) {
        const data = (await webhooksRes.json()) as { webhooks?: WebhookItem[] };
        setWebhooks(data.webhooks ?? []);
      }
      if (!schedulesRes.ok && !webhooksRes.ok) {
        setError('Automation endpoints are unavailable in this workspace mode.');
      }
    } catch {
      setError('Could not load automation settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extractionId: extractionId.trim(),
          intervalMinutes: Number(intervalMinutes),
        }),
      });
      if (!res.ok) {
        setError(await readError(res, 'Could not create the schedule.'));
        return;
      }
      const data = (await res.json()) as { schedule: ScheduleItem };
      setSchedules((prev) => [data.schedule, ...prev]);
      setExtractionId('');
      toast({ title: 'Rescan schedule created' });
    } catch {
      setError('Network error while creating the schedule.');
    } finally {
      setBusy(false);
    }
  };

  const createWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    setCreatedSecret(null);
    try {
      const res = await fetch('/api/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: webhookUrl.trim(),
          events: webhookEvent === '*' ? ['*'] : [webhookEvent],
        }),
      });
      if (!res.ok) {
        setError(await readError(res, 'Could not create the webhook.'));
        return;
      }
      const data = (await res.json()) as { webhook: WebhookItem; secret: string };
      setWebhooks((prev) => [data.webhook, ...prev]);
      setWebhookUrl('');
      setCreatedSecret(data.secret);
      toast({ title: 'Webhook created — save the signing secret now' });
    } catch {
      setError('Network error while creating the webhook.');
    } finally {
      setBusy(false);
    }
  };

  const removeSchedule = async (id: string) => {
    const res = await fetch(`/api/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      setSchedules((prev) => prev.filter((s) => s.id !== id));
      toast({ title: 'Schedule deleted' });
    } else {
      setError(await readError(res, 'Could not delete the schedule.'));
    }
  };

  const removeWebhook = async (id: string) => {
    const res = await fetch(`/api/webhooks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      setWebhooks((prev) => prev.filter((w) => w.id !== id));
      toast({ title: 'Webhook deleted' });
    } else {
      setError(await readError(res, 'Could not delete the webhook.'));
    }
  };

  const inputClass =
    'h-10 w-full rounded-sm border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <section aria-labelledby="automation-heading" className="space-y-6">
      <div className="space-y-1">
        <h2 id="automation-heading" className="font-display text-3xl text-foreground text-balance">
          Automation
        </h2>
        <p className="text-sm text-muted-foreground text-pretty">
          Recurring re-scans catch design drift over time; webhooks notify your systems
          when an extraction completes or fails.
        </p>
      </div>

      {error && (
        <p role="alert" className="border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground">
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4 p-6">
          <div className="flex items-center gap-2">
            <CalendarClock className="size-4 text-accent" aria-hidden="true" />
            <h3 className="font-mono text-xs uppercase text-foreground">Re-scan schedules</h3>
          </div>

          <form onSubmit={createSchedule} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor={`${scheduleIdBase}-extraction`} className="text-xs text-muted-foreground">
                Extraction ID
              </label>
              <input
                id={`${scheduleIdBase}-extraction`}
                className={inputClass}
                value={extractionId}
                onChange={(e) => setExtractionId(e.target.value)}
                placeholder="ext_live_… (from the extraction page URL)"
                required
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${scheduleIdBase}-interval`} className="text-xs text-muted-foreground">
                Interval (minutes)
              </label>
              <input
                id={`${scheduleIdBase}-interval`}
                className={inputClass}
                type="number"
                min={1}
                max={43200}
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(e.target.value)}
                required
              />
            </div>
            <Button type="submit" size="sm" disabled={busy || !extractionId.trim()}>
              Create schedule
            </Button>
          </form>

          {loading ? (
            <p className="text-sm text-muted-foreground" aria-busy="true">
              Loading schedules…
            </p>
          ) : schedules.length === 0 ? (
            <p className="text-sm text-muted-foreground text-pretty">
              No schedules yet. Schedule a re-scan to track drift automatically.
            </p>
          ) : (
            <ul className="space-y-2">
              {schedules.map((schedule) => (
                <li
                  key={schedule.id}
                  className="flex items-start justify-between gap-3 border border-border bg-muted/35 p-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate font-mono text-xs text-foreground">{schedule.url}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Every {schedule.interval_minutes} min · next {new Date(schedule.next_run_at).toLocaleString()}
                      {schedule.enabled ? '' : ' · paused'}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void removeSchedule(schedule.id)}
                    aria-label={`Delete schedule for ${schedule.url}`}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="space-y-4 p-6">
          <div className="flex items-center gap-2">
            <BellRing className="size-4 text-accent" aria-hidden="true" />
            <h3 className="font-mono text-xs uppercase text-foreground">Webhooks</h3>
          </div>

          <form onSubmit={createWebhook} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor={`${webhookIdBase}-url`} className="text-xs text-muted-foreground">
                Endpoint URL (HTTPS in production)
              </label>
              <input
                id={`${webhookIdBase}-url`}
                className={inputClass}
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://your-server.example/hooks/tokenlift"
                required
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${webhookIdBase}-event`} className="text-xs text-muted-foreground">
                Event
              </label>
              <select
                id={`${webhookIdBase}-event`}
                className={inputClass}
                value={webhookEvent}
                onChange={(e) => setWebhookEvent(e.target.value as typeof webhookEvent)}
              >
                <option value="*">Completed and failed</option>
                <option value="extraction.completed">Completed only</option>
                <option value="extraction.failed">Failed only</option>
              </select>
            </div>
            <Button type="submit" size="sm" disabled={busy || !webhookUrl.trim()}>
              Create webhook
            </Button>
          </form>

          {createdSecret && (
            <div role="status" className="space-y-1.5 border border-border bg-muted/35 p-3">
              <p className="text-xs font-medium text-foreground">
                Signing secret — shown once, store it now:
              </p>
              <p className="break-all font-mono text-xs text-foreground">{createdSecret}</p>
              <p className="text-xs text-muted-foreground text-pretty">
                Verify deliveries with HMAC-SHA256 over{' '}
                <code className="font-mono">{`timestamp + "." + rawBody`}</code> and compare
                against the <code className="font-mono">X-TokenLift-Signature</code> header.
              </p>
            </div>
          )}

          {loading ? (
            <p className="text-sm text-muted-foreground" aria-busy="true">
              Loading webhooks…
            </p>
          ) : webhooks.length === 0 ? (
            <p className="text-sm text-muted-foreground text-pretty">
              No webhooks yet. Register an endpoint to get notified on extraction events.
            </p>
          ) : (
            <ul className="space-y-2">
              {webhooks.map((hook) => (
                <li
                  key={hook.id}
                  className="flex items-start justify-between gap-3 border border-border bg-muted/35 p-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate font-mono text-xs text-foreground">{hook.url}</p>
                    <p className="text-xs text-muted-foreground">
                      {hook.events.join(', ')} · secret {hook.secretPreview}
                      {hook.active ? '' : ' · inactive'}
                      {hook.recentDeliveries && hook.recentDeliveries.length > 0
                        ? ` · last: ${hook.recentDeliveries[0].status}${
                            hook.recentDeliveries[0].attempts
                              ? ` (${hook.recentDeliveries[0].attempts} attempt${hook.recentDeliveries[0].attempts > 1 ? 's' : ''})`
                              : ''
                          }`
                        : ''}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void removeWebhook(hook.id)}
                    aria-label={`Delete webhook ${hook.url}`}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </section>
  );
}
