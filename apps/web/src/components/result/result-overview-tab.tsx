'use client';

import {
  generateComponentJsxSnippet,
  sanitizeSvgMarkup,
  toReactSvg,
  type ComponentBlueprint,
  type SvgIcon,
  type TokensPayload,
} from '@tokenlift/extractor/browser';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Check, Code2, Copy, Monitor, Play, Search, Smartphone, Tablet, X } from 'lucide-react';
import { motion } from 'motion/react';
import Image from 'next/image';
import { useMemo, useState } from 'react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Input } from '../ui/input';

interface VersionItem {
  id: string;
  versionNumber: string;
  changeSummary: string;
  createdAt: string;
}

interface ResultOverviewTabProps {
  tokens: TokensPayload;
  icons: SvgIcon[];
  screenshotUrl?: string | null;
  mobileScreenshotUrl?: string | null;
  tabletScreenshotUrl?: string | null;
  density?: 'comfortable' | 'compact';
  copiedKey: string | null;
  onCopy: (key: string, value: string, label?: string) => void;
  versions: VersionItem[];
  snapshotSuccess: boolean;
  onCreateSnapshot: () => void;
  sectionHeading?: 'h2' | 'h3';
  cardHeading?: 'h3' | 'h4';
}

function formatPageLabel(pageUrl: string) {
  try {
    const u = new URL(pageUrl);
    return u.pathname === '/' ? '/' : u.pathname.replace(/\/$/, '');
  } catch {
    return pageUrl;
  }
}

