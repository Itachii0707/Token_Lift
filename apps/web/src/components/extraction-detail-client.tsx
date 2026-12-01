'use client';

import type { ExtractionProgressEvent, FigmaPayload, SvgIcon, TokensPayload } from '@tokenlift/extractor/browser';
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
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

  useEffect(() => {
    setElapsedSec(0);
    if (record.status === 'done' || record.status === 'failed') return;

    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const fetchLatest = async () => {
      try {
        const fullRes = await fetch(`/api/extractions/${record.id}`);
        if (fullRes.ok) {
          const json = (await fullRes.json()) as { extraction: ExtractionRecord };
          setRecord(json.extraction);
          if (json.extraction.status === 'done' || json.extraction.status === 'failed') {
            setProgress(100);
            if (pollTimer) clearInterval(pollTimer);
            router.refresh();
          }
        }
      } catch {
        // ignore transient network error
      }
    };

    const es = new EventSource(`/api/extractions/${record.id}/events`);
    es.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data) as ExtractionProgressEvent;
        setProgress(data.progress);
        setRecord((prev) => ({
          ...prev,
          status: data.status,
          step: data.step,
          error: data.error ?? prev.error,
        }));

        if (data.status === 'done' || data.status === 'failed') {
          es.close();
          if (pollTimer) clearInterval(pollTimer);
          await fetchLatest();
        }
      } catch {
        // Ignore malformed SSE message
      }
    };
    es.onerror = () => {
      if (!pollTimer) {
        pollTimer = setInterval(fetchLatest, 4000);
      }
    };

    return () => {
      clearInterval(timer);
      if (pollTimer) clearInterval(pollTimer);
      es.close();
    };
  }, [record.id, record.status, router]);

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
    <Card className="p-8 space-y-6 max-w-2xl mx-auto" aria-busy="true">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-3xl text-foreground truncate">{record.url}</h1>
        <StatusBadge status={record.status} />
      </div>

      <div className="space-y-2">
        <div className="h-1.5 w-full rounded-sm bg-muted overflow-hidden">
          <div
            className="h-full bg-accent transition-[width] duration-300 ease-out"
            style={{ width: `${Math.max(8, progress)}%` }}
          />
        </div>
        <div className="flex items-center justify-between font-mono text-xs text-muted-foreground tabular-nums">
          <span className="inline-flex items-center gap-2">
            <Loader2 className="size-3.5 animate-spin text-accent" aria-hidden="true" />
            {record.step}
          </span>
          <span>
            {elapsedSec}s · {progress}%
          </span>
        </div>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        {PIPELINE_STEPS.map((label, idx) => {
          const threshold = (idx + 1) * 13;
          const completed = progress >= threshold;
          return (
            <div key={label} className="flex items-center gap-2.5 font-mono text-xs">
              <CheckCircle2
                className={`size-3.5 shrink-0 ${completed ? 'text-success' : 'text-muted-foreground/40'}`}
                aria-hidden="true"
              />
              <span className={completed ? 'text-foreground' : 'text-muted-foreground'}>{label}</span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
