'use client';

import {
  buildDesignFindings,
  buildWcagAudit,
  buildWebsiteBundleZip,
  generateDeveloperExports,
  type FigmaPayload,
  type SvgIcon,
  type TokensPayload,
} from '@tokenlift/extractor/browser';
import { Check, Copy, Download, ExternalLink, Printer, RefreshCw, Share2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { triggerTextDownload } from '@/lib/download';
import { ResultAuditTab } from './result/result-audit-tab';
import { ResultExportsTab, type ExportFormatKey } from './result/result-exports-tab';
import { ResultFigmaTab } from './result/result-figma-tab';
import { ResultOverviewTab } from './result/result-overview-tab';
import { StyleGuide } from './style-guide';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { useToast } from './ui/toast';

type ResultTab = 'overview' | 'audit' | 'style-guide' | 'exports' | 'markdown' | 'figma';

const TABS: ReadonlyArray<readonly [ResultTab, string]> = [
  ['overview', 'Overview'],
  ['audit', 'Telemetry & Audit'],
  ['style-guide', 'Style guide'],
  ['exports', 'Exports'],
  ['markdown', 'design.md'],
  ['figma', 'Figma'],
];

export interface ResultViewProps {
  extractionId?: string;
  tokens: TokensPayload;
  markdown: string;
  figma: FigmaPayload;
  icons: SvgIcon[];
  screenshotUrl?: string | null;
  mobileScreenshotUrl?: string | null;
  tabletScreenshotUrl?: string | null;
  isPublic?: boolean;
  canShare?: boolean;
  headingLevel?: 'h1' | 'h2';
  syncUrl?: boolean;
  onRescan?: () => void;
  rescanBusy?: boolean;
}

export function ResultView({
  extractionId,
  tokens,
  markdown,
  figma,
  icons,
  screenshotUrl,
  mobileScreenshotUrl,
  tabletScreenshotUrl,
  isPublic: initialPublic = false,
  canShare = false,
  headingLevel = 'h1',
  syncUrl = false,
  onRescan,
  rescanBusy = false,
}: ResultViewProps) {
  const [tab, setTab] = useState<ResultTab>('overview');
  const [density, setDensity] = useState<'comfortable' | 'compact'>(() => {
    try {
      return typeof window !== 'undefined' &&
        window.localStorage.getItem('tokenlift:result-density') === 'compact'
        ? 'compact'
        : 'comfortable';
    } catch {
      return 'comfortable';
    }
  });
  const handleDensityChange = (next: 'comfortable' | 'compact') => {
    setDensity(next);
    try {
      window.localStorage.setItem('tokenlift:result-density', next);
    } catch {
      // Storage unavailable
    }
  };
  const tabGroupId = useId();
  const { toast } = useToast();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(initialPublic);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [versions, setVersions] = useState<
    Array<{ id: string; versionNumber: string; changeSummary: string; createdAt: string }>
  >([
    {
      id: 'v-initial',
      versionNumber: 'v1.0.0',
      changeSummary: 'Canonical multi-page baseline extraction',
      createdAt: tokens.meta.extractedAt,
    },
  ]);
  const [snapshotSuccess, setSnapshotSuccess] = useState(false);
  const [origin, setOrigin] = useState('');

  const TitleTag = headingLevel;
  const sectionHeading = headingLevel === 'h1' ? 'h2' : 'h3';
  const cardHeading = headingLevel === 'h1' ? 'h3' : 'h4';

  useEffect(() => {
    setOrigin(window.location.origin);
    if (syncUrl) {
      const candidate = new URLSearchParams(window.location.search).get('tab');
      if (candidate && TABS.some(([key]) => key === candidate)) {
        setTab(candidate as ResultTab);
        return () => {
          if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        };
      }
    }
    // Default-tab preference (used when no ?tab= URL param is present).
    try {
      const stored = window.localStorage.getItem('tokenlift:result-tab');
      if (stored && TABS.some(([key]) => key === stored)) {
        setTab(stored as ResultTab);
      }
    } catch {
      // Storage unavailable
    }
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [syncUrl]);

  useEffect(() => {
    try {
      window.localStorage.setItem('tokenlift:result-tab', tab);
    } catch {
      // Storage unavailable
    }
    if (!syncUrl || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (tab === 'overview') url.searchParams.delete('tab');
    else url.searchParams.set('tab', tab);
    window.history.replaceState(null, '', url.toString());
  }, [tab, syncUrl]);

  useEffect(() => {
    if (!extractionId) return;
    let cancelled = false;
    fetch(`/api/extractions/${extractionId}/versions`)
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            versions?: Array<{
              id: string;
              version_number: string;
              change_summary: string;
              created_at: string;
            }>;
          } | null
        ) => {
          if (!cancelled && data?.versions && data.versions.length > 0) {
            setVersions(
              data.versions.map((v) => ({
                id: v.id,
                versionNumber: v.version_number,
                changeSummary: v.change_summary,
                createdAt: v.created_at,
              }))
            );
          }
        }
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [extractionId]);

  const copyText = async (key: string, value: string, label?: string) => {
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(value);
    } catch {
      // Never claim success when the write did not happen (headless/sandboxed browsers).
      toast({
        title: 'Copy failed',
        description: 'Clipboard access was denied. Select the text and copy it manually.',
        tone: 'error',
      });
      return;
    }
    setCopiedKey(key);
    toast({ title: label ? `Copied ${label}` : 'Copied to clipboard' });
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedKey(null), 1800);
  };

  const createSnapshot = async () => {
    if (extractionId) {
      try {
        const res = await fetch(`/api/extractions/${extractionId}/versions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            versionNumber: `v1.${versions.length}.0`,
            changeSummary: `Design revision ${versions.length + 1} snapshot`,
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            id: string;
            version_number: string;
            change_summary: string;
            created_at: string;
          };
          setVersions((prev) => [
            {
              id: json.id,
              versionNumber: json.version_number,
              changeSummary: json.change_summary,
              createdAt: json.created_at,
            },
            ...prev,
          ]);
          setSnapshotSuccess(true);
          toast({ title: `Saved snapshot ${json.version_number}` });
          setTimeout(() => setSnapshotSuccess(false), 2400);
          return;
        }
        // Server rejected/failed: surface the failure instead of fabricating a saved snapshot.
        toast({
          title: 'Snapshot could not be saved',
          description: 'The server did not persist this version. Please try again.',
          tone: 'error',
        });
        return;
      } catch {
        toast({
          title: 'Snapshot could not be saved',
          description: 'Network error while saving this version. Please try again.',
          tone: 'error',
        });
        return;
      }
    }
    // No extraction id (showcase/demo preview): local-only snapshot, labeled honestly.
    const verNum = `v1.${versions.length}.0`;
    setVersions((prev) => [
      {
        id: `v-${Date.now()}`,
        versionNumber: verNum,
        changeSummary: `Design revision ${versions.length + 1} snapshot`,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setSnapshotSuccess(true);
    toast({ title: `Saved snapshot ${verNum} (local preview only)`, tone: 'info' });
    setTimeout(() => setSnapshotSuccess(false), 2400);
  };

  const exportsBundle = useMemo(
    () => (tab === 'exports' || tab === 'markdown' || tab === 'figma' ? generateDeveloperExports(tokens) : null),
    [tokens, tab]
  );

  const wcagAudit = useMemo(
    () => tokens.wcagAudit ?? buildWcagAudit(tokens.colors),
    [tokens.wcagAudit, tokens.colors]
  );

  const findings = useMemo(
    () =>
      tokens.findings ??
      buildDesignFindings({
        colors: tokens.colors,
        spacing: tokens.layout.spacing,
        radii: tokens.layout.radii,
        typeScale: tokens.fonts.scale,
        baseGridPx: tokens.layout.baseGridPx,
        wcagAudit,
        cssStats: tokens.cssStats,
        motionAudit: tokens.motion.motionAudit,
      }),
    [tokens, wcagAudit]
  );

  const toggleShare = async () => {
    if (!extractionId || !canShare) return;
    setSharingBusy(true);
    try {
      const res = await fetch(`/api/extractions/${extractionId}/share`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublic: !isPublic }),
      });
      if (res.ok) {
        const json = (await res.json()) as { isPublic: boolean };
        setIsPublic(json.isPublic);
        toast({
          title: json.isPublic ? 'Public share link enabled' : 'Public share link disabled',
          tone: 'info',
        });
      }
    } finally {
      setSharingBusy(false);
    }
  };

  const shareUrl = origin && extractionId ? `${origin}/s/${extractionId}` : '';

  const exportMap: Record<ExportFormatKey, { label: string; filename: string; code: string }> | null =
    exportsBundle
      ? {
          tailwindV4: { label: 'Tailwind v4 (@theme)', filename: 'theme.css', code: exportsBundle.tailwindV4Theme },
          tailwindV3: { label: 'tailwind.config.ts', filename: 'tailwind.config.ts', code: exportsBundle.tailwindConfig },
          cssVars: { label: 'CSS Variables', filename: 'tokens.css', code: exportsBundle.cssVariables },
          shadcn: { label: 'shadcn/ui Theme', filename: 'shadcn-theme.css', code: exportsBundle.shadcnTheme },
          styleDict: { label: 'Style Dictionary JSON', filename: 'tokens.json', code: exportsBundle.styleDictionaryJson },
          dtcg: { label: 'W3C DTCG (.json)', filename: 'tokens.dtcg.json', code: exportsBundle.dtcgTokensJson },
          skill: { label: 'Agent SKILL.md', filename: 'SKILL.md', code: exportsBundle.agentSkillMarkdown },
          evidence: { label: 'evidence.json', filename: 'evidence.json', code: exportsBundle.evidenceJson },
        }
      : null;

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      setTab(TABS[nextIdx][0]);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div className="space-y-8 min-w-0 max-w-full overflow-x-clip">
      <div className="flex flex-col gap-5 border-b border-border pb-7 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2 min-w-0">
          <TitleTag className="font-display text-4xl sm:text-5xl leading-tight text-foreground tracking-tight text-balance">
            {tokens.meta.title}
          </TitleTag>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-muted-foreground tabular-nums">
            <a
              href={/^https?:\/\//i.test(tokens.meta.finalUrl) ? tokens.meta.finalUrl : '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-foreground underline transition-colors truncate max-w-xs sm:max-w-md"
            >
              {tokens.meta.finalUrl}
              <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
            </a>
            <span className="w-px h-3 bg-border" />
            <span>{tokens.meta.pagesScanned.length} page(s)</span>
            <span className="w-px h-3 bg-border" />
            <span>{tokens.colors.length} colors</span>
            <span className="w-px h-3 bg-border" />
            <span>{icons.length} SVGs</span>
            <span className="w-px h-3 bg-border" />
            <span className="text-foreground font-medium">
              {wcagAudit.measuredScorePct != null ? `${wcagAudit.measuredScorePct}% AA measured` : `${wcagAudit.scorePct}% AA`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2" data-print-hide>
          <div
            className="inline-flex items-center gap-1 rounded-sm border border-border bg-muted/50 p-0.5"
            role="group"
            aria-label="Result density"
          >
            <button
              type="button"
              aria-pressed={density === 'comfortable'}
              onClick={() => handleDensityChange('comfortable')}
              className={`min-h-6 rounded-sm px-2 py-0.5 font-mono text-[11px] transition-colors cursor-pointer ${
                density === 'comfortable' ? 'bg-card text-foreground font-semibold shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Comfortable
            </button>
            <button
              type="button"
              aria-pressed={density === 'compact'}
              onClick={() => handleDensityChange('compact')}
              className={`min-h-6 rounded-sm px-2 py-0.5 font-mono text-[11px] transition-colors cursor-pointer ${
                density === 'compact' ? 'bg-card text-foreground font-semibold shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Compact
            </button>
          </div>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="size-3.5" aria-hidden="true" />
            Print / PDF
          </Button>
          {onRescan && (
            <Button variant="outline" size="sm" onClick={onRescan} disabled={rescanBusy}>
              <RefreshCw
                className={`size-3.5 ${rescanBusy ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {rescanBusy ? 'Re-scanning…' : 'Re-scan & Diff'}
            </Button>
          )}
          {canShare && extractionId && (
            <>
              <Button variant="outline" size="sm" onClick={toggleShare} disabled={sharingBusy}>
                <Share2 className="size-3.5" aria-hidden="true" />
                {isPublic ? 'Public link: ON' : 'Share public link'}
              </Button>
              {isPublic && shareUrl && (
                <Button variant="outline" size="sm" onClick={() => copyText('share', shareUrl, 'share URL')}>
                  {copiedKey === 'share' ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="size-3.5" aria-hidden="true" />
                  )}
                  Copy share URL
                </Button>
              )}
            </>
          )}
          <Button variant="outline" size="sm" onClick={() => copyText('md', markdown, 'design.md')}>
            {copiedKey === 'md' ? (
              <Check className="size-3.5" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5" aria-hidden="true" />
            )}
            Copy design.md
          </Button>
          <Button size="sm" onClick={() => triggerTextDownload('design.md', markdown, 'text/markdown')}>
            <Download className="size-3.5" aria-hidden="true" />
            design.md
          </Button>
          {extractionId ? (
            <a
              href={`/api/extractions/${extractionId}/bundle`}
              download
              className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-accent px-3 font-mono text-xs font-semibold text-accent-foreground hover:opacity-90 transition-opacity"
            >
              <Download className="size-3.5" aria-hidden="true" />
              Website Bundle (.zip)
            </a>
          ) : (
            <Button
              size="sm"
              onClick={async () => {
                const zipBuffer = await buildWebsiteBundleZip(tokens, icons, markdown);
                const blob = new Blob([new Uint8Array(zipBuffer)], { type: 'application/zip' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${tokens.meta.title.toLowerCase().replace(/[^a-z0-9]/g, '-')}-bundle.zip`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download className="size-3.5" aria-hidden="true" />
              Website Bundle (.zip)
            </Button>
          )}
          {extractionId && icons.length > 0 && (
            <a
              href={`/api/extractions/${extractionId}/icons`}
              className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-border bg-card px-3 font-mono text-xs hover:bg-muted transition-colors"
            >
              <Download className="size-3.5" aria-hidden="true" />
              Icons ({icons.length})
            </a>
          )}
        </div>
      </div>

      {/* Confidence strip: capture tier, visual palette match, measured WCAG pairs, DESIGN.md lint */}
      <div
        role="status"
        className="rounded-sm border border-border bg-muted/40 px-4 py-3 space-y-1.5"
      >
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-foreground">
          <span className="rounded-sm border border-border bg-card px-1.5 py-0.5 uppercase">
            {tokens.meta.captureTier ?? 'rich'} capture
          </span>
          {tokens.visualAudit?.screenshotMatchPct != null ? (
            <span className="rounded-sm border border-border bg-card px-1.5 py-0.5 tabular-nums">
              Palette match {tokens.visualAudit.screenshotMatchPct}%
            </span>
          ) : null}
          {tokens.visualAudit?.textCoveragePct != null ? (
            <span className="rounded-sm border border-border bg-card px-1.5 py-0.5 tabular-nums">
              Text {tokens.visualAudit.textCoveragePct}%
            </span>
          ) : null}
          {tokens.visualAudit?.layoutCoveragePct != null ? (
            <span className="rounded-sm border border-border bg-card px-1.5 py-0.5 tabular-nums">
              Layout {tokens.visualAudit.layoutCoveragePct}%
            </span>
          ) : null}
          <span className="rounded-sm border border-border bg-card px-1.5 py-0.5 tabular-nums">
            {wcagAudit.measuredPairsCount ?? 0} measured · {wcagAudit.estimatedPairsCount ?? 0} estimated pairs
          </span>
          {tokens.designMdLint ? (
            <span className="rounded-sm border border-border bg-card px-1.5 py-0.5 tabular-nums">
              DESIGN.md lint {tokens.designMdLint.score}/100{tokens.designMdLint.passed ? ' · grounded' : ' · review'}
            </span>
          ) : null}
          {tokens.meta.browserEngine ? (
            <span className="text-muted-foreground">{tokens.meta.browserEngine}</span>
          ) : null}
          {tokens.meta.locale ? <span className="text-muted-foreground">{tokens.meta.locale}</span> : null}
          {tokens.meta.evidenceVersion === 2 ? (
            <span className="text-foreground">Evidence v2</span>
          ) : null}
        </div>
        {tokens.meta.warnings?.map((warning) => (
          <p key={warning} className="text-xs text-muted-foreground text-pretty">
            {warning}
          </p>
        ))}
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Extraction views"
        className="sticky top-0 z-30 flex flex-nowrap overflow-x-auto no-scrollbar gap-1 border-b border-border bg-background mb-1 -mx-1 px-1"
      >
        {TABS.map(([key, label], idx) => (
          <button
            key={key}
            id={`${tabGroupId}-tab-${key}`}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={tab === key}
            aria-controls={`${tabGroupId}-panel-${key}`}
            tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
            className={`relative shrink-0 px-3.5 sm:px-4 py-3 font-mono text-[11px] sm:text-xs uppercase transition-colors duration-150 cursor-pointer ${
              tab === key ? 'text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {label}
            {tab === key && (
              <motion.span
                layoutId={`result-tab-${tabGroupId}`}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
              />
            )}
          </button>
        ))}
      </div>

      <motion.div
        key={tab}
        id={`${tabGroupId}-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`${tabGroupId}-tab-${tab}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
      >
        {tab === 'overview' && (
          <ResultOverviewTab
            tokens={tokens}
            icons={icons}
            screenshotUrl={screenshotUrl}
            mobileScreenshotUrl={mobileScreenshotUrl}
            tabletScreenshotUrl={tabletScreenshotUrl}
            density={density}
            copiedKey={copiedKey}
            onCopy={copyText}
            versions={versions}
            snapshotSuccess={snapshotSuccess}
            onCreateSnapshot={createSnapshot}
            sectionHeading={sectionHeading}
            cardHeading={cardHeading}
          />
        )}

        {tab === 'audit' && <ResultAuditTab tokens={tokens} wcagAudit={wcagAudit} findings={findings} />}

        {tab === 'style-guide' && <StyleGuide tokens={tokens} />}

        {tab === 'exports' && (
          <ResultExportsTab
            extractionId={extractionId}
            isPublic={isPublic || Boolean(extractionId?.startsWith('ext_demo_'))}
            tokens={tokens}
            icons={icons}
            markdown={markdown}
            exportMap={exportMap!}
            copiedKey={copiedKey}
            onCopy={copyText}
          />
        )}

        {tab === 'markdown' && (
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
              <span className="font-mono text-xs text-muted-foreground">
                design.md (AI Website Rebuild Spec)
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => copyText('full-md', markdown, 'design.md')}>
                  {copiedKey === 'full-md' ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="size-3.5" aria-hidden="true" />
                  )}
                  {copiedKey === 'full-md' ? 'Copied!' : 'Copy'}
                </Button>
                <Button size="sm" onClick={() => triggerTextDownload('design.md', markdown, 'text/markdown')}>
                  <Download className="size-3.5" aria-hidden="true" />
                  Download design.md
                </Button>
              </div>
            </div>
            <pre className="overflow-x-auto whitespace-pre-wrap text-xs font-mono leading-relaxed text-foreground max-h-[600px] rounded-sm bg-muted/35 p-3">
              {markdown}
            </pre>
          </Card>
        )}

        {tab === 'figma' && <ResultFigmaTab figma={figma} copiedKey={copiedKey} onCopy={copyText} />}
      </motion.div>
    </div>
  );
}