export function ResultOverviewTab({
  tokens,
  icons,
  screenshotUrl,
  mobileScreenshotUrl,
  tabletScreenshotUrl,
  density = 'comfortable',
  copiedKey,
  onCopy,
  versions,
  snapshotSuccess,
  onCreateSnapshot,
  sectionHeading = 'h2',
  cardHeading = 'h3',
}: ResultOverviewTabProps) {
  const SectionHeading = sectionHeading;
  const CardHeading = cardHeading;

  const [selectedPage, setSelectedPage] = useState<string>('all');
  const [iconQuery, setIconQuery] = useState('');
  const [showAllIcons, setShowAllIcons] = useState(false);
  const [motionReplayTick, setMotionReplayTick] = useState(0);
  const [svgBg, setSvgBg] = useState<'checker' | 'light' | 'dark'>('checker');
  const [svgCopyMode, setSvgCopyMode] = useState<'svg' | 'jsx'>('svg');
  const [viewportShot, setViewportShot] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [tokenQuery, setTokenQuery] = useState('');
  const [colorContext, setColorContext] = useState<string>('all');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const useTablet = viewportShot === 'tablet' && Boolean(tabletScreenshotUrl);
  const useMobile = viewportShot === 'mobile' && Boolean(mobileScreenshotUrl);
  const activeScreenshotUrl = useTablet ? tabletScreenshotUrl : useMobile ? mobileScreenshotUrl : screenshotUrl;
  const activeLabel = useTablet ? 'Tablet' : useMobile ? 'Mobile' : 'Desktop';
  const activeScreenshotAlt = `${activeLabel} screenshot of ${tokens.meta.title}`;
  const activeWidth = useTablet ? 768 : useMobile ? 320 : 1280;
  const activeHeight = useTablet ? 1024 : useMobile ? 560 : 540;
  const activeSizes = useTablet
    ? '(max-width: 640px) 100vw, 768px'
    : useMobile
      ? '(max-width: 640px) 100vw, 320px'
      : '(max-width: 1024px) 100vw, 1024px';
  const activeClassName = useTablet
    ? 'mx-auto w-full max-w-[520px] max-h-[680px] rounded-sm border border-border object-cover object-top'
    : useMobile
      ? 'mx-auto w-full max-w-[320px] max-h-[560px] rounded-sm border border-border object-cover object-top'
      : 'w-full max-h-[540px] rounded-sm border border-border object-cover object-top';

  const [openJsxIds, setOpenJsxIds] = useState<Record<string, boolean>>({});

  const toggleJsxCode = (id: string) => {
    setOpenJsxIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderBlueprintJsxControls = (keyId: string, bp: ComponentBlueprint) => {
    const isOpen = Boolean(openJsxIds[keyId]);
    const jsxCode = generateComponentJsxSnippet(bp, tokens);
    return (
      <div className="pt-2 border-t border-border/60 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => toggleJsxCode(keyId)}
            aria-expanded={isOpen}
            className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <Code2 className="size-3.5 text-accent" aria-hidden="true" />
            {isOpen ? 'Hide React JSX' : 'React JSX'}
          </button>
          <button
            type="button"
            onClick={() => onCopy(`jsx-${keyId}`, jsxCode, `${bp.name} JSX`)}
            className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            {copiedKey === `jsx-${keyId}` ? (
              <>
                <Check className="size-3 text-success" aria-hidden="true" />
                Copied JSX
              </>
            ) : (
              <>
                <Copy className="size-3" aria-hidden="true" />
                Copy JSX
              </>
            )}
          </button>
        </div>
        {isOpen && (
          <pre className="overflow-x-auto rounded-sm border border-border bg-muted/40 p-3 font-mono text-xs text-foreground leading-relaxed">
            <code>{jsxCode}</code>
          </pre>
        )}
      </div>
    );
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

  const filteredColors = tokens.colors.filter(matchesSelectedPage);
  const filteredTypeScale = tokens.fonts.scale.filter(matchesSelectedPage);
  const filteredSpacing = tokens.layout.spacing.filter(matchesSelectedPage);
  const filteredRadii = tokens.layout.radii.filter(matchesSelectedPage);

  // Phase 3 token search/filter (applies on top of the page filter above).
  const queryTerms = tokenQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matchesTokenQuery = (haystack: string) =>
    queryTerms.every((term) => haystack.toLowerCase().includes(term));
  const colorContexts = Array.from(new Set(tokens.colors.flatMap((c) => c.contexts ?? [])));
  const searchedColors = filteredColors.filter(
    (c) =>
      (colorContext === 'all' || (c.contexts ?? []).includes(colorContext)) &&
      matchesTokenQuery(`${c.role} ${c.name} ${c.hex} ${c.oklch} ${(c.contexts ?? []).join(' ')}`)
  );
  const searchedTypeScale = filteredTypeScale.filter((t) =>
    matchesTokenQuery(`${t.role} ${t.fontFamily} ${t.sampleText ?? ''} ${t.fontSizePx}`)
  );
  const searchedSpacing = filteredSpacing.filter((s) => matchesTokenQuery(`${s.name} ${s.px}px`));
  const tokenFilterActive = queryTerms.length > 0 || colorContext !== 'all';
  const filteredComponents = tokens.components.filter(matchesSelectedPage);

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

  const filteredIcons = useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    const list = q ? icons.filter((i) => i.name.toLowerCase().includes(q)) : icons;
    return showAllIcons ? list : list.slice(0, 24);
  }, [icons, iconQuery, showAllIcons]);

  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6 sm:p-7 lg:col-span-2 space-y-5">
          <div className="flex items-center justify-between">
            <SectionHeading className="font-mono text-xs uppercase text-accent">
              Design Philosophy
            </SectionHeading>
            <Badge variant="muted">{tokens.synthesis.source}</Badge>
          </div>
          <p className="text-base sm:text-lg leading-relaxed text-foreground text-pretty">
            {tokens.synthesis.designPhilosophy}
          </p>
          <div className="flex flex-wrap gap-2">
            {tokens.synthesis.keywords.map((kw) => (
              <Badge key={kw} variant="default">
                {kw}
              </Badge>
            ))}
          </div>
          {tokens.synthesis.styleProfile && (
            <div className="border-t border-border pt-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">Style taxonomy:</span>
                <Badge variant="accent">{tokens.synthesis.styleProfile.styleTag}</Badge>
                <span className="font-mono text-xs text-muted-foreground">
                  {tokens.synthesis.styleProfile.confidence} confidence
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tokens.synthesis.styleProfile.traits.map((trait) => (
                  <span
                    key={trait}
                    className="rounded-sm border border-border bg-muted/40 px-2 py-0.5 font-mono text-xs text-foreground"
                  >
                    {trait}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="p-6 space-y-4">
          <SectionHeading className="font-mono text-xs uppercase text-accent">
            Pages Scanned
          </SectionHeading>
          <ul className="space-y-2 font-mono text-xs text-muted-foreground">
            {tokens.meta.pagesScanned.map((p) => (
              <li key={p} className="truncate" title={p}>
                {p}
              </li>
            ))}
          </ul>
          <div className="pt-3 border-t border-border text-xs font-mono text-muted-foreground tabular-nums">
            Base grid: {tokens.layout.baseGridPx}px · Stylesheets: {tokens.meta.stylesheetsLoaded}
          </div>
        </Card>
      </div>

      {(screenshotUrl || tokens.vision) && (
        <div className={`grid gap-6 ${screenshotUrl && tokens.vision ? 'lg:grid-cols-2' : 'grid-cols-1'}`}>
          {screenshotUrl && (
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <SectionHeading className="font-mono text-xs uppercase text-accent">
                  Captured Viewport
                </SectionHeading>
                {(mobileScreenshotUrl || tabletScreenshotUrl) && (
                  <div
                    className="inline-flex items-center gap-1 rounded-sm border border-border bg-muted/50 p-0.5"
                    role="group"
                    aria-label="Viewport screenshot selector"
                  >
                    <button
                      type="button"
                      onClick={() => setViewportShot('desktop')}
                      aria-pressed={viewportShot === 'desktop'}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm font-mono text-xs transition-colors cursor-pointer ${
                        viewportShot === 'desktop'
                          ? 'bg-card text-foreground shadow-xs font-semibold'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Monitor className="size-3" aria-hidden="true" />
                      Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewportShot('mobile')}
                      aria-pressed={viewportShot === 'mobile'}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm font-mono text-xs transition-colors cursor-pointer ${
                        viewportShot === 'mobile'
                          ? 'bg-card text-foreground shadow-xs font-semibold'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <Smartphone className="size-3" aria-hidden="true" />
                      Mobile
                    </button>
                    {tabletScreenshotUrl && (
                      <button
                        type="button"
                        onClick={() => setViewportShot('tablet')}
                        aria-pressed={viewportShot === 'tablet'}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm font-mono text-xs transition-colors cursor-pointer ${
                          viewportShot === 'tablet'
                            ? 'bg-card text-foreground shadow-xs font-semibold'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <Tablet className="size-3" aria-hidden="true" />
                        Tablet
                      </button>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label={`View ${viewportShot} screenshot fullscreen`}
                className="block w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Image
                  src={activeScreenshotUrl ?? ''}
                  alt={activeScreenshotAlt}
                  width={activeWidth}
                  height={activeHeight}
                  sizes={activeSizes}
                  className={activeClassName}
                />
              </button>
              <DialogPrimitive.Root open={lightboxOpen} onOpenChange={setLightboxOpen}>
                <DialogPrimitive.Portal>
                  <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/85" />
                  <DialogPrimitive.Content
                    aria-describedby={undefined}
                    aria-label={activeScreenshotAlt}
                    onClick={(e) => {
                      if (e.target === e.currentTarget) setLightboxOpen(false);
                    }}
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 outline-none"
                  >
                    <DialogPrimitive.Close asChild>
                      <button
                        type="button"
                        autoFocus
                        aria-label="Close screenshot preview"
                        className="absolute right-4 top-4 inline-flex size-10 items-center justify-center rounded-sm border border-border bg-card text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <X className="size-5" aria-hidden="true" />
                      </button>
                    </DialogPrimitive.Close>
                    <Image
                      src={activeScreenshotUrl ?? ''}
                      alt={activeScreenshotAlt}
                      width={1600}
                      height={1000}
                      sizes="100vw"
                      className="max-h-[90dvh] w-auto max-w-full rounded-sm border border-border object-contain"
                    />
                  </DialogPrimitive.Content>
                </DialogPrimitive.Portal>
              </DialogPrimitive.Root>
            </Card>
          )}
          {tokens.vision && (
            <Card className="p-6 space-y-4">
              <SectionHeading className="font-mono text-xs uppercase text-accent">
                What the AI sees in the screenshot
              </SectionHeading>
              <div className="space-y-3 text-sm text-pretty">
                <p>
                  <strong className="font-mono text-xs uppercase text-muted-foreground">
                    Layout:{' '}
                  </strong>
                  {tokens.vision.layoutSummary}
                </p>
                <p>
                  <strong className="font-mono text-xs uppercase text-muted-foreground">
                    Visual Style:{' '}
                  </strong>
                  {tokens.vision.visualStyle}
                </p>
                <p>
                  <strong className="font-mono text-xs uppercase text-muted-foreground">
                    Imagery:{' '}
                  </strong>
                  {tokens.vision.imageryAndIllustration}
                </p>
              </div>
              <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1.5 text-pretty">
                {tokens.vision.rebuildTips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}

      {hasPageAttribution && tokens.meta.pagesScanned.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-sm border border-border bg-card px-4 py-3">
          <span className="font-mono text-xs uppercase text-accent mr-1">
            Filter by page
          </span>
          <button
            type="button"
            aria-pressed={selectedPage === 'all'}
            onClick={() => setSelectedPage('all')}
            className={`rounded-sm border px-3 py-1.5 font-mono text-xs transition-all cursor-pointer ${
              selectedPage === 'all'
                ? 'border-accent bg-accent text-accent-foreground font-semibold'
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
                  ? 'border-accent bg-accent text-accent-foreground font-semibold'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50'
              }`}
            >
              {formatPageLabel(pageUrl)}
            </button>
          ))}
        </div>
      )}

      {/* Token search + colour context filter (Phase 3) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="token-search" className="font-mono text-xs uppercase text-muted-foreground">
            Search tokens
          </label>
          <input
            id="token-search"
            type="search"
            value={tokenQuery}
            onChange={(e) => setTokenQuery(e.target.value)}
            placeholder="Role, hex, font, size…"
            className="h-9 w-full max-w-sm rounded-sm border border-border bg-background px-3 font-mono text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {tokenFilterActive && (
            <span className="font-mono text-xs text-muted-foreground tabular-nums" role="status">
              Showing {searchedColors.length} of {filteredColors.length} colours
              {searchedTypeScale.length !== filteredTypeScale.length
                ? ` · ${searchedTypeScale.length} of ${filteredTypeScale.length} type styles`
                : ''}
            </span>
          )}
        </div>
        {colorContexts.length > 1 && (
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter colours by context"
          >
            <button
              type="button"
              aria-pressed={colorContext === 'all'}
              onClick={() => setColorContext('all')}
              className={`min-h-6 rounded-sm border px-2.5 py-1 font-mono text-[11px] uppercase transition-colors cursor-pointer ${
                colorContext === 'all'
                  ? 'border-accent bg-accent text-accent-foreground font-semibold'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50'
              }`}
            >
              All contexts
            </button>
            {colorContexts.map((ctx) => (
              <button
                key={ctx}
                type="button"
                aria-pressed={colorContext === ctx}
                onClick={() => setColorContext(ctx)}
                className={`min-h-6 rounded-sm border px-2.5 py-1 font-mono text-[11px] uppercase transition-colors cursor-pointer ${
                  colorContext === ctx
                    ? 'border-accent bg-accent text-accent-foreground font-semibold'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50'
                }`}
              >
                {ctx}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Color Palette */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <SectionHeading className="font-mono text-xs uppercase text-accent">
            Color Palette (click swatch to copy HEX)
          </SectionHeading>
          {selectedPage !== 'all' && (
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {filteredColors.length} on {formatPageLabel(selectedPage)}
            </span>
          )}
        </div>
        <div className="grid gap-px bg-border border border-border sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {searchedColors.map((c, idx) => {
            const pageBadge = c.sourcePages?.length
              ? c.sourcePages.length > 1
                ? `${formatPageLabel(c.sourcePages[0])} +${c.sourcePages.length - 1}`
                : formatPageLabel(c.sourcePages[0])
              : c.sourcePage
                ? formatPageLabel(c.sourcePage)
                : null;
            return (
              <div
                key={`${c.hex}-${idx}`}
                className={`group bg-card space-y-2 min-w-0 overflow-hidden ${density === 'compact' ? 'p-2.5' : 'p-4'}`}
              >
                <button
                  type="button"
                  onClick={() => onCopy(`color-${idx}`, c.hex, `${c.role} (${c.hex})`)}
                  aria-label={`Copy HEX ${c.hex} for ${c.role}`}
                  className="block w-full text-left cursor-pointer space-y-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                <div
                  className={`${density === 'compact' ? 'h-8' : 'h-12'} w-full rounded-sm border border-border transition-transform duration-150 group-hover:-translate-y-0.5`}
                  style={{ backgroundColor: c.hex }}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-foreground">{c.role}</span>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {copiedKey === `color-${idx}` ? 'Copied!' : c.hex}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-mono text-xs text-muted-foreground truncate tabular-nums">
                    {c.oklch}
                  </p>
                  {pageBadge && (
                    <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                      {pageBadge}
                    </span>
                  )}
                </div>
                {c.confidence != null && (
                  <div
                    className="pt-1 border-t border-border/50 flex items-center justify-between gap-2 text-[11px] font-mono text-muted-foreground"
                    title={c.evidence?.reason}
                  >
                    <span className="truncate">
                      {c.evidenceKind ?? 'computed'} · {c.evidence?.selector ?? c.evidence?.cssProperty ?? 'DOM'}
                    </span>
                    <span className="tabular-nums shrink-0 text-foreground">
                      {Math.round(c.confidence * 100)}%
                    </span>
                  </div>
                )}
                {c.runnerUp && (
                  <p className="text-[11px] font-mono text-muted-foreground truncate">
                    Runner-up: {c.runnerUp.hex}
                  </p>
                )}
                {c.provenance && (
                  <div className="pt-1 border-t border-border/50 text-[11px] font-mono text-muted-foreground truncate">
                    <span>Intro: {formatPageLabel(c.provenance.introducedOn)}</span>
                    {c.provenance.inheritedBy.length > 0 && (
                      <span className="text-accent ml-1">
                        · +{c.provenance.inheritedBy.length} inh.
                      </span>
                    )}
                  </div>
                )}
                </button>
                <div className="flex gap-1 pt-1" role="group" aria-label={`Copy formats for ${c.role}`} data-print-hide>
                  <button
                    type="button"
                    aria-label={`Copy HEX for ${c.role}`}
                    onClick={() => onCopy(`color-hex-${idx}`, c.hex, `${c.role} HEX`)}
                    className="min-h-6 rounded-sm border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer"
                  >
                    HEX
                  </button>
                  <button
                    type="button"
                    aria-label={`Copy CSS variable for ${c.role}`}
                    onClick={() => onCopy(`color-css-${idx}`, `--color-${c.role}: ${c.hex};`, `${c.role} CSS variable`)}
                    className="min-h-6 rounded-sm border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer"
                  >
                    CSS var
                  </button>
                  <button
                    type="button"
                    aria-label={`Copy Tailwind arbitrary value for ${c.role}`}
                    onClick={() => onCopy(`color-tw-${idx}`, `bg-[${c.hex}]`, `${c.role} Tailwind class`)}
                    className="min-h-6 rounded-sm border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer"
                  >
                    Tailwind
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        {searchedColors.length === 0 && (
          <p role="status" className="font-mono text-xs text-muted-foreground">
            No colours match your search. Try a role, hex value, or context filter.
          </p>
        )}
      </section>

      {/* Typography & Spacing */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6 space-y-4">
          <SectionHeading className="font-mono text-xs uppercase text-accent">
            Typography Scale
          </SectionHeading>
          <div className="space-y-1.5">
            {searchedTypeScale.map((t, i) => {
              const remValue = Number((t.fontSizePx / 16).toFixed(4)).toString();
              return (
                <div
                  key={`${t.role}-${i}`}
                  className={`font-hover-row flex items-baseline justify-between gap-3 border-b border-border px-2.5 -mx-1.5 rounded-sm text-xs font-mono ${density === 'compact' ? 'py-1' : 'py-2'}`}
                >
                  <span className="font-semibold text-foreground">{t.role}</span>
                  <span className="text-muted-foreground truncate tabular-nums group-hover:text-foreground transition-colors">
                    {t.fontFamily.split(',')[0]} · {t.fontSizePx}px
                    {t.mobileFontSizePx ? ` (${t.mobileFontSizePx}px mob)` : ''} · {t.fontWeight}
                  </span>
                  <span className="flex shrink-0 gap-1" data-print-hide>
                    <button
                      type="button"
                      aria-label={`Copy font size ${t.fontSizePx}px for ${t.role}`}
                      onClick={() => onCopy(`type-px-${i}`, `${t.fontSizePx}px`, `${t.role} font size`)}
                      className="min-h-6 rounded-sm border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer"
                    >
                      {t.fontSizePx}px
                    </button>
                    <button
                      type="button"
                      aria-label={`Copy font size ${remValue}rem for ${t.role}`}
                      onClick={() => onCopy(`type-rem-${i}`, `${remValue}rem`, `${t.role} font size`)}
                      className="min-h-6 rounded-sm border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer"
                    >
                      {remValue}rem
                    </button>
                  </span>
                </div>
              );
            })}
            {searchedTypeScale.length === 0 && (
              <p role="status" className="py-2 text-xs text-muted-foreground">
                No type styles match your search.
              </p>
            )}
          </div>
        </Card>

        <Card className="p-6 space-y-4">
          <SectionHeading className="font-mono text-xs uppercase text-accent">
            Spacing, Radii &amp; Motion
          </SectionHeading>
          <div className="space-y-3 text-xs font-mono">
            <div>
              <span className="text-muted-foreground">Spacing grid: </span>
              <span className="tabular-nums">
                {searchedSpacing.map((s) => `${s.px}px`).join(', ') || 'inherited'}
              </span>{' '}
              <button
                type="button"
                data-print-hide
                aria-label="Copy spacing scale"
                disabled={searchedSpacing.length === 0}
                onClick={() =>
                  onCopy('spacing-scale', searchedSpacing.map((s) => `${s.px}px`).join(', '), 'spacing scale')
                }
                className="min-h-6 rounded-sm border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-50"
              >
                Copy
              </button>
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
              <span className="tabular-nums">
                {tokens.motion.durations.map((d) => d.value).join(', ') || '180ms'}
              </span>
            </div>
            <div className="bg-muted/40 p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Primary Easing Curve</span>
                <button
                  type="button"
                  onClick={() => setMotionReplayTick((t) => t + 1)}
                  className="inline-flex items-center gap-1 border border-border bg-card px-2 py-0.5 text-[11px] text-foreground hover:border-accent/60 transition-colors cursor-pointer"
                >
                  <Play className="size-2.5 text-accent" aria-hidden="true" />
                  Replay
                </button>
              </div>
              <svg viewBox="0 0 140 44" className="w-full h-10 overflow-visible" aria-hidden="true">
                <line
                  x1="6"
                  y1="38"
                  x2="134"
                  y2="38"
                  stroke="currentColor"
                  strokeOpacity="0.16"
                  strokeDasharray="2 2"
                />
                <path
                  d="M 6 38 C 30 6, 48 6, 134 6"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="6" cy="38" r="2.5" fill="var(--foreground)" />
                <circle cx="134" cy="6" r="2.5" fill="var(--accent)" />
              </svg>
              <div className="h-1.5 w-full rounded-full bg-border overflow-hidden">
                <motion.div
                  key={motionReplayTick}
                  initial={{ x: '-100%' }}
                  animate={{ x: '0%' }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  className="h-full w-full bg-accent rounded-full"
                />
              </div>
              <p className="text-xs text-foreground truncate">
                {tokens.motion.easings[0]?.value ?? 'cubic-bezier(0.16, 1, 0.3, 1)'}
              </p>
            </div>
            {tokens.motion.interactions.length > 0 ? (
              <div className="pt-3 border-t border-border space-y-1.5">
                <p className="text-accent uppercase tracking-wider">Captured State Deltas</p>
                {tokens.motion.interactions.slice(0, 4).map((delta, i) => (
                  <p key={i} className="text-muted-foreground text-pretty">
                    {delta.elementType}:{delta.trigger} →{' '}
                    {delta.changes.map((ch) => `${ch.property}: ${ch.after}`).join('; ')}
                  </p>
                ))}
              </div>
            ) : (
              (tokens.motion.detectedLibraries?.length ?? 0) > 0 && (
                <p className="pt-3 border-t border-border text-muted-foreground text-pretty">
                  No CSS hover/focus deltas captured — this site’s interactions appear to be
                  JavaScript-driven (see detected engines in Deep Motion below).
                </p>
              )
            )}
          </div>
        </Card>
      </div>

      {/* Deep Motion */}
      {((tokens.motion.bars && tokens.motion.bars.length > 0) ||
        (tokens.motion.textMotion && tokens.motion.textMotion.length > 0) ||
        (tokens.motion.componentAnimations && tokens.motion.componentAnimations.length > 0) ||
        (tokens.motion.computedAnimations && tokens.motion.computedAnimations.length > 0) ||
        (tokens.mediaInventory?.some((m) => m.kind !== 'image') ?? false) ||
        ((tokens.motion.scroll.samples?.length ?? 0) > 0) ||
        ((tokens.storyboards?.length ?? 0) > 0) ||
        ((tokens.canvasAssets?.length ?? 0) > 0) ||
        (tokens.motion.detectedLibraries && tokens.motion.detectedLibraries.length > 0)) && (
        <div className="grid gap-6 lg:grid-cols-2">
          {tokens.motion.bars && tokens.motion.bars.length > 0 && (
            <Card className="p-6 space-y-4 min-w-0">
              <SectionHeading className="font-mono text-xs uppercase text-accent">
                Top Bar &amp; Bottom Bar Transitions
              </SectionHeading>
              <div className="space-y-3">
                {tokens.motion.bars.map((bar, idx) => (
                  <div
                    key={`${bar.region}-${idx}`}
                    className="border-b border-border last:border-0 pb-3 last:pb-0 space-y-1.5 text-xs font-mono"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground uppercase">
                        {bar.region === 'top-bar' ? 'Top Bar' : 'Bottom Bar'} ({bar.selector})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="default">{bar.scrollBehavior}</Badge>
                        <Badge variant="muted">
                          {bar.position} · {bar.heightPx}px
                        </Badge>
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
                      <p key={ni} className="text-foreground/85">
                        {n}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {((tokens.motion.textMotion && tokens.motion.textMotion.length > 0) ||
            (tokens.fonts.fontDescriptors && tokens.fonts.fontDescriptors.length > 0)) && (
            <Card className="p-6 space-y-4 min-w-0">
              <SectionHeading className="font-mono text-xs uppercase text-accent">
                Font, Word &amp; Heading Motion
              </SectionHeading>
              {tokens.fonts.fontDescriptors && tokens.fonts.fontDescriptors.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {tokens.fonts.fontDescriptors.slice(0, 6).map((fd, i) => (
                    <Badge key={i} variant={fd.isVariable ? 'default' : 'muted'}>
                      {fd.family} {fd.weight || '400'}
                      {fd.isVariable ? ' (Var)' : ''}
                    </Badge>
                  ))}
                </div>
              )}
              {tokens.motion.textMotion && tokens.motion.textMotion.length > 0 && (
                <div className="space-y-2 text-xs font-mono">
                  {tokens.motion.textMotion.slice(0, 6).map((tm, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col gap-0.5 border-b border-border/60 last:border-0 pb-2 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          &lt;{tm.role}&gt; · {tm.effectType}
                        </span>
                        <span className="text-muted-foreground truncate max-w-44">
                          {tm.properties.join(', ')}
                        </span>
                      </div>
                      <p className="text-muted-foreground truncate">&ldquo;{tm.sampleText}&rdquo;</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {((tokens.motion.componentAnimations && tokens.motion.componentAnimations.length > 0) ||
            (tokens.motion.gsapTweens && tokens.motion.gsapTweens.length > 0) ||
            (tokens.motion.jsAnimations && tokens.motion.jsAnimations.length > 0) ||
            (tokens.motion.detectedLibraries && tokens.motion.detectedLibraries.length > 0)) && (
            <Card className="p-6 space-y-4 min-w-0 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionHeading className="font-mono text-xs uppercase text-accent">
                  Active Component Animations &amp; Engine Audit
                </SectionHeading>
                <div className="flex flex-wrap gap-1.5">
                  {(tokens.motion.detectedLibraries ?? []).map((lib) => (
                    <Badge key={lib} variant="accent">
                      {lib}
                    </Badge>
                  ))}
                  {tokens.motion.motionAudit && (
                    <Badge variant="muted">
                      {tokens.motion.motionAudit.compositorOnlyCount} compositor-safe ·{' '}
                      {tokens.motion.motionAudit.layoutTriggeringCount} layout
                    </Badge>
                  )}
                </div>
              </div>
              {tokens.motion.componentAnimations && tokens.motion.componentAnimations.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left font-mono text-xs tabular-nums">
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
                          <td className="py-2 text-muted-foreground">
                            {ca.durationMs}ms · {ca.iterations}
                          </td>
                          <td className="py-2 text-muted-foreground">
                            {ca.animatedProperties.join(', ') || '—'}
                          </td>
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
              {tokens.motion.gsapTweens && tokens.motion.gsapTweens.length > 0 && (
                <div className="space-y-2 text-xs font-mono border-t border-border pt-4">
                  <p className="text-accent uppercase tracking-wider">GSAP Tweens (live timeline)</p>
                  {tokens.motion.gsapTweens.slice(0, 6).map((t, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col gap-0.5 border-b border-border/60 last:border-0 pb-2 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground truncate">{t.targets.join(', ')}</span>
                        <span className="text-muted-foreground tabular-nums shrink-0">
                          {t.durationMs}ms{t.ease ? ` · ${t.ease}` : ''}
                        </span>
                      </div>
                      <p className="text-muted-foreground truncate">
                        {Object.entries(t.props)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(' · ') || '—'}
                        {t.triggerStart ? ` · ScrollTrigger ${t.triggerStart}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              {tokens.motion.jsAnimations && tokens.motion.jsAnimations.length > 0 && (
                <div className="space-y-2 text-xs font-mono border-t border-border pt-4">
                  <p className="text-accent uppercase tracking-wider">JS-Driven Animations (observed live)</p>
                  {tokens.motion.jsAnimations.slice(0, 6).map((j, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col gap-0.5 border-b border-border/60 last:border-0 pb-2 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground truncate">{j.selectorHint}</span>
                        <span className="text-muted-foreground tabular-nums shrink-0">×{j.changes} changes</span>
                      </div>
                      <p className="text-muted-foreground truncate">
                        {j.property}: {j.from} → {j.to}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {tokens.motion.computedAnimations && tokens.motion.computedAnimations.length > 0 && (
            <Card className="p-6 space-y-4 min-w-0">
              <SectionHeading className="font-mono text-xs uppercase text-accent">
                Running Animations (WAAPI / CSS)
              </SectionHeading>
              <div className="space-y-2 text-xs font-mono">
                {tokens.motion.computedAnimations.slice(0, 8).map((a, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col gap-0.5 border-b border-border/60 last:border-0 pb-2 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{a.name}</span>
                      <span className="text-muted-foreground truncate max-w-44">
                        {a.durationMs}ms · {a.timingFunction} · ×{a.iterations}
                        {a.timeline ? ` · ${a.timeline}` : ''}
                      </span>
                    </div>
                    <p className="text-muted-foreground truncate">
                      {a.selectorHint}
                      {a.usageCount > 1 ? ` · x${a.usageCount}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {tokens.mediaInventory && tokens.mediaInventory.some((m) => m.kind !== 'image') && (
            <Card className="p-6 space-y-4 min-w-0">
              <SectionHeading className="font-mono text-xs uppercase text-accent">
                Video, Canvas &amp; Embeds
              </SectionHeading>
              <div className="space-y-2 text-xs font-mono">
                {tokens.mediaInventory
                  .filter((m) => m.kind !== 'image')
                  .slice(0, 8)
                  .map((m, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col gap-0.5 border-b border-border/60 last:border-0 pb-2 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold uppercase text-foreground">{m.kind}</span>
                        {m.kind === 'video' && m.duration != null && (
                          <span className="text-muted-foreground tabular-nums">{m.duration}s</span>
                        )}
                        {m.kind === 'canvas' && (
                          <span className="text-muted-foreground tabular-nums">
                            {m.width ?? '?'}×{m.height ?? '?'}
                          </span>
                        )}
                      </div>
                      {m.src ? (
                        <p className="text-muted-foreground truncate" title={m.src}>
                          {m.src}
                          {m.kind === 'video'
                            ? `${m.autoplay ? ' · autoplay' : ''}${m.loop ? ' · loop' : ''}${m.muted ? ' · muted' : ''}${m.poster ? ' · poster' : ''}`
                            : ''}
                        </p>
                      ) : (
                        <p className="text-muted-foreground truncate">{m.alt}</p>
                      )}
                    </div>
                  ))}
                <p className="text-muted-foreground text-pretty">
                  Canvas/WebGL rendering itself can’t be reproduced from CSS tokens — inventory and
                  dimensions above are the measured evidence.
                </p>
              </div>
            </Card>
          )}

          {((tokens.storyboards && tokens.storyboards.length > 0) ||
            (tokens.canvasAssets && tokens.canvasAssets.length > 0)) && (
            <Card className="p-6 space-y-4 min-w-0 lg:col-span-2">
              <SectionHeading className="font-mono text-xs uppercase text-accent">
                Scroll Storyboard &amp; Canvas Captures
              </SectionHeading>
              {tokens.storyboards && tokens.storyboards.length > 0 && (
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {tokens.storyboards
                    .filter((s) => s.url)
                    .map((s, idx) => (
                      <figure key={idx} className="min-w-0">
                        <Image
                          src={s.url as string}
                          alt={`Screenshot at scroll position ${s.scrollY} pixels`}
                          width={480}
                          height={300}
                          unoptimized
                          className="h-auto w-full border border-border object-cover"
                        />
                        <figcaption className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                          scroll {s.scrollY}px
                        </figcaption>
                      </figure>
                    ))}
                </div>
              )}
              {tokens.canvasAssets && tokens.canvasAssets.length > 0 && (
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {tokens.canvasAssets
                    .filter((c) => c.url)
                    .map((c, idx) => (
                      <figure key={idx} className="min-w-0">
                        <Image
                          src={c.url as string}
                          alt={`${c.label} element screenshot`}
                          width={480}
                          height={300}
                          unoptimized
                          className="h-auto w-full border border-border object-cover"
                        />
                        <figcaption className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                          {c.label}
                          {c.width && c.height ? ` · ${c.width}×${c.height}` : ''}
                        </figcaption>
                      </figure>
                    ))}
                </div>
              )}
              <p className="text-xs leading-relaxed text-muted-foreground">
                Captured during extraction — use these as visual rebuild references for sections and
                canvas/WebGL surfaces that CSS tokens alone can’t describe.
              </p>
            </Card>
          )}

          {tokens.motion.scroll.samples && tokens.motion.scroll.samples.length > 0 && (
            <Card className="p-6 space-y-4 min-w-0">
              <SectionHeading className="font-mono text-xs uppercase text-accent">
                Scroll-linked Style Changes
              </SectionHeading>
              <div className="space-y-2 text-xs font-mono">
                {tokens.motion.scroll.samples.slice(0, 6).map((s, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col gap-0.5 border-b border-border/60 last:border-0 pb-2 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground truncate">{s.selectorHint}</span>
                      <span className="text-muted-foreground tabular-nums shrink-0">@{s.scrollY}px</span>
                    </div>
                    <p className="text-muted-foreground truncate">
                      opacity {s.opacity} · transform {s.transform}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Extracted SVG Icons */}
      {icons.length > 0 && (
        <Card className="p-6 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <SectionHeading className="font-mono text-xs uppercase text-accent">
                Extracted SVG Icons ({icons.length})
              </SectionHeading>
              <span className="font-mono text-xs text-muted-foreground">
                Click any icon to copy clean SVG
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="text"
                  value={iconQuery}
                  onChange={(e) => setIconQuery(e.target.value)}
                  placeholder="Filter icons..."
                  aria-label="Filter extracted SVG icons"
                  className="h-8 w-36 sm:w-44 pl-8 font-mono text-xs"
                />
              </div>
              <div
                className="inline-flex items-center gap-1 rounded-sm border border-border bg-muted/50 p-0.5"
                role="group"
                aria-label="SVG preview surface"
              >
                {(['checker', 'light', 'dark'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSvgBg(mode)}
                    aria-pressed={svgBg === mode}
                    className={`px-2 py-1 rounded-sm font-mono text-[11px] uppercase transition-colors cursor-pointer ${
                      svgBg === mode
                        ? 'bg-card text-foreground shadow-xs font-semibold'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              <div
                className="inline-flex items-center gap-1 rounded-sm border border-border bg-muted/50 p-0.5"
                role="group"
                aria-label="SVG copy mode"
              >
                {(['svg', 'jsx'] as const).map((copyKind) => (
                  <button
                    key={copyKind}
                    type="button"
                    onClick={() => setSvgCopyMode(copyKind)}
                    aria-pressed={svgCopyMode === copyKind}
                    className={`px-2 py-1 rounded-sm font-mono text-[11px] uppercase transition-colors cursor-pointer ${
                      svgCopyMode === copyKind
                        ? 'bg-card text-foreground shadow-xs font-semibold'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {copyKind}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-9 lg:grid-cols-12 gap-2">
            {filteredIcons.map((icon, idx) => {
              const safeSvg = sanitizeSvgMarkup(icon.svg);
              if (!safeSvg) return null;
              const copyValue = svgCopyMode === 'jsx' ? toReactSvg(safeSvg) : safeSvg;
              const copySuffix = svgCopyMode === 'jsx' ? 'tsx' : 'svg';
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
                  title={`Copy ${icon.name}.${copySuffix}`}
                  onClick={() => onCopy(`svg-${idx}`, copyValue, `${icon.name}.${copySuffix}`)}
                  className={`group relative flex flex-col items-center justify-center gap-1.5 rounded-sm border border-border p-2.5 h-16 transition-all duration-150 ease-out hover:-translate-y-0.5 hover:border-accent/60 cursor-pointer ${cellSurface}`}
                >
                  <span
                    className="flex size-6 items-center justify-center [&>svg]:size-5 [&>svg]:max-w-full [&>svg]:max-h-full"
                    dangerouslySetInnerHTML={{ __html: safeSvg }}
                  />
                  <span
                    className={`w-full truncate text-center font-mono text-[11px] ${
                      svgBg === 'dark' ? 'text-zinc-200' : 'text-muted-foreground'
                    }`}
                  >
                    {copiedKey === `svg-${idx}` ? 'Copied!' : icon.name}
                  </span>
                </button>
              );
            })}
          </div>

          {icons.length > 24 && !iconQuery.trim() && (
            <div className="flex justify-center pt-1">
              <Button variant="outline" size="sm" onClick={() => setShowAllIcons((v) => !v)}>
                {showAllIcons ? 'Show fewer icons' : `Show all ${icons.length} icons`}
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* Responsive Breakpoint Mapping */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeading className="font-mono text-xs uppercase text-accent">
            Responsive Breakpoint Mapping
          </SectionHeading>
          <span className="font-mono text-xs text-muted-foreground">
            Desktop (1440px) vs Mobile (390px)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs tabular-nums">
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
                  <tr key={t.role} className="font-hover-row">
                    <td className="py-2 pl-2 font-semibold text-foreground">{t.role}</td>
                    <td className="py-2 text-foreground">{t.fontSizePx}px</td>
                    <td className="py-2 text-foreground">
                      {t.mobileFontSizePx ? `${t.mobileFontSizePx}px` : '—'}
                    </td>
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
        <Card className="p-6 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionHeading className="font-mono text-xs uppercase text-accent">
              Page Hierarchy &amp; Template Specs
            </SectionHeading>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {tokens.pageSpecs.length} template spec(s)
            </span>
          </div>
          <div className="grid gap-px bg-border border border-border md:grid-cols-3">
            {tokens.pageSpecs.map((spec) => (
              <div key={spec.url} className="bg-background p-4 space-y-2 min-w-0 overflow-hidden">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs uppercase font-semibold text-foreground">
                    {spec.type}
                  </span>
                  <Badge variant="muted">{spec.type}</Badge>
                </div>
                <p className="font-mono text-xs text-muted-foreground truncate" title={spec.url}>
                  {formatPageLabel(spec.url)}
                </p>
                <div className="text-xs font-mono text-muted-foreground space-y-0.5 pt-1 border-t border-border tabular-nums">
                  <p>
                    Colors: {spec.tokensCount.colors} · Type: {spec.tokensCount.typography}
                  </p>
                  <p>Components: {spec.tokensCount.components}</p>
                  {spec.uniqueTokens.length > 0 && (
                    <p className="text-accent text-xs truncate">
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
        <div className="flex items-center justify-between gap-2">
          <SectionHeading className="font-mono text-xs uppercase text-accent text-balance">
            {filteredLibrary.length > 0 ? 'Consolidated Component Library' : 'Component Blueprints'}
          </SectionHeading>
          {filteredLibrary.length > 0 && (
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {filteredLibrary.length} component(s) across {tokens.meta.pagesScanned.length} page(s)
            </span>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {filteredLibrary.length > 0
            ? filteredLibrary.map((lib) => {
                const bp = lib.canonical;
                return (
                  <Card key={lib.id} className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <CardHeading className="font-display text-2xl text-foreground">{lib.name}</CardHeading>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          {lib.usageCount} inst. · {lib.pages.length} pg
                        </span>
                        <Badge variant="muted">{lib.kind}</Badge>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <p className="font-mono text-xs text-muted-foreground text-pretty">{bp.layout}</p>
                      <p className="text-sm text-foreground text-pretty">{bp.anatomy.join(' → ')}</p>
                      <p className="font-mono text-xs text-muted-foreground text-pretty">{bp.responsiveNotes}</p>
                    </div>

                    {lib.variants.length > 0 && (
                      <div className="bg-muted/40 p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="text-accent uppercase tracking-wider">
                            Cross-Page Variants ({lib.variants.length})
                          </span>
                        </div>
                        <div className="space-y-2">
                          {lib.variants.map((v) => (
                            <div
                              key={v.id}
                              className="text-xs space-y-1 border-t border-border/50 pt-1.5 first:border-0 first:pt-0"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-medium text-foreground">
                                  {formatPageLabel(v.pageUrl)}
                                </span>
                                <span className="font-mono text-xs text-muted-foreground">
                                  {v.layout}
                                </span>
                              </div>
                              <ul className="list-disc pl-4 text-xs text-muted-foreground">
                                {v.differences.map((diff, dIdx) => (
                                  <li key={dIdx}>{diff}</li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {renderBlueprintJsxControls(lib.id, bp)}
                  </Card>
                );
              })
            : filteredComponents.map((bp) => (
                <Card key={bp.id} className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardHeading className="font-display text-2xl text-foreground">{bp.name}</CardHeading>
                    <div className="flex items-center gap-1.5">
                      {bp.sourcePage && (
                        <span className="font-mono text-xs text-muted-foreground">
                          {formatPageLabel(bp.sourcePage)}
                        </span>
                      )}
                      <Badge variant="muted">{bp.kind}</Badge>
                    </div>
                  </div>
                  <p className="font-mono text-xs text-muted-foreground text-pretty">{bp.layout}</p>
                  <p className="text-sm text-foreground text-pretty">{bp.anatomy.join(' → ')}</p>
                  <p className="font-mono text-xs text-muted-foreground text-pretty">{bp.responsiveNotes}</p>
                  {renderBlueprintJsxControls(bp.id, bp)}
                </Card>
              ))}
        </div>
      </section>

      {/* Cross-Page Drift */}
      {(tokens.synthesis.drift !== undefined || tokens.meta.pagesScanned.length > 1) && (
        <section className="space-y-3" aria-label="Cross-page design system drift">
          <div className="flex items-center justify-between">
            <SectionHeading className="font-mono text-xs uppercase text-accent">
              Cross-Page Design Drift
            </SectionHeading>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {(tokens.synthesis.drift ?? []).length} issue(s) across {tokens.meta.pagesScanned.length} page(s)
            </span>
          </div>

          {(tokens.synthesis.drift ?? []).length === 0 ? (
            <Card className="p-5">
              <p className="font-mono text-xs text-muted-foreground">
                Consistent across all {tokens.meta.pagesScanned.length} scanned pages — no token or
                component drift detected.
              </p>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {(tokens.synthesis.drift ?? []).map((item, idx) => (
                <Card key={`${item.tokenType}-${item.tokenName}-${idx}`} className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          item.severity === 'high'
                            ? 'accent'
                            : item.severity === 'medium'
                              ? 'default'
                              : 'muted'
                        }
                      >
                        {item.severity}
                      </Badge>
                      <span className="font-mono text-xs uppercase text-muted-foreground">
                        {item.tokenType}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {item.tokenName}
                    </span>
                  </div>

                  <div className="space-y-1 border-y border-border py-2 font-mono text-xs">
                    {item.pages.map((p) => (
                      <div
                        key={`${p.url}-${p.value}`}
                        className="flex items-center justify-between gap-3"
                      >
                        <span className="truncate text-muted-foreground" title={p.url}>
                          {formatPageLabel(p.url)}
                        </span>
                        <span className="shrink-0 text-foreground">{p.value}</span>
                      </div>
                    ))}
                  </div>

                  <p className="text-xs leading-relaxed text-muted-foreground text-pretty">
                    {item.recommendation}
                  </p>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Version Snapshots */}
      <section className="space-y-3" aria-label="Design system version history">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <SectionHeading className="font-mono text-xs uppercase text-accent text-balance">
              Design System Version Snapshots
            </SectionHeading>
            <p className="text-xs text-muted-foreground text-pretty">
              Track design system evolution and store point-in-time revisions.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={onCreateSnapshot}>
            {snapshotSuccess ? <Check className="size-3.5" aria-hidden="true" /> : null}
            {snapshotSuccess ? 'Snapshot created!' : 'Create snapshot (v1.x)'}
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          {versions.map((ver) => (
            <Card key={ver.id} className="p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                  {ver.versionNumber}
                </span>
                <Badge variant="muted">Saved</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{ver.changeSummary}</p>
              <p className="font-mono text-[11px] text-muted-foreground tabular-nums" suppressHydrationWarning>
                {ver.createdAt.slice(0, 10)}
              </p>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
