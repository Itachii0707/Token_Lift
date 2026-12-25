'use client';

import { buildWcagAudit, colorDifference, computeDriftScore, normalizeColor, type TokensPayload } from '@tokenlift/extractor/browser';
import { ArrowLeftRight } from 'lucide-react';
import { motion } from 'motion/react';
import Image from 'next/image';
import { useId, useMemo, useState } from 'react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card } from './ui/card';

export interface CompareItem {
  id: string;
  title: string;
  url: string;
  tokens: TokensPayload;
  screenshotUrl?: string | null;
}

export function CompareView({ items }: { items: CompareItem[] }) {
  const [leftId, setLeftId] = useState(items[0]?.id ?? '');
  const [rightId, setRightId] = useState(items[1]?.id ?? items[0]?.id ?? '');
  const [swapCount, setSwapCount] = useState(0);
  const leftSelectId = useId();
  const rightSelectId = useId();

  const left = items.find((i) => i.id === leftId);
  const right = items.find((i) => i.id === rightId);

  const drift = useMemo(
    () => (left && right ? computeDriftScore(left.tokens, right.tokens) : null),
    [left, right]
  );

  const colorMatches = useMemo(() => {
    if (!left || !right) return [];
    return left.tokens.colors.slice(0, 6).map((a) => {
      const b = right.tokens.colors.find((c) => c.role === a.role);
      const na = normalizeColor(a.hex);
      const nb = b ? normalizeColor(b.hex) : null;
      const deltaE = na && nb ? Math.round(colorDifference(na, nb) * 100) / 100 : null;
      return { role: a.role, left: a.hex, right: b?.hex, deltaE };
    });
  }, [left, right]);

  const metrics = useMemo(() => {
    if (!left || !right) return [];
    const leftAudit = left.tokens.wcagAudit ?? buildWcagAudit(left.tokens.colors);
    const rightAudit = right.tokens.wcagAudit ?? buildWcagAudit(right.tokens.colors);
    const leftH1 = left.tokens.fonts.scale.find((t) => t.role === 'h1')?.fontSizePx;
    const rightH1 = right.tokens.fonts.scale.find((t) => t.role === 'h1')?.fontSizePx;
    const leftBody = left.tokens.fonts.scale.find((t) => t.role === 'body')?.fontSizePx;
    const rightBody = right.tokens.fonts.scale.find((t) => t.role === 'body')?.fontSizePx;

    return [
      {
        label: 'Primary Font',
        a: left.tokens.fonts.families[0] ?? 'system-ui',
        b: right.tokens.fonts.families[0] ?? 'system-ui',
      },
      {
        label: 'H1 / Body Scale',
        a: `${leftH1 ? `${leftH1}px` : '—'} / ${leftBody ? `${leftBody}px` : '—'}`,
        b: `${rightH1 ? `${rightH1}px` : '—'} / ${rightBody ? `${rightBody}px` : '—'}`,
      },
      {
        label: 'Base Spacing Grid',
        a: `${left.tokens.layout.baseGridPx}px`,
        b: `${right.tokens.layout.baseGridPx}px`,
      },
      {
        label: 'WCAG AA Score',
        a: `${leftAudit.scorePct}% (${leftAudit.passedCount}/${leftAudit.totalChecked})`,
        b: `${rightAudit.scorePct}% (${rightAudit.passedCount}/${rightAudit.totalChecked})`,
      },
      {
        label: 'Palette & Radii',
        a: `${left.tokens.colors.length} colors · ${left.tokens.layout.radii[0]?.value ?? '0px'}`,
        b: `${right.tokens.colors.length} colors · ${right.tokens.layout.radii[0]?.value ?? '0px'}`,
      },
      {
        label: 'Motion Deltas',
        a: `${left.tokens.motion.interactions.length} deltas · ${left.tokens.motion.durations[0]?.value ?? '—'}`,
        b: `${right.tokens.motion.interactions.length} deltas · ${right.tokens.motion.durations[0]?.value ?? '—'}`,
      },
    ];
  }, [left, right]);

  if (items.length < 2) {
    return (
      <Card className="p-8 text-center space-y-2">
        <p className="font-display text-3xl text-foreground">Need two finished extractions</p>
        <p className="text-sm text-muted-foreground text-pretty">
          Run at least two website extractions from your dashboard to compare palettes, type scales,
          and motion side by side.
        </p>
      </Card>
    );
  }

  const swapSystems = () => {
    setLeftId(rightId);
    setRightId(leftId);
    setSwapCount((c) => c + 1);
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
        <div className="space-y-1.5">
          <label
            htmlFor={leftSelectId}
            className="font-mono text-xs uppercase text-muted-foreground"
          >
            Left System (A)
          </label>
          <select
            id={leftSelectId}
            value={leftId}
            onChange={(e) => setLeftId(e.target.value)}
            className="h-10 w-full rounded-sm border border-border bg-card px-3 font-mono text-xs text-foreground"
          >
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title} ({item.url})
              </option>
            ))}
          </select>
        </div>

        <Button
          type="button"
          variant="outline"
          size="md"
          onClick={swapSystems}
          aria-label="Swap left and right design systems"
          className="shrink-0"
        >
          <motion.span
            key={swapCount}
            initial={{ rotate: 180 }}
            animate={{ rotate: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="inline-flex"
          >
            <ArrowLeftRight className="size-4" aria-hidden="true" />
          </motion.span>
          <span className="sm:hidden">Swap A ↔ B</span>
        </Button>

        <div className="space-y-1.5">
          <label
            htmlFor={rightSelectId}
            className="font-mono text-xs uppercase text-muted-foreground"
          >
            Right System (B)
          </label>
          <select
            id={rightSelectId}
            value={rightId}
            onChange={(e) => setRightId(e.target.value)}
            className="h-10 w-full rounded-sm border border-border bg-card px-3 font-mono text-xs text-foreground"
          >
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title} ({item.url})
              </option>
            ))}
          </select>
        </div>
      </div>

      {drift && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs uppercase text-muted-foreground">Token drift score</span>
            <Badge variant={drift.score <= 10 ? 'success' : 'accent'}>
              {drift.score}/100 · {drift.changes.length} change(s)
            </Badge>
          </div>
          {colorMatches.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th scope="col" className="pb-2 font-normal">Role</th>
                    <th scope="col" className="pb-2 font-normal">A</th>
                    <th scope="col" className="pb-2 font-normal">B</th>
                    <th scope="col" className="pb-2 font-normal">ΔE (CIEDE2000)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {colorMatches.map((m) => (
                    <tr key={m.role} className="font-hover-row">
                      <td className="py-2 text-foreground">{m.role}</td>
                      <td className="py-2">{m.left}</td>
                      <td className="py-2">{m.right ?? '—'}</td>
                      <td className="py-2">{m.deltaE ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {left && right && (
        <div className="grid gap-4 sm:grid-cols-2">
          {[left, right].map((entry, idx) => (
            <Card key={entry.id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 truncate font-mono text-xs text-foreground">
                  {idx === 0 ? 'A · ' : 'B · '}
                  {entry.title}
                </p>
                {entry.tokens.visualAudit?.screenshotMatchPct != null ? (
                  <Badge variant="muted" className="tabular-nums">
                    Palette match {entry.tokens.visualAudit.screenshotMatchPct}%
                  </Badge>
                ) : null}
              </div>
              {entry.screenshotUrl ? (
                <Image
                  src={entry.screenshotUrl}
                  alt={`Desktop screenshot of ${entry.title}`}
                  width={1280}
                  height={540}
                  sizes="(max-width: 1024px) 100vw, 512px"
                  className="w-full rounded-sm border border-border object-cover object-top max-h-[420px]"
                />
              ) : (
                <div className="flex h-40 items-center justify-center rounded-sm border border-border bg-muted/35 px-4 text-center font-mono text-xs text-muted-foreground">
                  No screenshot captured for this extraction
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {left && right && (
        <>
          <div className="grid gap-px bg-border border border-border grid-cols-1 lg:grid-cols-2">
            {[left, right].map((entry, idx) => (
              <motion.div
                key={`${entry.id}-${idx}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                className="bg-card p-6 space-y-6"
              >
                <div className="space-y-1.5 border-b border-border pb-4 lg:min-h-[6.75rem]">
                  <div>
                    <Badge variant={idx === 0 ? 'accent' : 'default'}>
                      {idx === 0 ? 'System A' : 'System B'}
                    </Badge>
                  </div>
                  <h2 className="font-display text-3xl text-foreground line-clamp-2">{entry.title}</h2>
                  <p className="font-mono text-xs text-muted-foreground truncate">{entry.url}</p>
                </div>

                <div className="space-y-2">
                  <p className="font-mono text-xs uppercase text-muted-foreground">
                    Palette
                  </p>
                  <div className="grid grid-cols-6 gap-1.5">
                    {entry.tokens.colors.slice(0, 6).map((c, ci) => (
                      <div key={ci} className="space-y-1">
                        <div
                          className="h-8 rounded-sm border border-border"
                          style={{ backgroundColor: c.hex }}
                          title={`${c.role}: ${c.hex}`}
                        />
                        <p className="font-mono text-[11px] text-muted-foreground truncate tabular-nums">
                          {c.hex}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 text-xs font-mono tabular-nums">
                  <p className="uppercase text-muted-foreground">
                    Typography &amp; Grid
                  </p>
                  <p>Fonts: {entry.tokens.fonts.families.join(', ') || 'system-ui'}</p>
                  <p>Base grid: {entry.tokens.layout.baseGridPx}px</p>
                  <p>Radii: {entry.tokens.layout.radii.map((r) => r.value).join(', ') || '0px'}</p>
                  <p>
                    H1 / Body:{' '}
                    {(() => {
                      const h1 = entry.tokens.fonts.scale.find((t) => t.role === 'h1')?.fontSizePx;
                      const body = entry.tokens.fonts.scale.find((t) => t.role === 'body')?.fontSizePx;
                      return `${h1 ? `${h1}px` : '—'} / ${body ? `${body}px` : '—'}`;
                    })()}
                  </p>
                </div>

                <div className="space-y-2 text-xs font-mono">
                  <p className="uppercase text-muted-foreground">
                    Motion &amp; Components
                  </p>
                  <p>
                    Easings: {entry.tokens.motion.easings.map((e) => e.value).slice(0, 2).join(', ') || 'none'}
                  </p>
                  <p className="tabular-nums">
                    Hover/Focus deltas: {entry.tokens.motion.interactions.length}
                  </p>
                  <p>Blueprints: {entry.tokens.components.map((b) => b.kind).join(', ') || 'none'}</p>
                </div>
              </motion.div>
            ))}
          </div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          >
            <Card className="p-6 space-y-4">
              <p className="font-mono text-xs uppercase text-accent">
                Quantitative Spec Diff
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th scope="col" className="pb-2 font-normal">Metric</th>
                      <th scope="col" className="pb-2 font-normal">System A ({left.title})</th>
                      <th scope="col" className="pb-2 font-normal">System B ({right.title})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {metrics.map((row) => (
                      <tr key={row.label} className="font-hover-row">
                        <td className="py-2.5 pl-2 font-semibold text-foreground">{row.label}</td>
                        <td className="py-2.5 text-foreground">{row.a}</td>
                        <td className="py-2.5 text-foreground">{row.b}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </motion.div>
        </>
      )}
    </div>
  );
}
