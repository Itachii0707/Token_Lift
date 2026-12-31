'use client';

import type { ViewportKind } from '@tokenlift/extractor/browser';
import { ArrowRight, Layers, Link2, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useState } from 'react';
import { StatusBadge } from './status-badge';
import { AlertDialog } from './ui/alert-dialog';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input } from './ui/input';
import { useToast } from './ui/toast';

export interface HistoryItem {
  id: string;
  url: string;
  title: string | null;
  status: 'queued' | 'running' | 'done' | 'failed';
  step: string;
  viewports: ViewportKind[];
  created_at: string;
}

const SAMPLE_PRESET_URLS = ['https://linear.app', 'https://stripe.com', 'https://apple.com'];

export function DashboardClient({
  initialUrl = '',
  initialHistory,
}: {
  initialUrl?: string;
  initialHistory: HistoryItem[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const urlInputId = useId();
  const errorId = useId();

  const [url, setUrl] = useState(initialUrl);
  const [batchMode, setBatchMode] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [desktop, setDesktop] = useState(true);
  const [mobile, setMobile] = useState(false);
  const [tablet, setTablet] = useState(false);
  const [authCookie, setAuthCookie] = useState('');
  const [maxPages, setMaxPages] = useState<1 | 2 | 5 | 10>(5);
  const [safeMode, setSafeMode] = useState(false);
  const [safeModeHint, setSafeModeHint] = useState(false);
  const [sitemap, setSitemap] = useState(false);
  const [slow, setSlow] = useState(false);
  const [locale, setLocale] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>(initialHistory);

  // Pre-hint: if this host already failed twice (e.g. Rich-mode timeouts),
  // default the next run to Safe Mode before the user even submits.
  useEffect(() => {
    if (!url.trim()) return;
    let host: string;
    try {
      host = new URL(url.includes('://') ? url : `https://${url}`).hostname.toLowerCase();
    } catch {
      return;
    }
    const failures = history.filter((h) => {
      if (h.status !== 'failed') return false;
      try {
        return new URL(h.url).hostname.toLowerCase() === host;
      } catch {
        return false;
      }
    });
    if (failures.length >= 2) {
      setSafeMode(true);
      setSafeModeHint(true);
    }
  }, [url, history]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'done' | 'running' | 'failed'>('all');
  const [visibleCount, setVisibleCount] = useState(25);
  const [serverCursor, setServerCursor] = useState<string | null>(null);
  const [serverDone, setServerDone] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<HistoryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const counts = useMemo(() => {
    let done = 0;
    let active = 0;
    let failed = 0;
    for (const item of history) {
      if (item.status === 'done') done += 1;
      else if (item.status === 'failed') failed += 1;
      else active += 1;
    }
    return { total: history.length, done, active, failed };
  }, [history]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (statusFilter === 'done' && item.status !== 'done') return false;
      if (statusFilter === 'running' && item.status !== 'running' && item.status !== 'queued') return false;
      if (statusFilter === 'failed' && item.status !== 'failed') return false;
      if (!q) return true;
      return (
        item.url.toLowerCase().includes(q) ||
        (item.title ?? '').toLowerCase().includes(q)
      );
    });
  }, [history, searchQuery, statusFilter]);

  const startExtraction = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const viewports: ViewportKind[] = [];
    if (desktop) viewports.push('desktop');
    if (tablet) viewports.push('tablet');
    if (mobile) viewports.push('mobile');
    if (viewports.length === 0) {
      setError('Select at least one viewport (Desktop, Tablet, or Mobile).');
      return;
    }

    if (batchMode) {
      const urls = batchText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      if (urls.length === 0) {
        setError('Enter 1 to 4 website URLs (one per line).');
        return;
      }
      if (urls.length > 4) {
        setError('Batch queue supports up to 4 URLs per run.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await fetch('/api/extractions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls, viewports, maxPages, safeMode, sitemap, slow, locale: locale || undefined, cookie: authCookie.trim() || undefined }),
        });
        const json = (await res.json()) as { id?: string; ids?: string[]; error?: string; suggestedSafeMode?: boolean };
        if (!res.ok || !json.id) {
          setError(json.error || 'Could not queue batch extraction.');
          return;
        }
        if (json.suggestedSafeMode) {
          setSafeMode(true);
          setSafeModeHint(true);
        }
        toast({
          title: `Queued ${json.ids?.length ?? 1} extractions`,
          description: 'Opening the first scan live — others continue in your history.',
          tone: 'success',
        });
        router.push(`/extractions/${json.id}`);
      } catch {
        setError('Network error while starting batch extraction.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/extractions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, viewports, maxPages, safeMode, sitemap, slow, locale: locale || undefined, cookie: authCookie.trim() || undefined }),
      });
      const json = (await res.json()) as { id?: string; error?: string; suggestedSafeMode?: boolean };
      if (!res.ok || !json.id) {
        setError(json.error || 'Could not start extraction.');
        return;
      }
      if (json.suggestedSafeMode) {
        setSafeMode(true);
        setSafeModeHint(true);
      }
      router.push(`/extractions/${json.id}`);
    } catch {
      setError('Network error while starting extraction.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncWorkspace = async () => {
    setSyncBusy(true);
    try {
      const res = await fetch('/api/workspace/restore', { method: 'POST' });
      const json = (await res.json()) as { restoreUrl?: string; error?: string };
      if (!res.ok || !json.restoreUrl) {
        toast({
          title: 'Workspace sync unavailable',
          description: json.error || 'Run an extraction first to initialize a workspace cookie.',
          tone: 'error',
        });
        return;
      }
      await navigator.clipboard?.writeText(json.restoreUrl).catch(() => {});
      toast({
        title: 'Workspace sync link copied',
        description: 'Open this signed link on another browser or device to restore your extractions.',
        tone: 'success',
      });
    } catch {
      toast({ title: 'Could not generate workspace sync link', tone: 'error' });
    } finally {
      setSyncBusy(false);
    }
  };

  const handleLoadMore = async () => {
    // First consume already-loaded rows locally; then page the API by cursor.
    if (filteredHistory.length > visibleCount) {
      setVisibleCount((prev) => prev + 25);
      return;
    }
    if (serverDone || loadingMore) return;
    setLoadingMore(true);
    try {
      const qs = serverCursor
        ? `?limit=50&cursor=${encodeURIComponent(serverCursor)}`
        : '?limit=50';
      const res = await fetch(`/api/extractions${qs}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        extractions?: HistoryItem[];
        nextCursor?: string | null;
      };
      const incoming = data.extractions ?? [];
      setHistory((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const merged = [...prev];
        for (const item of incoming) {
          if (!seen.has(item.id)) merged.push(item);
        }
        return merged;
      });
      setServerCursor(data.nextCursor ?? null);
      if (!data.nextCursor) setServerDone(true);
      setVisibleCount((prev) => prev + 25);
    } catch {
      // Keep the already-loaded local list; the user can retry.
    } finally {
      setLoadingMore(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/extractions/${pendingDelete.id}`, { method: 'DELETE' });
      if (res.ok) {
        const deletedUrl = pendingDelete.url;
        setHistory((prev) => prev.filter((item) => item.id !== pendingDelete.id));
        toast({ title: 'Extraction deleted', description: deletedUrl, tone: 'info' });
      } else {
        toast({
          title: 'Could not delete extraction',
          description: 'Please retry or refresh your session.',
          tone: 'error',
        });
      }
    } catch {
      toast({
        title: 'Network error deleting extraction',
        tone: 'error',
      });
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  };

  return (
    <div className="space-y-10">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      >
        <Card className="p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="font-display text-3xl sm:text-4xl text-foreground text-balance">
            Extract a live design system
          </h1>
          <div className="flex items-center gap-3 font-mono text-xs text-muted-foreground tabular-nums">
            <span>{counts.total} total</span>
            <span>·</span>
            <span className="text-foreground">{counts.done} completed</span>
            {counts.active > 0 && (
              <>
                <span>·</span>
                <span className="text-accent">{counts.active} active</span>
              </>
            )}
          </div>
        </div>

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
          {batchMode ? (
            <div className="space-y-2">
              <label htmlFor={urlInputId} className="block font-mono text-xs text-muted-foreground">
                Batch Queue (1–4 URLs, one per line)
              </label>
              <textarea
                id={urlInputId}
                rows={3}
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                placeholder={'https://linear.app\nhttps://stripe.com'}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? errorId : undefined}
                className="w-full rounded-sm border border-border bg-background px-3 py-2 font-mono text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <Button type="submit" size="lg" disabled={submitting}>
                {submitting ? 'Starting batch...' : 'Run batch extraction'}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ) : (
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
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-5 font-mono text-xs text-muted-foreground">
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
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tablet}
                  onChange={(e) => setTablet(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Tablet (768×1024)
              </label>
              <details className="w-full">
                <summary className="cursor-pointer font-mono text-xs text-muted-foreground hover:text-foreground">
                  Authenticated page? Paste a session cookie (optional)
                </summary>
                <div className="mt-2 space-y-1.5">
                  <label htmlFor="auth-cookie" className="sr-only">
                    Session cookie header
                  </label>
                  <textarea
                    id="auth-cookie"
                    value={authCookie}
                    onChange={(e) => setAuthCookie(e.target.value)}
                    rows={2}
                    maxLength={8192}
                    placeholder="session=abc123; other=value"
                    className="w-full rounded-sm border border-border bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <p className="text-[11px] leading-relaxed text-muted-foreground text-pretty">
                    Session cookies are passwords. Yours is sent only to the target site, used for this extraction,
                    and never stored or logged. Paste only the Cookie header value from your browser&rsquo;s
                    developer tools, and rotate that session afterwards if you are unsure who saw it.
                  </p>
                </div>
              </details>
              <label className="inline-flex items-center gap-2 cursor-pointer" title="Skip heavy third-party media & force fast settle">
                <input
                  type="checkbox"
                  checked={safeMode}
                  onChange={(e) => {
                    setSafeMode(e.target.checked);
                    if (!e.target.checked) setSafeModeHint(false);
                  }}
                  className="accent-[var(--accent)]"
                />
                <ShieldCheck className="size-3.5 text-accent" aria-hidden="true" />
                Safe Mode
              </label>
              <p className="w-full text-[11px] leading-relaxed text-muted-foreground text-pretty">
                {safeModeHint ? (
                  <span className="text-accent">
                    Recommended for this site — it timed out twice recently in Rich mode, so Safe Mode is on for
                    your next run.
                  </span>
                ) : (
                  <>
                    Faster and more reliable for heavy or animation-rich sites (award-style pages, long
                    scroll animations). Rich mode captures hover physics but can time out on free hosting.
                  </>
                )}
              </p>
              <label className="inline-flex items-center gap-2 cursor-pointer" title="Discover pages from robots.txt and sitemap.xml">
                <input
                  type="checkbox"
                  checked={sitemap}
                  onChange={(e) => setSitemap(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Sitemap
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer" title="Extend hydration budget for JavaScript-heavy sites">
                <input
                  type="checkbox"
                  checked={slow}
                  onChange={(e) => setSlow(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Slow
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <span>Locale</span>
                <input
                  type="text"
                  value={locale}
                  onChange={(e) => setLocale(e.target.value)}
                  placeholder="en-US"
                  aria-label="Browser locale"
                  className="w-20 rounded-sm border border-border bg-card px-1.5 py-0.5 font-mono text-xs text-foreground"
                />
              </label>
              <div
                className="inline-flex items-center gap-1 rounded-sm border border-border bg-muted/40 p-0.5"
                role="group"
                aria-label="Crawl page depth"
              >
                {([1, 2, 5, 10] as const).map((depth) => (
                  <button
                    key={depth}
                    type="button"
                    onClick={() => setMaxPages(depth)}
                    aria-pressed={maxPages === depth}
                    className={`rounded-sm px-2 py-0.5 text-xs transition-colors cursor-pointer ${
                      maxPages === depth
                        ? 'bg-card text-foreground font-semibold shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {depth}pg
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setBatchMode((prev) => !prev)}
                aria-pressed={batchMode}
                className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs transition-colors cursor-pointer ${
                  batchMode
                    ? 'border-accent bg-accent/10 text-foreground font-semibold'
                    : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                }`}
              >
                <Layers className="size-3" aria-hidden="true" />
                Batch (1-4)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
              <span>Presets:</span>
              {SAMPLE_PRESET_URLS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    if (batchMode) {
                      setBatchText((prev) => (prev.trim() ? `${prev.trim()}\n${preset}` : preset));
                    } else {
                      setUrl(preset);
                    }
                  }}
                  className="rounded-sm border border-border bg-muted/40 px-2 py-0.5 hover:border-accent/50 hover:text-foreground transition-colors cursor-pointer"
                >
                  {preset.replace('https://', '')}
                </button>
              ))}
            </div>
          </div>
        </form>
      </Card>
      </motion.div>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-3xl text-foreground">Your extractions</h2>
          <div className="flex flex-wrap items-center gap-2.5">
            {history.length > 0 && (
              <>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter URLs..."
                    aria-label="Filter extractions"
                    className="h-8 w-44 pl-8 font-mono text-xs"
                  />
                </div>
                <div
                  className="inline-flex rounded-sm border border-border bg-muted/50 p-0.5 font-mono text-[11px]"
                  role="group"
                  aria-label="Filter by extraction status"
                >
                  {(['all', 'done', 'running', 'failed'] as const).map((status) => {
                    const active = statusFilter === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setStatusFilter(status)}
                        className={`relative rounded-sm px-2 py-1 uppercase transition-colors cursor-pointer ${
                          active
                            ? 'text-foreground font-semibold'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="dashboard-filter-pill"
                            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                            className="absolute inset-0 rounded-sm bg-card shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{status}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleSyncWorkspace()}
              disabled={syncBusy}
              className="font-mono text-xs"
            >
              <Link2 className="size-3.5" aria-hidden="true" />
              {syncBusy ? 'Linking…' : 'Sync workspace'}
            </Button>
            <Link
              href="/compare"
              className="font-mono text-xs uppercase text-muted-foreground hover:text-foreground underline underline-offset-4 transition-colors"
            >
              Compare two →
            </Link>
          </div>
        </div>

        {history.length === 0 ? (
          <Card className="p-8 text-center space-y-4">
            <div className="space-y-1.5">
              <p className="font-display text-2xl text-foreground">No extractions yet</p>
              <p className="text-sm text-muted-foreground text-pretty max-w-md mx-auto">
                Paste any public website URL above—or prefill a reference site below—to generate your
                first <code className="font-mono text-foreground">design.md</code> and token bundle.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {SAMPLE_PRESET_URLS.map((preset) => (
                <Button
                  key={preset}
                  variant="outline"
                  size="sm"
                  onClick={() => setUrl(preset)}
                >
                  Try {preset.replace('https://', '')}
                </Button>
              ))}
              <Link
                href="/#examples"
                className="inline-flex h-8 items-center rounded-sm border border-border px-3 font-mono text-xs hover:bg-muted transition-colors"
              >
                Browse showcase specs
              </Link>
            </div>
          </Card>
        ) : filteredHistory.length === 0 ? (
          <Card className="p-8 text-center space-y-3">
            <p className="font-mono text-xs text-muted-foreground">
              No extractions match your current filter.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
            >
              Reset filters
            </Button>
          </Card>
        ) : (
          <div className="divide-y divide-border rounded-sm border border-border bg-card shadow-sm dark:shadow-none">
            {filteredHistory.slice(0, visibleCount).map((item, idx) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.22,
                  delay: Math.min(idx * 0.025, 0.14),
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="group font-hover-row flex flex-col gap-3 p-4 pl-5 sm:flex-row sm:items-center sm:justify-between transition-colors duration-150"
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
                    className="group/del"
                    onClick={() => setPendingDelete(item)}
                    aria-label={`Delete extraction ${item.url}`}
                  >
                    <Trash2
                      className="size-4 text-muted-foreground transition-colors group-hover/del:text-destructive"
                      aria-hidden="true"
                    />
                  </Button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
        {filteredHistory.length > visibleCount || !serverDone ? (
          <div className="flex items-center justify-between pt-3">
            <p className="font-mono text-xs text-muted-foreground tabular-nums">
              Showing {Math.min(visibleCount, filteredHistory.length)} of {filteredHistory.length} extractions
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loadingMore}
              onClick={() => void handleLoadMore()}
            >
              {loadingMore ? 'Loading…' : 'Load more'}
            </Button>
          </div>
        ) : null}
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
