'use client';

import type { ExtractionProgressEvent, FigmaPayload, SvgIcon, TokensPayload } from '@tokenlift/extractor/browser';
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ResultView } from './result-view';
import { StatusBadge } from './status-badge';
import { Button } from './ui/button';
import { Card } from './ui/card';

export interface ExtractionRecord {
  id: string;
  url: string;
  viewports: string[];
  status: 'queued' | 'running' | 'done' | 'failed';
  step: string;
  error: string | null;
  title: string | null;
  signed_screenshot_url: string | null;
  tokens: TokensPayload | null;
  markdown: string | null;
  figma: FigmaPayload | null;
  icons: SvgIcon[] | null;
  is_public: boolean;
}

const PIPELINE_STEPS = [
  'Validating public address',
  'Launching sandboxed browser',
  'Loading page and hydrating DOM',
  'Scrolling & capturing scroll animations',
  'Extracting computed tokens & interactions',
  'Synthesizing design rules & screenshot analysis',
  'Generating Markdown & Figma artifacts',
];

export function ExtractionDetailClient({ initial }: { initial: ExtractionRecord }) {
  const router = useRouter();
  const [record, setRecord] = useState<ExtractionRecord>(initial);
  const [progress, setProgress] = useState(
    initial.status === 'done' || initial.status === 'failed' ? 100 : 12
  );
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const retryExtraction = async () => {
    setRetrying(true);
    try {
      const res = await fetch('/api/extractions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: record.url, viewports: record.viewports ?? ['desktop'] }),
      });
      const json = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !json.id) {
        setError(json.error || 'Could not restart extraction.');
        return;
      }
      router.push(`/extractions/${json.id}`);
    } catch {
      setError('Network error while restarting extraction.');
    } finally {
      setRetrying(false);
    }
  };

  const isTerminal =
    (record.status === 'done' && Boolean(record.tokens && record.markdown && record.figma)) ||
    record.status === 'failed';

  useEffect(() => {
    setElapsedSec(0);
    if (isTerminal) return;

    let cancelled = false;
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    const fetchLatest = async () => {
      try {
        const fullRes = await fetch(`/api/extractions/${record.id}`, { cache: 'no-store' });
        if (fullRes.ok && !cancelled) {
          const json = (await fullRes.json()) as { extraction: ExtractionRecord & { progress?: number } };
          setRecord(json.extraction);
          if (typeof json.extraction.progress === 'number') {
            setProgress(json.extraction.progress);
          }
          if (
            (json.extraction.status === 'done' && json.extraction.tokens) ||
            json.extraction.status === 'failed'
          ) {
            setProgress(100);
            router.refresh();
          }
        }
      } catch {
        // ignore transient network error
      }
    };

    // If initial SSR state is already done without payload hydrated, fetch immediately
    if (record.status === 'done') {
      void fetchLatest();
    }

    // Always keep lightweight backup polling active alongside SSE so proxy buffering can never stall progress
    const pollTimer = setInterval(fetchLatest, 2500);

    const es = new EventSource(`/api/extractions/${record.id}/events`);
    es.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data) as ExtractionProgressEvent;
        if (cancelled) return;
        setProgress(data.progress);
        setRecord((prev) => ({
          ...prev,
          status: data.status,
          step: data.step,
          error: data.error ?? prev.error,
        }));

        if (data.status === 'done' || data.status === 'failed') {
          es.close();
          clearInterval(pollTimer);
          await fetchLatest();
        }
      } catch {
        // Ignore malformed SSE message
      }
    };
    es.onerror = () => {
      void fetchLatest();
    };

    return () => {
      cancelled = true;
      clearInterval(timer);
      clearInterval(pollTimer);
      es.close();
    };
  }, [record.id, record.status, isTerminal, router]);

  if (record.status === 'done' && record.tokens && record.markdown && record.figma) {
    return (
      <ResultView
        extractionId={record.id}
        tokens={record.tokens}
        markdown={record.markdown}
        figma={record.figma}
        icons={record.icons ?? []}
        screenshotUrl={record.signed_screenshot_url}
        isPublic={record.is_public}
        canShare
      />
    );
  }

  if (record.status === 'failed') {
    return (
      <Card className="p-8 space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center gap-3">
          <AlertTriangle className="size-5 text-destructive" aria-hidden="true" />
          <StatusBadge status="failed" />
        </div>
        <h1 className="font-display text-3xl text-foreground text-balance">
          Could not extract {record.url}
        </h1>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <p className="text-sm text-muted-foreground text-pretty">
          {record.error || 'The target site blocked automated access or timed out.'}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={retryExtraction} disabled={retrying} className="font-mono text-xs">
            <RotateCcw
              className={`size-3.5 ${retrying ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {retrying ? 'Retrying…' : 'Try again'}
          </Button>
          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center rounded-sm border border-border px-4 font-mono text-xs hover:bg-muted transition-colors"
          >
            ← Back to dashboard
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
    >
      <Card className="p-8 space-y-6 max-w-2xl mx-auto" aria-busy="true">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-3xl text-foreground truncate">{record.url}</h1>
          <StatusBadge status={record.status} />
        </div>

        <div className="space-y-2">
          <div className="h-1.5 w-full rounded-sm bg-muted overflow-hidden">
            <motion.div
              className="h-full w-full bg-accent"
              style={{ transformOrigin: 'left center' }}
              initial={{ scaleX: 0.08 }}
              animate={{ scaleX: Math.max(0.08, Math.min(1, progress / 100)) }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-xs text-muted-foreground tabular-nums">
            <span className="inline-flex items-center gap-2 min-w-0">
              <Loader2 className="size-3.5 shrink-0 animate-spin text-accent" aria-hidden="true" />
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={record.step}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="truncate"
                >
                  {record.step}
                </motion.span>
              </AnimatePresence>
            </span>
            <span className="shrink-0">
              {elapsedSec}s · {progress}%
            </span>
          </div>
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          {PIPELINE_STEPS.map((label, idx) => {
            const threshold = (idx + 1) * 13;
            const completed = progress >= threshold;
            return (
              <motion.div
                key={label}
                initial={{ opacity: 0, x: -4 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.03, ease: [0.16, 1, 0.3, 1] }}
                className="flex items-center gap-2.5 font-mono text-xs"
              >
                <CheckCircle2
                  className={`size-3.5 shrink-0 transition-all duration-200 ${
                    completed ? 'text-success scale-100' : 'text-muted-foreground/40 scale-95'
                  }`}
                  aria-hidden="true"
                />
                <span className={`transition-colors duration-200 ${completed ? 'text-foreground' : 'text-muted-foreground'}`}>
                  {label}
                </span>
              </motion.div>
            );
          })}
        </div>
      </Card>
    </motion.div>
  );
}
