'use client';

import type { ViewportKind } from '@tokenlift/extractor/browser';
import { ArrowRight, Trash2 } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { StatusBadge } from './status-badge';
import { AlertDialog } from './ui/alert-dialog';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input } from './ui/input';

export interface HistoryItem {
  id: string;
  url: string;
  title: string | null;
  status: 'queued' | 'running' | 'done' | 'failed';
  step: string;
  viewports: ViewportKind[];
  created_at: string;
}

export function DashboardClient({
  initialUrl = '',
  initialHistory,
}: {
  initialUrl?: string;
  initialHistory: HistoryItem[];
}) {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const urlInputId = useId();
  const errorId = useId();

  const [url, setUrl] = useState(initialUrl);
  const [desktop, setDesktop] = useState(true);
  const [mobile, setMobile] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>(initialHistory);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<HistoryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const startExtraction = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const viewports: ViewportKind[] = [];
    if (desktop) viewports.push('desktop');
    if (mobile) viewports.push('mobile');
    if (viewports.length === 0) {
      setError('Select at least one viewport (Desktop or Mobile).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/extractions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, viewports }),
      });
      const json = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !json.id) {
        setError(json.error || 'Could not start extraction.');
        return;
      }
      router.push(`/extractions/${json.id}`);
    } catch {
      setError('Network error while starting extraction.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/extractions/${pendingDelete.id}`, { method: 'DELETE' });
      if (res.ok) {
        setHistory((prev) => prev.filter((item) => item.id !== pendingDelete.id));
      }
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  };

  return (
    <div className="space-y-10">
      <Card className="p-6 sm:p-8 space-y-5">
        <h1 className="font-display text-4xl text-foreground text-balance">Extract a live design system</h1>

        {error && (
          <div
            id={errorId}
            role="alert"
            aria-live="polite"
            className="rounded-sm border border-destructive/40 bg-destructive/10 p-3 font-mono text-xs text-destructive"
          >
            {error}
          </div>
        )}

        <form onSubmit={startExtraction} className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor={urlInputId} className="sr-only">
              Website URL to extract
            </label>
            <Input
              id={urlInputId}
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Enter your URL here"
              required
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              className="h-11 font-mono text-sm"
            />
            <Button type="submit" size="lg" disabled={submitting} className="shrink-0">
              {submitting ? 'Starting...' : 'Run extraction'}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-6 font-mono text-xs text-muted-foreground">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={desktop}
                onChange={(e) => setDesktop(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Desktop (1440×900)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={mobile}
                onChange={(e) => setMobile(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Mobile (390×844)
            </label>
          </div>
        </form>
      </Card>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-3xl text-foreground">Your extractions</h2>
          <Link
            href="/compare"
            className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground hover:text-foreground underline underline-offset-4 transition-colors"
          >
            Compare two →
          </Link>
        </div>

        {history.length === 0 ? (
          <Card className="p-8 text-center space-y-3 shadow-sm">
            <p className="text-sm text-muted-foreground text-pretty">
              No extractions yet. Paste any public website URL above to generate your first design spec.
            </p>
            <Link
              href="/#examples"
              className="inline-flex h-8 items-center rounded-sm border border-border px-3 font-mono text-xs hover:bg-muted transition-colors"
            >
              Browse showcase specs
            </Link>
          </Card>
        ) : (
          <div className="divide-y divide-border rounded-sm border border-border bg-card shadow-[0px_2px_3px_-1px_rgba(0,0,0,0.06),0px_1px_0px_0px_rgba(25,28,33,0.02),0px_0px_0px_1px_rgba(25,28,33,0.06)] dark:shadow-none">
            {history.map((item, idx) => (
              <motion.div
                key={item.id}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { duration: 0.28, delay: Math.min(idx * 0.04, 0.24), ease: [0.16, 1, 0.3, 1] }
                }
                className="group font-hover-row flex flex-col gap-3 p-4 pl-5 sm:flex-row sm:items-center sm:justify-between hover:bg-muted/40 transition-colors duration-150"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2.5">
                    <StatusBadge status={item.status} />
                    <Link
                      href={`/extractions/${item.id}`}
                      className="font-display text-2xl text-foreground font-hover-glide group-hover:text-accent transition-colors truncate"
                    >
                      {item.title || item.url}
                    </Link>
                  </div>
                  <p className="font-mono text-xs text-muted-foreground truncate tabular-nums">
                    {item.url} · {item.viewports.join(' + ')} · {item.step}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href={`/extractions/${item.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-sm border border-border px-3 font-mono text-xs hover:bg-muted transition-colors"
                  >
                    Open
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setPendingDelete(item)}
                    aria-label={`Delete extraction ${item.url}`}
                  >
                    <Trash2 className="size-4 text-muted-foreground hover:text-destructive" aria-hidden="true" />
                  </Button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      <AlertDialog
        open={Boolean(pendingDelete)}
        title="Delete extraction?"
        description={`This will permanently remove the extracted design system for ${pendingDelete?.url ?? ''}.`}
        confirmLabel="Delete extraction"
        busy={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
