'use client';

import type {
  ExtractionLivePreview,
  ExtractionProgressEvent,
  SvgIcon,
  TokensPayload,
} from '@tokenlift/extractor/browser';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  FileCode2,
  Loader2,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Type,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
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
  mobile_screenshot_url?: string | null;
  tablet_screenshot_url?: string | null;
  live_preview?: ExtractionLivePreview;
  tokens: TokensPayload | null;
  markdown: string | null;
  icons: SvgIcon[] | null;
  is_public: boolean;
}

const PIPELINE_STEPS = [
  { label: 'Validating public address', threshold: 10 },
  { label: 'Launching sandboxed browser', threshold: 20 },
  { label: 'Loading page and hydrating DOM', threshold: 34 },
  { label: 'Scrolling & capturing scroll animations', threshold: 48 },
  { label: 'Extracting computed tokens & interactions', threshold: 62 },
  { label: 'Inspecting mobile viewport & responsive layout', threshold: 76 },
  { label: 'Synthesizing design rules & screenshot analysis', threshold: 88 },
  { label: 'Generating Markdown artifacts', threshold: 96 },
];

export function ExtractionDetailClient({ initial }: { initial: ExtractionRecord }) {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const [record, setRecord] = useState<ExtractionRecord>(initial);
  const [progress, setProgress] = useState(
    initial.status === 'done' || initial.status === 'failed' ? 100 : 12
  );
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [safeRetrying, setSafeRetrying] = useState(false);
  const [rescanBusy, setRescanBusy] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualHtml, setManualHtml] = useState('');
  const [manualCss, setManualCss] = useState('');
  const [manualBusy, setManualBusy] = useState(false);

  const retryExtraction = async (forceSafeMode = false) => {
    if (forceSafeMode) setSafeRetrying(true);
    else setRetrying(true);
    setError(null);
    try {
      const res = await fetch('/api/extractions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: record.url,
          viewports: record.viewports ?? ['desktop'],
          ...(forceSafeMode ? { safeMode: true } : {}),
        }),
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
      setSafeRetrying(false);
    }
  };

  const submitManualExtraction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualHtml.trim()) {
      setError('Paste the rendered page HTML before running manual extraction.');
      return;
    }
    setManualBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/extractions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'manual',
          url: record.url,
          html: manualHtml,
          css: manualCss || undefined,
        }),
      });
      const json = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !json.id) {
        setError(json.error || 'Manual extraction failed.');
        return;
      }
      router.push(`/extractions/${json.id}`);
    } catch {
      setError('Network error while submitting manual HTML.');
    } finally {
      setManualBusy(false);
    }
  };

  const rescanExtraction = async () => {
    setRescanBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/extractions/${record.id}/rescan`, {
        method: 'POST',
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'Could not start re-scan.');
        return;
      }
      setProgress(10);
      setRecord((prev) => ({
        ...prev,
        status: 'running',
        step: 'Re-scanning live site...',
        error: null,
        live_preview: undefined,
      }));
    } catch {
      setError('Network error while starting re-scan.');
    } finally {
      setRescanBusy(false);
    }
  };

  const isTerminal =
    (record.status === 'done' && Boolean(record.tokens && record.markdown)) ||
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

    if (record.status === 'done') {
      void fetchLatest();
    }

    // SSE is the primary transport. Polling runs only as a backoff fallback
    // when the stream errors, and stops as soon as a terminal event arrives.
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let retryCount = 0;
    let es: EventSource | null = null;

    const startFallbackPolling = () => {
      if (fallbackTimer || cancelled) return;
      const delay = Math.min(8000, 2000 * 2 ** Math.min(retryCount, 2));
      fallbackTimer = setTimeout(async () => {
        fallbackTimer = null;
        await fetchLatest();
        if (!cancelled && !es) {
          retryCount += 1;
          openStream();
        }
      }, delay);
    };

    const openStream = () => {
      if (cancelled || typeof EventSource === 'undefined') {
        startFallbackPolling();
        return;
      }
      es?.close();
      es = new EventSource(`/api/extractions/${record.id}/events`);
      es.onopen = () => {
        retryCount = 0;
        if (fallbackTimer) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
      };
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
            live_preview: data.preview ?? prev.live_preview,
          }));

          if (data.status === 'done' || data.status === 'failed') {
            es?.close();
            es = null;
            if (fallbackTimer) clearTimeout(fallbackTimer);
            fallbackTimer = null;
            await fetchLatest();
          }
        } catch {
          // Ignore malformed SSE message
        }
      };
      es.onerror = () => {
        es?.close();
        es = null;
        startFallbackPolling();
      };
    };

    openStream();

    return () => {
      cancelled = true;
      clearInterval(timer);
      if (fallbackTimer) clearTimeout(fallbackTimer);
      es?.close();
    };
  }, [record.id, record.status, isTerminal, router]);

  if (record.status === 'done' && record.tokens && record.markdown) {
    const canRescan = !record.id.startsWith('ext_demo_') && !record.id.startsWith('preset-');
    return (
      <div className="space-y-4">
        {error && (
          <div className="rounded-sm border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
            {error}
          </div>
        )}
        <ResultView
          syncUrl
          extractionId={record.id}
          tokens={record.tokens}
          markdown={record.markdown}
          icons={record.icons ?? []}
          screenshotUrl={record.signed_screenshot_url}
          mobileScreenshotUrl={record.mobile_screenshot_url ?? null}
          tabletScreenshotUrl={record.tablet_screenshot_url ?? null}
          isPublic={record.is_public}
          canShare
          onRescan={canRescan ? rescanExtraction : undefined}
          rescanBusy={rescanBusy}
        />
      </div>
    );
  }

  if (record.status === 'failed') {
    const isTimeoutError = /timed out|timeout/i.test(record.error ?? '');
    return (
      <Card className="p-6 sm:p-8 space-y-5 max-w-2xl mx-auto">
        <div className="flex items-center gap-3">
          <AlertTriangle className="size-5 text-destructive" aria-hidden="true" />
          <StatusBadge status="failed" />
        </div>
        <h1 className="font-display text-2xl sm:text-3xl text-foreground text-balance break-all">
          Could not extract {record.url}
        </h1>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <p className="text-sm text-muted-foreground text-pretty">
          {record.error || 'The target site blocked automated access or timed out.'}
        </p>
        {isTimeoutError && (
          <p className="text-sm text-muted-foreground text-pretty">
            This page is heavy to render — Safe Mode usually finishes well within the time limit and
            still captures colors, type, motion, and interactions.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant={isTimeoutError ? 'outline' : undefined}
            onClick={() => void retryExtraction(false)}
            disabled={retrying || safeRetrying || manualBusy}
            className="font-mono text-xs"
          >
            <RotateCcw
              className={`size-3.5 ${retrying ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {retrying ? 'Retrying…' : 'Try again'}
          </Button>
          <Button
            type="button"
            variant={isTimeoutError ? undefined : 'outline'}
            onClick={() => void retryExtraction(true)}
            disabled={retrying || safeRetrying || manualBusy}
            className="font-mono text-xs"
          >
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            {safeRetrying ? 'Starting Safe Mode…' : 'Retry in Safe Mode'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setShowManualForm((prev) => !prev)}
            className="font-mono text-xs"
          >
            <Code2 className="size-3.5" aria-hidden="true" />
            {showManualForm ? 'Hide HTML fallback' : 'Paste Page HTML / CSS'}
          </Button>
          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center rounded-sm border border-border px-4 font-mono text-xs hover:bg-muted transition-colors"
          >
            ← Back to dashboard
          </Link>
        </div>

        {showManualForm && (
          <form
            onSubmit={submitManualExtraction}
            className="space-y-3 border-t border-border pt-4"
          >
            <p className="text-xs text-muted-foreground">
              If this origin uses strict bot challenges or login walls, save or copy the rendered DOM
              from DevTools (<code className="font-mono">document.documentElement.outerHTML</code>)
              and extract tokens locally with zero network requests.
            </p>
            <div className="space-y-1.5">
              <label htmlFor="manual-html-input" className="block font-mono text-xs text-foreground">
                Rendered HTML
              </label>
              <textarea
                id="manual-html-input"
                rows={6}
                value={manualHtml}
                onChange={(e) => setManualHtml(e.target.value)}
                placeholder="<!doctype html><html>..."
                className="w-full rounded-sm border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="manual-css-input" className="block font-mono text-xs text-foreground">
                Optional Inline / Compiled CSS
              </label>
              <textarea
                id="manual-css-input"
                rows={3}
                value={manualCss}
                onChange={(e) => setManualCss(e.target.value)}
                placeholder=":root { --accent: #c2410c; }"
                className="w-full rounded-sm border border-border bg-background px-3 py-2 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <Button type="submit" disabled={manualBusy} className="font-mono text-xs">
              {manualBusy ? 'Extracting DOM…' : 'Extract from pasted HTML'}
            </Button>
          </form>
        )}
      </Card>
    );
  }

  const preview = record.live_preview;
  let hostname = record.url;
  try {
    hostname = new URL(record.url).hostname;
  } catch {
    // keep raw url
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
    >
      <Card className="p-6 sm:p-8 space-y-6 max-w-5xl mx-auto" aria-busy="true">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl sm:text-3xl text-foreground truncate">
              {record.url}
            </h1>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <StatusBadge status={record.status} />
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {elapsedSec}s · {progress}%
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left column: pipeline progress, live telemetry pills, step checklist */}
          <div className="lg:col-span-6 space-y-5 min-w-0">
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
                <span className="shrink-0 font-mono text-xs">
                  {preview?.stageTag ? preview.stageTag : 'Live'}
                </span>
              </div>
            </div>

            {preview && (
              <div className="space-y-2.5 rounded-sm border border-border bg-muted/30 p-3.5">
                <div className="flex flex-wrap gap-2">
                  {typeof preview.colorsCount === 'number' && (
                    <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-card px-2 py-1 font-mono text-xs text-foreground tabular-nums">
                      <Palette className="size-3 text-accent" aria-hidden="true" />
                      {preview.colorsCount} colors
                    </span>
                  )}
                  {preview.fonts && preview.fonts.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-card px-2 py-1 font-mono text-xs text-foreground tabular-nums">
                      <Type className="size-3 text-accent" aria-hidden="true" />
                      {preview.fonts.length} fonts
                    </span>
                  )}
                  {typeof preview.iconsCount === 'number' && (
                    <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-card px-2 py-1 font-mono text-xs text-foreground tabular-nums">
                      <Sparkles className="size-3 text-accent" aria-hidden="true" />
                      {preview.iconsCount} icons
                    </span>
                  )}
                  {typeof preview.cssRules === 'number' && (
                    <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-card px-2 py-1 font-mono text-xs text-foreground tabular-nums">
                      <FileCode2 className="size-3 text-accent" aria-hidden="true" />
                      {preview.cssRules} CSS rules
                    </span>
                  )}
                </div>
                {preview.fonts && preview.fonts.length > 0 && (
                  <p className="font-mono text-xs text-muted-foreground truncate">
                    Typefaces: {preview.fonts.slice(0, 4).join(' · ')}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2 border-t border-border pt-4">
              {PIPELINE_STEPS.map((item, idx) => {
                const completed = progress >= item.threshold;
                const active =
                  !completed && (idx === 0 || progress >= PIPELINE_STEPS[idx - 1].threshold);
                return (
                  <motion.div
                    key={item.label}
                    initial={{ opacity: 0, x: -4 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.2, delay: idx * 0.03, ease: [0.16, 1, 0.3, 1] }}
                    className="flex items-center gap-2.5 font-mono text-xs"
                  >
                    <CheckCircle2
                      className={`size-3.5 shrink-0 transition-all duration-200 ${
                        completed
                          ? 'text-success scale-100'
                          : active
                            ? 'text-accent scale-100'
                            : 'text-muted-foreground/40 scale-95'
                      }`}
                      aria-hidden="true"
                    />
                    <span
                      className={`transition-colors duration-200 ${
                        completed || active ? 'text-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      {item.label}
                    </span>
                  </motion.div>
                );
              })}
            </div>
          </div>

          {/* Right column: Blueprint Viewport Scanner preview */}
          <div className="lg:col-span-6 min-w-0">
            <div className="rounded-sm border border-border bg-card overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/50 px-3 py-2">
                <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                  <span className="size-2 rounded-full bg-border" />
                  <span className="size-2 rounded-full bg-border" />
                  <span className="size-2 rounded-full bg-border" />
                </div>
                <span className="font-mono text-xs text-muted-foreground truncate">
                  {hostname}
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs text-accent shrink-0">
                  <span className="size-1.5 rounded-full bg-accent animate-pulse" />
                  SCAN
                </span>
              </div>

              <div className="relative aspect-[16/10] w-full bg-background overflow-hidden">
                {/* Architectural blueprint wireframe skeleton (shown until screenshot thumbnail arrives) */}
                <div
                  className="absolute inset-0 p-4 flex flex-col gap-3 opacity-80"
                  aria-hidden="true"
                >
                  <div className="flex items-center justify-between border border-border/70 rounded-sm px-3 py-2 bg-muted/30">
                    <div className="h-2.5 w-20 rounded-sm bg-border" />
                    <div className="flex gap-2">
                      <div className="h-2 w-10 rounded-sm bg-border/80" />
                      <div className="h-2 w-10 rounded-sm bg-border/80" />
                      <div className="h-2 w-12 rounded-sm bg-accent/40" />
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-3 flex-1">
                    <div className="col-span-7 border border-border/70 rounded-sm p-3 flex flex-col justify-between bg-muted/20">
                      <div className="space-y-2">
                        <div className="h-3.5 w-4/5 rounded-sm bg-border" />
                        <div className="h-2.5 w-3/5 rounded-sm bg-border/70" />
                      </div>
                      <div className="flex gap-2">
                        <div className="h-6 w-20 rounded-sm bg-accent/35 border border-accent/40" />
                        <div className="h-6 w-16 rounded-sm bg-muted border border-border" />
                      </div>
                    </div>
                    <div className="col-span-5 border border-border/70 rounded-sm p-3 bg-muted/20 flex flex-col gap-2">
                      <div className="h-2 w-16 rounded-sm bg-border" />
                      <div className="flex-1 rounded-sm border border-dashed border-border" />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    {[0, 1, 2].map((cell) => (
                      <div
                        key={cell}
                        className="h-10 rounded-sm border border-border/70 bg-muted/25 p-2 flex flex-col justify-between"
                      >
                        <div className="h-1.5 w-8 rounded-sm bg-border" />
                        <div className="h-1.5 w-14 rounded-sm bg-border/60" />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live viewport thumbnail crossfade once captured at ~54% */}
                {preview?.desktopThumbnailDataUrl && (
                  <motion.img
                    src={preview.desktopThumbnailDataUrl}
                    alt={`Live captured preview of ${record.url}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.35 }}
                    className="absolute inset-0 h-full w-full object-cover object-top"
                  />
                )}

                {/* Terracotta laser scan beam (compositor-only transform sweep) */}
                {!prefersReducedMotion && (
                  <motion.div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-transparent via-accent/15 to-accent/55 border-b border-accent"
                    initial={{ y: '-20%' }}
                    animate={{ y: ['-20%', '520%', '-20%'] }}
                    transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                  />
                )}
              </div>

              <div className="border-t border-border bg-muted/30 px-3 py-2 flex items-center justify-between gap-2 font-mono text-xs text-muted-foreground">
                <span className="truncate">
                  {preview?.title ? preview.title : 'Inspecting computed CSS, SVGs & layout'}
                </span>
                <span className="shrink-0 tabular-nums">{progress}%</span>
              </div>
            </div>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}
