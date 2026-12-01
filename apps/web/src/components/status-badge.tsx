import { Badge } from './ui/badge';

export function StatusBadge({ status }: { status: 'queued' | 'running' | 'done' | 'failed' }) {
  const map: Record<typeof status, { label: string; variant: 'muted' | 'accent' | 'success' | 'destructive' }> = {
    queued: { label: 'Queued', variant: 'muted' },
    running: { label: 'Running', variant: 'accent' },
    done: { label: 'Done', variant: 'success' },
    failed: { label: 'Failed', variant: 'destructive' },
  };
  const cfg = map[status] ?? map.queued;
  return (
    <Badge variant={cfg.variant}>
      {status === 'running' && (
        <span className="inline-block size-1.5 rounded-full bg-accent animate-pulse" aria-hidden="true" />
      )}
      {cfg.label}
    </Badge>
  );
}
