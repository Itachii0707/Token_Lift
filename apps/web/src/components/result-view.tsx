'use client';

import {
  buildDesignFindings,
  buildWcagAudit,
  buildWebsiteBundleZip,
  generateDeveloperExports,
  generatePageSpecMarkdown,
  type ComponentLibrary,
  type ComponentVariant,
  type FigmaPayload,
  type SvgIcon,
  type TokensPayload,
} from '@tokenlift/extractor/browser';
import { Check, Copy, Download, ExternalLink, Share2 } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useMemo, useState } from 'react';
import { triggerTextDownload } from '@/lib/download';
import { StyleGuide } from './style-guide';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card } from './ui/card';

type ResultTab = 'overview' | 'audit' | 'style-guide' | 'exports' | 'markdown' | 'figma';

export interface ResultViewProps {
  extractionId?: string;
  tokens: TokensPayload;
  markdown: string;
  figma: FigmaPayload;
  icons: SvgIcon[];
  screenshotUrl?: string | null;
  isPublic?: boolean;
  canShare?: boolean;
}

export function ResultView({
  extractionId,
  tokens,
  markdown,
  figma,
  icons,
  screenshotUrl,
  isPublic: initialPublic = false,
  canShare = false,
}: ResultViewProps) {
  const [tab, setTab] = useState<ResultTab>('overview');
  const tabGroupId = useId();
  const prefersReducedMotion = useReducedMotion();
  const [selectedPage, setSelectedPage] = useState<string>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(initialPublic);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [versions, setVersions] = useState<Array<{ id: string; versionNumber: string; changeSummary: string; createdAt: string }>>([
    {
      id: 'v-initial',
      versionNumber: 'v1.0.0',
      changeSummary: 'Canonical multi-page baseline extraction',
      createdAt: tokens.meta.extractedAt,
    },
  ]);
  const [snapshotSuccess, setSnapshotSuccess] = useState(false);
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    if (!extractionId) return;
    let cancelled = false;
    fetch(`/api/extractions/${extractionId}/versions`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { versions?: Array<{ id: string; version_number: string; change_summary: string; created_at: string }> } | null) => {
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
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [extractionId]);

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
          const json = (await res.json()) as { id: string; version_number: string; change_summary: string; created_at: string };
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
          setTimeout(() => setSnapshotSuccess(false), 2400);
          return;
        }
      } catch {
        // fallback
      }
    }
    const newVer = {
      id: `v-${Date.now()}`,
      versionNumber: `v1.${versions.length}.0`,
      changeSummary: `Design revision ${versions.length + 1} snapshot`,
      createdAt: new Date().toISOString(),
    };
    setVersions((prev) => [newVer, ...prev]);
    setSnapshotSuccess(true);
    setTimeout(() => setSnapshotSuccess(false), 2400);
  };

  const hasPageAttribution = useMemo(
    () =>
      tokens.colors.some((c) => c.sourcePage || (c.sourcePages?.length ?? 0) > 0) ||
      tokens.fonts.scale.some((t) => t.sourcePage || (t.sourcePages?.length ?? 0) > 0) ||
      tokens.components.some((b) => b.sourcePage || (b.sourcePages?.length ?? 0) > 0),
    [tokens]
  );

  const matchesSelectedPage = (item: { sourcePage?: string; sourcePages?: string[] }) => {
    if (selectedPage === 'all' || !hasPageAttribution) return true;
    if (item.sourcePages && item.sourcePages.length > 0) {
      return item.sourcePages.includes(selectedPage);
    }
    return item.sourcePage === selectedPage;
  };

  const formatPageLabel = (pageUrl: string) => {
    try {
      const u = new URL(pageUrl);
      return u.pathname === '/' ? '/' : u.pathname.replace(/\/$/, '');
    } catch {
      return pageUrl;
    }
  };

  const filteredColors = useMemo(() => tokens.colors.filter(matchesSelectedPage), [tokens.colors, selectedPage, hasPageAttribution]);
  const filteredTypeScale = useMemo(() => tokens.fonts.scale.filter(matchesSelectedPage), [tokens.fonts.scale, selectedPage, hasPageAttribution]);
  const filteredSpacing = useMemo(() => tokens.layout.spacing.filter(matchesSelectedPage), [tokens.layout.spacing, selectedPage, hasPageAttribution]);
  const filteredRadii = useMemo(() => tokens.layout.radii.filter(matchesSelectedPage), [tokens.layout.radii, selectedPage, hasPageAttribution]);
  const filteredComponents = useMemo(() => tokens.components.filter(matchesSelectedPage), [tokens.components, selectedPage, hasPageAttribution]);

  const filteredLibrary = useMemo(() => {
    const list = tokens.componentLibrary ?? [];
    if (selectedPage === 'all' || !hasPageAttribution) return list;
    return list.filter(
      (lib) =>
        lib.pages.includes(selectedPage) ||
        (lib.canonical.sourcePages && lib.canonical.sourcePages.includes(selectedPage)) ||
        lib.variants.some((v) => v.pageUrl === selectedPage)
    );
  }, [tokens.componentLibrary, selectedPage, hasPageAttribution]);

  const exportsBundle = useMemo(() => generateDeveloperExports(tokens), [tokens]);
  const [exportFormat, setExportFormat] = useState<
    'tailwindV4' | 'tailwindV3' | 'cssVars' | 'shadcn' | 'styleDict' | 'dtcg' | 'skill' | 'evidence'
  >('tailwindV4');
  const [svgBg, setSvgBg] = useState<'checker' | 'light' | 'dark'>('checker');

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

  const copyText = async (key: string, value: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(value);
      }
    } catch {
      // ignore clipboard write permission restrictions in headless/sandboxed browsers
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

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
      }
    } finally {
      setSharingBusy(false);
    }
  };

  const shareUrl = origin && extractionId ? `${origin}/s/${extractionId}` : '';

  const exportMap = {
    tailwindV4: { label: 'Tailwind v4 (@theme)', filename: 'theme.css', code: exportsBundle.tailwindV4Theme },
    tailwindV3: { label: 'tailwind.config.ts', filename: 'tailwind.config.ts', code: exportsBundle.tailwindConfig },
    cssVars: { label: 'CSS Variables', filename: 'tokens.css', code: exportsBundle.cssVariables },
    shadcn: { label: 'shadcn/ui Theme', filename: 'shadcn-theme.css', code: exportsBundle.shadcnTheme },
    styleDict: { label: 'Style Dictionary JSON', filename: 'tokens.json', code: exportsBundle.styleDictionaryJson },
    dtcg: { label: 'W3C DTCG (.json)', filename: 'tokens.dtcg.json', code: exportsBundle.dtcgTokensJson },
    skill: { label: 'Agent SKILL.md', filename: 'SKILL.md', code: exportsBundle.agentSkillMarkdown },
    evidence: { label: 'evidence.json', filename: 'evidence.json', code: exportsBundle.evidenceJson },
  };

  return (
  <div className="space-y-8 min-w-0 max-w-full overflow-x-clip">
    {/* Header action bar */}
    <div className="flex flex-col gap-5 border-b border-border pb-7 md:flex-row md:items-end md:justify-between">
      <div className="space-y-2">
        <h1 className="font-display text-5xl leading-tight text-foreground tracking-tight text-balance">{tokens.meta.title}</h1>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-muted-foreground">
          <a
            href={tokens.meta.finalUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-foreground underline transition-colors"
          >
            {tokens.meta.finalUrl}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <span className="w-px h-3 bg-border mx-1" />
          <span>{tokens.meta.pagesScanned.length} page(s)</span>
          <span className="w-px h-3 bg-border mx-1" />
          <span>{tokens.colors.length} colors</span>
          <span className="w-px h-3 bg-border mx-1" />
          <span>{icons.length} SVGs</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canShare && extractionId && (
          <>
            <Button variant="outline" size="sm" onClick={toggleShare} disabled={sharingBusy}>
              <Share2 className="h-3.5 w-3.5" />
              {isPublic ? 'Public link: ON' : 'Share public link'}
            </Button>
            {isPublic && shareUrl && (
              <Button variant="outline" size="sm" onClick={() => copyText('share', shareUrl)}>
                {copiedKey === 'share' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copy share URL
              </Button>
            )}
          </>
        )}
        <Button variant="outline" size="sm" onClick={() => copyText('md', markdown)}>
          {copiedKey === 'md' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          Copy design.md
        </Button>
        <Button size="sm" onClick={() => triggerTextDownload('design.md', markdown, 'text/markdown')}>
          <Download className="h-3.5 w-3.5" />
          design.md
        </Button>
        {extractionId ? (
          <a
            href={`/api/extractions/${extractionId}/bundle`}
            download
            className="inline-flex h-9 items-center gap-1.5 rounded-sm bg-accent px-3 font-mono text-xs font-semibold text-accent-foreground hover:opacity-90 transition-opacity"
          >
            <Download className="h-3.5 w-3.5" />
            Website Bundle (.zip)
          </a>
        ) : (
          <Button
            size="sm"
            className="bg-accent text-accent-foreground hover:opacity-90"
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
            <Download className="h-3.5 w-3.5" />
            Website Bundle (.zip)
          </Button>
        )}
        {extractionId && icons.length > 0 && (
          <a
            href={`/api/extractions/${extractionId}/icons`}
            className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-border bg-card px-3 font-mono text-xs hover:bg-muted transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Icons ({icons.length})
          </a>
        )}
      </div>
    </div>

      {/* Navigation Tabs — smooth scrollable strip on mobile & tablet */}
      <div role="tablist" aria-label="Extraction views" className="flex flex-nowrap overflow-x-auto no-scrollbar gap-1 border-b border-border mb-1 -mx-1 px-1">
        {(
          [
            ['overview', 'Overview'],
            ['audit', 'Telemetry & Audit'],
            ['style-guide', 'Style guide'],
            ['exports', 'Exports'],
            ['markdown', 'design.md'],
            ['figma', 'Figma'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`relative shrink-0 px-3.5 sm:px-4 py-3 font-mono text-[11px] sm:text-xs uppercase tracking-[0.12em] sm:tracking-[0.15em] transition-colors duration-150 cursor-pointer hover:-translate-y-px ${
              tab === key
                ? 'text-foreground font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {label}
            {tab === key && (
              <motion.span
                layoutId={`result-tab-${tabGroupId}`}
                transition={
                  prefersReducedMotion ? { duration: 0 } : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }
                }
                className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
              />
            )}
          </button>
        ))}
      </div>

      <motion.div
        key={tab}
        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      >

      {/* Tab 1: Overview */}
      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="p-7 lg:col-span-2 space-y-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">Design Philosophy</p>
                <Badge variant="muted">{tokens.synthesis.source}</Badge>
              </div>
              <p className="text-lg leading-relaxed text-foreground">{tokens.synthesis.designPhilosophy}</p>
              <div className="flex flex-wrap gap-2">
                {tokens.synthesis.keywords.map((kw) => (
                  <Badge key={kw} variant="default">
                    {kw}
                  </Badge>
                ))}
              </div>
            </Card>

            <Card className="p-6 space-y-4 shadow-sm">
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">Pages Scanned</p>
              <ul className="space-y-2 font-mono text-xs text-muted-foreground">
                {tokens.meta.pagesScanned.map((p) => (
                  <li key={p} className="truncate">
                    {p}
                  </li>
                ))}
              </ul>
              <div className="pt-3 border-t border-border text-xs font-mono text-muted-foreground">
                Base grid: {tokens.layout.baseGridPx}px · Stylesheets: {tokens.meta.stylesheetsLoaded}
              </div>
            </Card>
          </div>

          {(screenshotUrl || tokens.vision) && (
            <div className="grid gap-6 lg:grid-cols-2">
              {screenshotUrl && (
                <Card className="p-4 space-y-2 shadow-sm">
                  <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">Captured Viewport</p>
                  <img
                    src={screenshotUrl}
                    alt={`Screenshot of ${tokens.meta.title}`}
                    className="w-full rounded-sm border border-border object-cover shadow-sm"
                  />
                </Card>
              )}
              {tokens.vision && (
                <Card className="p-6 space-y-4 shadow-sm">
                  <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
                    What the AI sees in the screenshot
                  </p>
                  <div className="space-y-3 text-sm">
                    <p>
                      <strong className="font-mono text-xs uppercase text-muted-foreground">Layout: </strong>
                      {tokens.vision.layoutSummary}
                    </p>
                    <p>
                      <strong className="font-mono text-xs uppercase text-muted-foreground">Visual Style: </strong>
                      {tokens.vision.visualStyle}
                    </p>
                    <p>
                      <strong className="font-mono text-xs uppercase text-muted-foreground">Imagery: </strong>
                      {tokens.vision.imageryAndIllustration}
                    </p>
                  </div>
                  <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1.5">
                    {tokens.vision.rebuildTips.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          )}

          {/* Per-Page Token Filter */}
          {hasPageAttribution && tokens.meta.pagesScanned.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 rounded-sm border border-border bg-card px-4 py-3 shadow-sm">
              <span className="font-mono text-xs uppercase tracking-[0.16em] text-accent mr-1">
                Filter by page
              </span>
              <button
                type="button"
                aria-pressed={selectedPage === 'all'}
                onClick={() => setSelectedPage('all')}
                className={`rounded-sm border px-3 py-1.5 font-mono text-xs transition-all cursor-pointer ${
                  selectedPage === 'all'
                    ? 'border-accent bg-accent text-accent-foreground font-semibold shadow-sm'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
              >
                All pages ({tokens.meta.pagesScanned.length})
              </button>
              {tokens.meta.pagesScanned.map((pageUrl) => (
                <button
                  key={pageUrl}
                  type="button"
                  title={pageUrl}
                  aria-pressed={selectedPage === pageUrl}
                  onClick={() => setSelectedPage(pageUrl)}
                  className={`rounded-sm border px-3 py-1.5 font-mono text-xs transition-all cursor-pointer ${
                    selectedPage === pageUrl
                      ? 'border-accent bg-accent text-accent-foreground font-semibold shadow-sm'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50'
                  }`}
                >
                  {formatPageLabel(pageUrl)}
                </button>
              ))}
            </div>
          )}

          {/* Color Palette */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
                Color Palette (click swatch to copy HEX)
              </p>
              {selectedPage !== 'all' && (
                <span className="font-mono text-xs text-muted-foreground">
                  {filteredColors.length} on {formatPageLabel(selectedPage)}
                </span>
              )}
            </div>
            <div className="grid gap-px bg-border border border-border sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {filteredColors.map((c, idx) => {
                const pageBadge = c.sourcePages?.length
                  ? c.sourcePages.length > 1
                    ? `${formatPageLabel(c.sourcePages[0])} +${c.sourcePages.length - 1}`
                    : formatPageLabel(c.sourcePages[0])
                  : c.sourcePage
                    ? formatPageLabel(c.sourcePage)
                    : null;
                return (
                  <button
                    key={`${c.hex}-${idx}`}
                    type="button"
                    onClick={() => copyText(`color-${idx}`, c.hex)}
                    className="bg-card p-4 text-left hover:bg-muted transition-all cursor-pointer space-y-2 shadow-sm min-w-0 overflow-hidden"
                  >
                    <div className="h-12 w-full rounded-sm border border-border shadow-sm" style={{ backgroundColor: c.hex }} />
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-foreground">{c.role}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {copiedKey === `color-${idx}` ? 'Copied!' : c.hex}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-[11px] text-muted-foreground truncate">{c.oklch}</p>
                      {pageBadge && (
                        <span className="font-mono text-[10px] text-muted-foreground shrink-0">{pageBadge}</span>
                      )}
                    </div>
                    {c.provenance && (
                      <div className="pt-1 border-t border-border/50 text-[10px] font-mono text-muted-foreground truncate">
                        <span>Intro: {formatPageLabel(c.provenance.introducedOn)}</span>
                        {c.provenance.inheritedBy.length > 0 && (
                          <span className="text-accent ml-1">· +{c.provenance.inheritedBy.length} inh.</span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Typography & Spacing */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-6 space-y-4 shadow-sm">
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">Typography Scale</p>
              <div className="space-y-1.5">
                {filteredTypeScale.map((t, i) => (
                  <div
                    key={`${t.role}-${i}`}
                    className="group font-hover-row flex items-baseline justify-between gap-3 border-b border-border py-2 px-2.5 -mx-1.5 rounded-sm text-xs font-mono hover:bg-muted/45"
                  >
                    <span className="font-semibold text-foreground font-hover-glide">
                      {t.role}
                    </span>
                    <span className="text-muted-foreground truncate tabular-nums transition-all duration-200 ease-out group-hover:text-foreground">
                      {t.fontFamily.split(',')[0]} · {t.fontSizePx}px
                      {t.mobileFontSizePx ? ` (${t.mobileFontSizePx}px mob)` : ''} · {t.fontWeight}
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-6 space-y-4 shadow-sm">
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
                Spacing, Radii &amp; Motion
              </p>
              <div className="space-y-3 text-xs font-mono">
                <div>
                  <span className="text-muted-foreground">Spacing grid: </span>
                  <span>{filteredSpacing.map((s) => `${s.px}px`).join(', ') || 'inherited'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Radii: </span>
                  <span>{filteredRadii.map((r) => r.value).join(', ') || '0px'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Easings: </span>
                  <span>{tokens.motion.easings.map((e) => e.value).join(', ') || 'standard ease'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Durations: </span>
                  <span className="tabular-nums">{tokens.motion.durations.map((d) => d.value).join(', ') || '180ms'}</span>
                </div>
                <div className="rounded-sm border border-border bg-muted/35 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Primary Easing Curve</span>
                    <span className="text-foreground truncate max-w-44">{tokens.motion.easings[0]?.value ?? 'cubic-bezier(0.16, 1, 0.3, 1)'}</span>
                  </div>
                  <svg viewBox="0 0 140 44" className="w-full h-10 overflow-visible" aria-hidden="true">
                    <line x1="6" y1="38" x2="134" y2="38" stroke="currentColor" strokeOpacity="0.16" strokeDasharray="2 2" />
                    <path d="M 6 38 C 30 6, 48 6, 134 6" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
                    <circle cx="6" cy="38" r="2.5" fill="var(--foreground)" />
                    <circle cx="134" cy="6" r="2.5" fill="var(--accent)" />
                  </svg>
                </div>
                {tokens.motion.interactions.length > 0 && (
                  <div className="pt-3 border-t border-border space-y-1.5">
                    <p className="text-accent uppercase tracking-wider">Captured State Deltas</p>
                    {tokens.motion.interactions.slice(0, 4).map((delta, i) => (
                      <p key={i} className="text-muted-foreground">
                        {delta.elementType}:{delta.trigger} →{' '}
                        {delta.changes.map((ch) => `${ch.property}: ${ch.after}`).join('; ')}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Deep Motion: Top Bar, Bottom Bar, Text Motion & Component Animations */}
          {((tokens.motion.bars && tokens.motion.bars.length > 0) ||
            (tokens.motion.textMotion && tokens.motion.textMotion.length > 0) ||
            (tokens.motion.componentAnimations && tokens.motion.componentAnimations.length > 0) ||
            (tokens.motion.detectedLibraries && tokens.motion.detectedLibraries.length > 0)) && (
            <div className="grid gap-6 lg:grid-cols-2">
              {tokens.motion.bars && tokens.motion.bars.length > 0 && (
                <Card className="p-6 space-y-4 shadow-sm min-w-0">
                  <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
                    Top Bar &amp; Bottom Bar Transitions
                  </p>
                  <div className="space-y-3">
                    {tokens.motion.bars.map((bar, idx) => (
                      <div key={`${bar.region}-${idx}`} className="border-b border-border last:border-0 pb-3 last:pb-0 space-y-1.5 text-xs font-mono">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-foreground uppercase">
                            {bar.region === 'top-bar' ? 'Top Bar' : 'Bottom Bar'} ({bar.selector})
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Badge variant="default">{bar.scrollBehavior}</Badge>
                            <Badge variant="muted">{bar.position} · {bar.heightPx}px</Badge>
                          </div>
                        </div>
                        {bar.transition && (
                          <p className="text-muted-foreground truncate">Transition: {bar.transition}</p>
                        )}
                        {bar.backdropFilter && (
                          <p className="text-muted-foreground truncate">Backdrop: {bar.backdropFilter}</p>
                        )}
                        {bar.itemHoverTransitions.length > 0 && (
                          <p className="text-muted-foreground truncate">
                            Nav/Link hover: {bar.itemHoverTransitions[0]}
                          </p>
                        )}
                        {bar.notes.map((n, ni) => (
                          <p key={ni} className="text-foreground/80">{n}</p>
                        ))}
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {((tokens.motion.textMotion && tokens.motion.textMotion.length > 0) ||
                (tokens.fonts.fontDescriptors && tokens.fonts.fontDescriptors.length > 0)) && (
                <Card className="p-6 space-y-4 shadow-sm min-w-0">
                  <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
                    Font, Word &amp; Heading Motion
                  </p>
                  {tokens.fonts.fontDescriptors && tokens.fonts.fontDescriptors.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {tokens.fonts.fontDescriptors.slice(0, 6).map((fd, i) => (
                        <Badge key={i} variant={fd.isVariable ? 'default' : 'muted'}>
                          {fd.family} {fd.weight || '400'}{fd.isVariable ? ' (Var)' : ''}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {tokens.motion.textMotion && tokens.motion.textMotion.length > 0 && (
                    <div className="space-y-2 text-xs font-mono">
                      {tokens.motion.textMotion.slice(0, 6).map((tm, idx) => (
                        <div key={idx} className="flex flex-col gap-0.5 border-b border-border/60 last:border-0 pb-2 last:pb-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">&lt;{tm.role}&gt; · {tm.effectType}</span>
                            <span className="text-muted-foreground truncate max-w-44">{tm.properties.join(', ')}</span>
                          </div>
                          <p className="text-muted-foreground truncate">&ldquo;{tm.sampleText}&rdquo;</p>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}

              {((tokens.motion.componentAnimations && tokens.motion.componentAnimations.length > 0) ||
                (tokens.motion.detectedLibraries && tokens.motion.detectedLibraries.length > 0)) && (
                <Card className="p-6 space-y-4 shadow-sm min-w-0 lg:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
                      Active Component Animations &amp; Engine Audit
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(tokens.motion.detectedLibraries ?? []).map((lib) => (
                        <Badge key={lib} variant="accent">{lib}</Badge>
                      ))}
                      {tokens.motion.motionAudit && (
                        <Badge variant="muted">
                          {tokens.motion.motionAudit.compositorOnlyCount} compositor-safe · {tokens.motion.motionAudit.layoutTriggeringCount} layout
                        </Badge>
                      )}
                    </div>
                  </div>
                  {tokens.motion.componentAnimations && tokens.motion.componentAnimations.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left font-mono text-xs">
                        <thead>
                          <tr className="border-b border-border text-muted-foreground">
                            <th className="pb-2 font-normal">Region</th>
                            <th className="pb-2 font-normal">Animation</th>
                            <th className="pb-2 font-normal">Engine</th>
                            <th className="pb-2 font-normal">Timing</th>
                            <th className="pb-2 font-normal">Properties</th>
                            <th className="pb-2 font-normal">Perf</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {tokens.motion.componentAnimations.slice(0, 10).map((ca, idx) => (
                            <tr key={idx}>
                              <td className="py-2 font-semibold text-foreground">{ca.componentKind}</td>
                              <td className="py-2 text-foreground">{ca.animationName}</td>
                              <td className="py-2 text-muted-foreground">{ca.engine}</td>
                              <td className="py-2 text-muted-foreground">{ca.durationMs}ms · {ca.iterations}</td>
                              <td className="py-2 text-muted-foreground">{ca.animatedProperties.join(', ') || '—'}</td>
                              <td className="py-2">
                                <Badge variant={ca.compositorSafe ? 'success' : 'muted'}>
                                  {ca.compositorSafe ? 'GPU Safe' : 'Layout'}
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              )}
            </div>
          )}

          {/* Extracted SVG Icons & Vector Assets */}
          {icons.length > 0 && (
            <Card className="p-6 space-y-4 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
                    Extracted SVG Icons ({icons.length})
                  </p>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    Click any icon to copy clean SVG
                  </span>
                </div>
                <div className="inline-flex items-center gap-1 rounded-sm border border-border bg-muted/50 p-0.5" role="group" aria-label="SVG preview surface">
                  {(['checker', 'light', 'dark'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setSvgBg(mode)}
                      aria-pressed={svgBg === mode}
                      className={`px-2 py-1 rounded-sm font-mono text-[10px] uppercase transition-colors cursor-pointer ${
                        svgBg === mode
                          ? 'bg-card text-foreground shadow-xs font-semibold'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-9 lg:grid-cols-12 gap-2">
                {icons.slice(0, 24).map((icon, idx) => {
                  const safeSvg = !/<script|on\w+=/i.test(icon.svg) ? icon.svg : '';
                  if (!safeSvg) return null;
                  const cellSurface =
                    svgBg === 'dark'
                      ? 'bg-[#141413] text-zinc-100 hover:bg-[#1f1f1d]'
                      : svgBg === 'light'
                        ? 'bg-white text-zinc-900 hover:bg-zinc-50'
                        : 'checker-surface text-foreground hover:bg-muted/50';
                  return (
                    <button
                      key={`${icon.id}-${idx}`}
                      type="button"
                      title={icon.name}
                      onClick={() => copyText(`svg-${idx}`, safeSvg)}
                      className={`group relative flex flex-col items-center justify-center gap-1.5 rounded-sm border border-border p-2.5 h-16 transition-all duration-150 ease-out hover:-translate-y-0.5 hover:border-accent/60 cursor-pointer ${cellSurface}`}
                    >
                      <span
                        className="flex size-6 items-center justify-center [&>svg]:size-5 [&>svg]:max-w-full [&>svg]:max-h-full"
                        dangerouslySetInnerHTML={{ __html: safeSvg }}
                      />
                      <span className={`w-full truncate text-center font-mono text-[9px] ${svgBg === 'dark' ? 'text-zinc-300' : 'text-muted-foreground'}`}>
                        {copiedKey === `svg-${idx}` ? 'Copied!' : icon.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Responsive Breakpoint Mapping (Desktop vs Mobile) */}
          <Card className="p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
                Responsive Breakpoint Mapping
              </p>
              <span className="font-mono text-xs text-muted-foreground">
                Desktop (1440px) vs Mobile (390px)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="pb-2 font-normal">Role</th>
                    <th className="pb-2 font-normal">Desktop Size</th>
                    <th className="pb-2 font-normal">Mobile Override</th>
                    <th className="pb-2 font-normal">Scale Delta</th>
                    <th className="pb-2 font-normal">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {tokens.fonts.scale.map((t) => {
                    const hasMobile = t.mobileFontSizePx && t.mobileFontSizePx !== t.fontSizePx;
                    const delta = hasMobile
                      ? `${Math.round(((t.mobileFontSizePx! - t.fontSizePx) / t.fontSizePx) * 100)}%`
                      : '0%';
                    return (
                      <tr key={t.role} className="py-2">
                        <td className="py-2 font-semibold text-foreground">{t.role}</td>
                        <td className="py-2 text-foreground">{t.fontSizePx}px</td>
                        <td className="py-2 text-foreground">{t.mobileFontSizePx ? `${t.mobileFontSizePx}px` : '—'}</td>
                        <td className="py-2 text-muted-foreground">{delta}</td>
                        <td className="py-2">
                          <Badge variant={hasMobile ? 'default' : 'muted'}>
                            {hasMobile ? 'Responsive' : 'Fixed'}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Page Hierarchy & Templates */}
          {tokens.pageSpecs && tokens.pageSpecs.length > 0 && (
            <Card className="p-6 space-y-4 shadow-sm min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">
                  Page Hierarchy &amp; Template Specs
                </p>
                <span className="font-mono text-xs text-muted-foreground">
                  {tokens.pageSpecs.length} template spec(s)
                </span>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                {tokens.pageSpecs.map((spec) => (
                  <div key={spec.url} className="rounded-sm border border-border bg-card p-4 space-y-2 min-w-0 overflow-hidden">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs uppercase font-semibold text-foreground">
                        {spec.type}
                      </span>
                      <Badge variant="muted">{spec.type}</Badge>
                    </div>
                    <p className="font-mono text-[11px] text-muted-foreground truncate" title={spec.url}>
                      {formatPageLabel(spec.url)}
                    </p>
                    <div className="text-xs font-mono text-muted-foreground space-y-0.5 pt-1 border-t border-border">
                      <p>
                        Colors: {spec.tokensCount.colors} · Type: {spec.tokensCount.typography}
                      </p>
                      <p>Components: {spec.tokensCount.components}</p>
                      {spec.uniqueTokens.length > 0 && (
                        <p className="text-accent text-[11px] truncate">
                          Unique: {spec.uniqueTokens.join(', ')}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Component Library & Blueprints */}
          <section className="space-y-3" aria-label="Component library and blueprints">
            <div className="flex items-center justify-between">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
                {filteredLibrary.length > 0 ? 'Consolidated Component Library' : 'Component Blueprints'}
              </p>
              {filteredLibrary.length > 0 && (
                <span className="font-mono text-xs text-muted-foreground">
                  {filteredLibrary.length} component(s) across {tokens.meta.pagesScanned.length} page(s)
                </span>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {filteredLibrary.length > 0
                ? filteredLibrary.map((lib) => {
                    const bp = lib.canonical;
                    return (
                      <Card key={lib.id} className="p-5 space-y-3 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-2xl text-foreground">{lib.name}</h3>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {lib.usageCount} inst. · {lib.pages.length} pg
                            </span>
                            <Badge variant="muted">{lib.kind}</Badge>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <p className="font-mono text-xs text-muted-foreground">{bp.layout}</p>
                          <p className="text-sm text-foreground">{bp.anatomy.join(' → ')}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">{bp.responsiveNotes}</p>
                        </div>

                        {lib.variants.length > 0 && (
                          <div className="rounded-sm border border-border/80 bg-background/50 p-3 space-y-2">
                            <div className="flex items-center justify-between text-xs font-mono">
                              <span className="text-accent uppercase tracking-wider">
                                Cross-Page Variants ({lib.variants.length})
                              </span>
                            </div>
                            <div className="space-y-2">
                              {lib.variants.map((v) => (
                                <div key={v.id} className="text-xs space-y-1 border-t border-border/40 pt-1.5 first:border-0 first:pt-0">
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono font-medium text-foreground">
                                      {formatPageLabel(v.pageUrl)}
                                    </span>
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                      {v.layout}
                                    </span>
                                  </div>
                                  <ul className="list-disc pl-4 text-[11px] text-muted-foreground">
                                    {v.differences.map((diff, dIdx) => (
                                      <li key={dIdx}>{diff}</li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </Card>
                    );
                  })
                : filteredComponents.map((bp) => (
                    <Card key={bp.id} className="p-5 space-y-2 shadow-sm">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-2xl text-foreground">{bp.name}</h3>
                        <div className="flex items-center gap-1.5">
                          {bp.sourcePage && (
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {formatPageLabel(bp.sourcePage)}
                            </span>
                          )}
                          <Badge variant="muted">{bp.kind}</Badge>
                        </div>
                      </div>
                      <p className="font-mono text-xs text-muted-foreground">{bp.layout}</p>
                      <p className="text-sm text-foreground">{bp.anatomy.join(' → ')}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{bp.responsiveNotes}</p>
                    </Card>
                  ))}
            </div>
          </section>

          {/* Cross-Page Design System Drift */}
          {(tokens.synthesis.drift !== undefined || tokens.meta.pagesScanned.length > 1) && (
            <section className="space-y-3" aria-label="Cross-page design system drift">
              <div className="flex items-center justify-between">
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
                  Cross-Page Design Drift
                </p>
                <span className="font-mono text-xs text-muted-foreground">
                  {(tokens.synthesis.drift ?? []).length} issue(s) across {tokens.meta.pagesScanned.length} page(s)
                </span>
              </div>

              {(tokens.synthesis.drift ?? []).length === 0 ? (
                <Card className="p-5 shadow-sm">
                  <p className="font-mono text-xs text-muted-foreground">
                    Consistent across all {tokens.meta.pagesScanned.length} scanned pages — no token or component drift detected.
                  </p>
                </Card>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {(tokens.synthesis.drift ?? []).map((item, idx) => (
                    <Card key={`${item.tokenType}-${item.tokenName}-${idx}`} className="p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant={item.severity === 'high' ? 'accent' : item.severity === 'medium' ? 'default' : 'muted'}>
                            {item.severity}
                          </Badge>
                          <span className="font-mono text-xs uppercase text-muted-foreground">{item.tokenType}</span>
                        </div>
                        <span className="font-mono text-xs font-semibold text-foreground">{item.tokenName}</span>
                      </div>

                      <div className="space-y-1 border-y border-border py-2 font-mono text-xs">
                        {item.pages.map((p) => (
                          <div key={`${p.url}-${p.value}`} className="flex items-center justify-between gap-3">
                            <span className="truncate text-muted-foreground" title={p.url}>
                              {formatPageLabel(p.url)}
                            </span>
                            <span className="shrink-0 text-foreground">{p.value}</span>
                          </div>
                        ))}
                      </div>

                      <p className="text-xs leading-relaxed text-muted-foreground">{item.recommendation}</p>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Design System Version Snapshots (Phase 8) */}
          <section className="space-y-3" aria-label="Design system version history">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
                  Design System Version Snapshots
                </p>
                <p className="text-xs text-muted-foreground">
                  Track design system evolution and store point-in-time spec revisions
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={createSnapshot}>
                {snapshotSuccess ? <Check className="h-3.5 w-3.5" /> : null}
                {snapshotSuccess ? 'Snapshot created!' : 'Create snapshot (v1.x)'}
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              {versions.map((ver) => (
                <Card key={ver.id} className="p-4 space-y-1.5 border border-border bg-card shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {ver.versionNumber}
                    </span>
                    <Badge variant="muted">Saved</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{ver.changeSummary}</p>
                  <p className="font-mono text-[10px] text-muted-foreground/70" suppressHydrationWarning>
                    {ver.createdAt.slice(0, 10)}
                  </p>
                </Card>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Telemetry & WCAG Audit (Dembrandt + Project Wallace) */}
      {tab === 'audit' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="p-6 space-y-4 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-3xl text-foreground">WCAG 2.2 Contrast Audit</h2>
                  <p className="text-xs text-muted-foreground">
                    Automated foreground/surface ratio verification across extracted semantic roles
                  </p>
                </div>
                <Badge variant={wcagAudit.scorePct >= 80 ? 'success' : 'accent'}>
                  {wcagAudit.scorePct}% AA Passed ({wcagAudit.passedCount}/{wcagAudit.totalChecked})
                </Badge>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="pb-2 font-normal">Pair</th>
                      <th className="pb-2 font-normal">Swatches</th>
                      <th className="pb-2 font-normal">Ratio</th>
                      <th className="pb-2 font-normal">WCAG AA</th>
                      <th className="pb-2 font-normal">AAA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {wcagAudit.pairs.map((pair) => (
                      <tr key={pair.id} className="font-hover-row hover:bg-muted/35">
                        <td className="py-2.5 pl-2 font-medium text-foreground">{pair.pairLabel}</td>
                        <td className="py-2.5">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="inline-block size-4 rounded-sm border border-border"
                              style={{ backgroundColor: pair.foregroundHex }}
                              title={pair.foregroundHex}
                            />
                            <span className="text-muted-foreground">/</span>
                            <span
                              className="inline-block size-4 rounded-sm border border-border"
                              style={{ backgroundColor: pair.backgroundHex }}
                              title={pair.backgroundHex}
                            />
                          </span>
                        </td>
                        <td className="py-2.5 text-foreground font-semibold">{pair.ratio}:1</td>
                        <td className="py-2.5">
                          <Badge variant={pair.aaNormal ? 'success' : 'accent'}>
                            {pair.aaNormal ? 'AA Pass' : 'Below AA'}
                          </Badge>
                        </td>
                        <td className="py-2.5">
                          <Badge variant={pair.aaaNormal ? 'success' : 'muted'}>
                            {pair.aaaNormal ? 'AAA Pass' : '—'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="p-6 space-y-4">
              <h2 className="font-display text-3xl text-foreground">CSS Telemetry</h2>
              <div className="grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                <div className="rounded-sm border border-border bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">Stylesheets</p>
                  <p className="text-lg font-semibold text-foreground">
                    {tokens.cssStats?.totalStylesheets ?? tokens.meta.stylesheetsLoaded}
                  </p>
                </div>
                <div className="rounded-sm border border-border bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">CSS Rules</p>
                  <p className="text-lg font-semibold text-foreground">
                    {tokens.cssStats?.totalRules ?? '—'}
                  </p>
                </div>
                <div className="rounded-sm border border-border bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">Declarations</p>
                  <p className="text-lg font-semibold text-foreground">
                    {tokens.cssStats?.totalDeclarations ?? '—'}
                  </p>
                </div>
                <div className="rounded-sm border border-border bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">!important</p>
                  <p className="text-lg font-semibold text-foreground">
                    {tokens.cssStats?.importantCount ?? 0}
                  </p>
                </div>
                <div className="rounded-sm border border-border bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">CSS Variables</p>
                  <p className="text-lg font-semibold text-foreground">
                    {tokens.cssStats?.customPropertiesCount ?? Object.keys(tokens.cssVariables).length}
                  </p>
                </div>
                <div className="rounded-sm border border-border bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">Peak z-index</p>
                  <p className="text-lg font-semibold text-foreground">
                    {tokens.cssStats?.maxZIndex ?? tokens.layout.zIndexLayers[tokens.layout.zIndexLayers.length - 1] ?? 0}
                  </p>
                </div>
              </div>
            </Card>
          </div>

          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-3xl text-foreground">Quality Findings &amp; Linter</h2>
              <Badge variant="muted">{findings.length} check(s)</Badge>
            </div>
            {findings.length === 0 ? (
              <p className="font-mono text-xs text-muted-foreground">
                No contrast, spacing-drift, radius-sprawl, or motion performance warnings detected.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {findings.map((finding) => (
                  <div
                    key={finding.id}
                    className="rounded-sm border border-border bg-background/60 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        variant={
                          finding.severity === 'critical' || finding.severity === 'warning'
                            ? 'accent'
                            : 'muted'
                        }
                      >
                        {finding.severity}
                      </Badge>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {finding.category}
                      </span>
                    </div>
                    <p className="font-mono text-xs font-semibold text-foreground">{finding.title}</p>
                    <p className="text-xs text-muted-foreground">{finding.detail}</p>
                    <p className="font-mono text-[11px] text-foreground/85 border-t border-border pt-2">
                      Fix: {finding.recommendation}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {tokens.darkModeColors && tokens.darkModeColors.length > 0 && (
            <Card className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl text-foreground">
                  Detected Dark Mode Overrides
                </h2>
                <Badge variant="muted">prefers-color-scheme: dark</Badge>
              </div>
              <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {tokens.darkModeColors.map((c, idx) => (
                  <div key={`${c.hex}-${idx}`} className="rounded-sm border border-border p-3 space-y-1.5">
                    <div className="h-9 rounded-sm border border-border" style={{ backgroundColor: c.hex }} />
                    <p className="font-mono text-xs font-medium text-foreground truncate">{c.role}</p>
                    <p className="font-mono text-[11px] text-muted-foreground tabular-nums">{c.hex}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Tab 3: Live Style Guide */}
      {tab === 'style-guide' && <StyleGuide tokens={tokens} />}

      {/* Tab 3: Developer Exports */}
      {tab === 'exports' && (
        <div className="space-y-4">
          {/* Whole-Website Multi-File Export Bundle */}
          <Card className="p-6 space-y-4 border-accent/40 bg-accent/5 shadow-sm">
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
                  Whole-Website Design System Bundle (.zip)
                </p>
                <p className="text-xs text-muted-foreground">
                  Includes root spec, per-page specs, components.json, drift-report.json, responsive overrides, and tokens.
                </p>
              </div>
              {extractionId ? (
                <a
                  href={`/api/extractions/${extractionId}/bundle`}
                  download
                  className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-accent px-3 font-mono text-xs font-semibold text-accent-foreground hover:opacity-90 transition-opacity"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Bundle (.zip)
                </a>
              ) : (
                <Button
                  size="sm"
                  className="bg-accent text-accent-foreground hover:opacity-90"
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
                  <Download className="h-3.5 w-3.5" />
                  Download Bundle (.zip)
                </Button>
              )}
            </div>

            {tokens.pageSpecs && tokens.pageSpecs.length > 0 && (
              <div className="border-t border-border pt-3 space-y-2">
                <span className="font-mono text-xs text-muted-foreground uppercase tracking-wider">
                  Download Individual Per-Page Specs:
                </span>
                <div className="flex flex-wrap gap-2">
                  {tokens.pageSpecs.map((spec) => (
                    <Button
                      key={spec.url}
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        triggerTextDownload(
                          `${spec.type}-spec.md`,
                          generatePageSpecMarkdown(tokens, spec),
                          'text/markdown'
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      {spec.type}.md
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </Card>

          <div className="flex flex-wrap gap-2">
            {(Object.keys(exportMap) as Array<keyof typeof exportMap>).map((k) => (
              <Button
                key={k}
                variant={exportFormat === k ? 'default' : 'outline'}
                size="sm"
                onClick={() => setExportFormat(k)}
              >
                {exportMap[k].label}
              </Button>
            ))}
          </div>
          <Card className="p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="font-mono text-xs text-muted-foreground">{exportMap[exportFormat].filename}</span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => copyText(`exp-${exportFormat}`, exportMap[exportFormat].code)}
                >
                  {copiedKey === `exp-${exportFormat}` ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy
                </Button>
                <Button
                  size="sm"
                  onClick={() => triggerTextDownload(exportMap[exportFormat].filename, exportMap[exportFormat].code)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </Button>
              </div>
            </div>
            <pre className="overflow-x-auto text-xs font-mono leading-relaxed text-foreground max-h-[520px]">
              {exportMap[exportFormat].code}
            </pre>
          </Card>
        </div>
      )}

      {/* Tab 4: design.md */}
      {tab === 'markdown' && (
        <Card className="p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <span className="font-mono text-xs text-muted-foreground">design.md (AI Website Rebuild Spec)</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => copyText('full-md', markdown)}>
                {copiedKey === 'full-md' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copy
              </Button>
              <Button size="sm" onClick={() => triggerTextDownload('design.md', markdown, 'text/markdown')}>
                <Download className="h-3.5 w-3.5" />
                Download design.md
              </Button>
            </div>
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap text-xs font-mono leading-relaxed text-foreground max-h-[600px]">
            {markdown}
          </pre>
        </Card>
      )}

      {/* Tab 5: Figma Plugin & Payload */}
      {tab === 'figma' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-6 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">Import into Figma</p>
              <Badge variant="success">Free Starter Plan Ready · No Login</Badge>
            </div>
            <h3 className="font-display text-3xl text-foreground">Tokenlift Figma Plugin</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              No Figma OAuth login or paid plan required. Single-mode variable collections work directly inside Personal Drafts on Figma Starter accounts.
            </p>
            <ol className="list-decimal pl-5 space-y-2 text-sm text-muted-foreground">
              <li>Download <code className="font-mono text-foreground">tokenlift-figma-plugin.zip</code> (unzip) and <code className="font-mono text-foreground">figma-payload.json</code> below.</li>
              <li>In Figma Desktop, open <em>Plugins → Development → Import plugin from manifest</em> and select <code className="font-mono text-foreground">manifest.json</code>.</li>
              <li>Upload or paste <code className="font-mono text-foreground">figma-payload.json</code> to generate single-mode Color/Spacing variables, Swatch Board, Text Styles, Shadow Effect Styles, Auto-Layout frames, and SVG icons.</li>
            </ol>
            <div className="flex flex-wrap gap-2 pt-2">
              <a
                href="/api/figma-plugin"
                className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-accent px-3 font-mono text-xs font-medium text-accent-foreground hover:opacity-90 transition-opacity"
              >
                <Download className="size-3.5" aria-hidden="true" />
                Download Figma Plugin (.zip)
              </a>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  triggerTextDownload(
                    'figma-payload.json',
                    JSON.stringify(figma, null, 2),
                    'application/json'
                  )
                }
              >
                <Download className="size-3.5" aria-hidden="true" />
                Download figma-payload.json
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyText('figma-json', JSON.stringify(figma, null, 2))}
              >
                {copiedKey === 'figma-json' ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
                Copy JSON
              </Button>
            </div>
          </Card>

          <Card className="p-4 space-y-2 shadow-sm">
            <p className="font-mono text-xs text-muted-foreground">
              Payload summary ({figma.schemaVersion}): {figma.variables.filter((v) => v.type === 'COLOR').length} color variables ·{' '}
              {figma.variables.filter((v) => v.type === 'FLOAT').length} spacing/radius variables ·{' '}
              {figma.textStyles.length} text styles · {figma.effectStyles?.length ?? 0} effect styles ·{' '}
              {figma.frames.length} Auto-Layout frames · {figma.icons.length} vector icons
            </p>
            <pre className="overflow-x-auto text-xs font-mono text-foreground max-h-[420px]">
              {JSON.stringify(figma, null, 2)}
            </pre>
          </Card>
        </div>
      )}
      </motion.div>
    </div>
  );
}
