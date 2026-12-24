'use client';

import type { DesignFinding, TokensPayload, WcagAuditSummary } from '@tokenlift/extractor/browser';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Badge } from '../ui/badge';
import { Card } from '../ui/card';

interface ResultAuditTabProps {
  tokens: TokensPayload;
  wcagAudit: WcagAuditSummary;
  findings: DesignFinding[];
}

export function ResultAuditTab({ tokens, wcagAudit, findings }: ResultAuditTabProps) {
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'warning' | 'info'>('all');

  const filteredFindings = useMemo(() => {
    if (severityFilter === 'all') return findings;
    return findings.filter((f) => f.severity === severityFilter);
  }, [findings, severityFilter]);

  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (Math.max(0, Math.min(100, wcagAudit.scorePct)) / 100) * circumference;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6 space-y-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-3xl text-foreground">WCAG 2.2 Contrast Audit</h2>
              <p className="text-xs text-muted-foreground">
                Automated foreground/surface ratio verification across extracted semantic roles
              </p>
            </div>

            <div className="flex items-center gap-3">
              {/* Circular SVG Progress Gauge (#73) */}
              <div className="relative flex size-16 items-center justify-center shrink-0">
                <svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden="true">
                  <circle
                    cx="32"
                    cy="32"
                    r={radius}
                    fill="none"
                    stroke="var(--border)"
                    strokeWidth="4.5"
                  />
                  <motion.circle
                    cx="32"
                    cy="32"
                    r={radius}
                    fill="none"
                    stroke={wcagAudit.scorePct >= 80 ? 'var(--success)' : 'var(--accent)'}
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    initial={{ strokeDashoffset: circumference }}
                    animate={{ strokeDashoffset: strokeOffset }}
                    transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                  />
                </svg>
                <span className="absolute font-mono text-xs font-semibold text-foreground tabular-nums">
                  {wcagAudit.scorePct}%
                </span>
              </div>

              <Badge variant={wcagAudit.scorePct >= 80 ? 'success' : 'accent'}>
                {wcagAudit.scorePct}% AA Passed ({wcagAudit.passedCount}/{wcagAudit.totalChecked})
              </Badge>
              {wcagAudit.auditVersion === 2 ? (
                <Badge variant="muted">
                  {wcagAudit.measuredPairsCount ?? 0} measured · {wcagAudit.estimatedPairsCount ?? 0} estimated
                </Badge>
              ) : null}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs tabular-nums">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th scope="col" className="pb-2 font-normal">Pair</th>
                  <th scope="col" className="pb-2 font-normal">Swatches</th>
                  <th scope="col" className="pb-2 font-normal">Ratio</th>
                  <th scope="col" className="pb-2 font-normal">WCAG AA</th>
                  <th scope="col" className="pb-2 font-normal">AAA</th>
                  <th scope="col" className="pb-2 font-normal">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {wcagAudit.pairs.map((pair) => (
                  <tr key={pair.id} className="font-hover-row">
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
                    <td className="py-2.5">
                      <Badge variant={pair.estimated ? 'muted' : 'success'}>
                        {pair.estimated ? 'Estimated' : 'Measured'}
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
          <div className="grid grid-cols-2 gap-px bg-border font-mono text-xs tabular-nums">
            <div className="bg-muted/35 p-3">
              <p className="text-xs text-muted-foreground">Stylesheets</p>
              <p className="text-lg font-semibold text-foreground">
                {tokens.cssStats?.totalStylesheets ?? tokens.meta.stylesheetsLoaded}
              </p>
            </div>
            <div className="bg-muted/35 p-3">
              <p className="text-xs text-muted-foreground">CSS Rules</p>
              <p className="text-lg font-semibold text-foreground">
                {tokens.cssStats?.totalRules ?? '—'}
              </p>
            </div>
            <div className="bg-muted/35 p-3">
              <p className="text-xs text-muted-foreground">Declarations</p>
              <p className="text-lg font-semibold text-foreground">
                {tokens.cssStats?.totalDeclarations ?? '—'}
              </p>
            </div>
            <div className="bg-muted/35 p-3">
              <p className="text-xs text-muted-foreground">!important</p>
              <p className="text-lg font-semibold text-foreground">
                {tokens.cssStats?.importantCount ?? 0}
              </p>
            </div>
            <div className="bg-muted/35 p-3">
              <p className="text-xs text-muted-foreground">CSS Variables</p>
              <p className="text-lg font-semibold text-foreground">
                {tokens.cssStats?.customPropertiesCount ?? Object.keys(tokens.cssVariables).length}
              </p>
            </div>
            <div className="bg-muted/35 p-3">
              <p className="text-xs text-muted-foreground">Peak z-index</p>
              <p className="text-lg font-semibold text-foreground">
                {tokens.cssStats?.maxZIndex ??
                  tokens.layout.zIndexLayers[tokens.layout.zIndexLayers.length - 1] ??
                  0}
              </p>
            </div>
          </div>
        </Card>
      </div>

      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-3xl text-foreground">Quality Findings &amp; Linter</h2>
            <Badge variant="muted">{findings.length} check(s)</Badge>
          </div>
          {findings.length > 0 && (
            <div
              role="group"
              aria-label="Filter findings by severity"
              className="inline-flex flex-wrap gap-1 rounded-sm border border-border bg-muted/50 p-0.5 font-mono text-[11px]"
            >
              {(['all', 'critical', 'warning', 'info'] as const).map((sev) => {
                const active = severityFilter === sev;
                return (
                  <button
                    key={sev}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSeverityFilter(sev)}
                    className={`relative rounded-sm px-2.5 py-1 uppercase transition-colors cursor-pointer ${
                      active
                        ? 'text-foreground font-semibold'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="audit-severity-pill"
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute inset-0 rounded-sm bg-card shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{sev}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {filteredFindings.length === 0 ? (
          <p className="font-mono text-xs text-muted-foreground">
            {findings.length === 0
              ? 'No contrast, spacing-drift, radius-sprawl, or motion performance warnings detected.'
              : `No ${severityFilter} findings in this extraction.`}
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {filteredFindings.map((finding) => (
              <div
                key={finding.id}
                className="bg-muted/40 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge
                    variant={
                      finding.severity === 'critical'
                        ? 'destructive'
                        : finding.severity === 'warning'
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
                <p className="text-xs text-muted-foreground text-pretty">{finding.detail}</p>
                <p className="font-mono text-[11px] text-foreground/85 border-t border-border pt-2">
                  Fix: {finding.recommendation}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {tokens.designMdLint && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-display text-3xl text-foreground">DESIGN.md Grounding Lint</h2>
              <p className="text-xs text-muted-foreground">
                Every YAML front-matter color and type size checked against measured tokens
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={tokens.designMdLint.passed ? 'success' : 'destructive'}>
                {tokens.designMdLint.passed ? 'Grounded' : 'Review needed'}
              </Badge>
              <Badge variant="muted" className="tabular-nums">
                {tokens.designMdLint.score}/100 · {tokens.designMdLint.checkedTokens} checked
              </Badge>
            </div>
          </div>
          {tokens.designMdLint.issues.length === 0 ? (
            <p className="font-mono text-xs text-muted-foreground">
              All emitted DESIGN.md tokens match values observed on the source site.
            </p>
          ) : (
            <ul className="space-y-2">
              {tokens.designMdLint.issues.map((issue, idx) => (
                <li key={`${issue.rule}-${idx}`} className="bg-muted/40 p-3 space-y-1">
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <Badge variant={issue.level === 'error' ? 'destructive' : 'accent'}>
                      {issue.level}
                    </Badge>
                    <span className="text-muted-foreground">{issue.rule}</span>
                  </div>
                  <p className="text-xs text-muted-foreground text-pretty">{issue.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {(tokens.visualAudit || tokens.brand || tokens.cssStats?.cssCoveragePct != null) && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl text-foreground">Capture Integrity &amp; Visual Cross-Check</h2>
            {tokens.cssStats?.cssCoveragePct != null && (
              <Badge variant="muted">{tokens.cssStats.cssCoveragePct}% CSS covered</Badge>
            )}
          </div>
          {tokens.brand && (
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground border-b border-border pb-3">
              <Badge variant="accent">Brand identity</Badge>
              <span>Logo score {tokens.brand.logoScore} ({tokens.brand.logoReason ?? 'none'})</span>
              {tokens.brand.logoFormat ? <span>· {tokens.brand.logoFormat}</span> : null}
              {tokens.brand.iconUrls.length > 0 ? <span>· {tokens.brand.iconUrls.length} icon assets</span> : null}
            </div>
          )}
          {tokens.visualAudit && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                <Badge variant={tokens.visualAudit.coveragePct >= 80 ? 'success' : 'accent'}>
                  {tokens.visualAudit.coveragePct}% visual corroboration
                </Badge>
                <span className="text-muted-foreground">
                  {tokens.visualAudit.gaps.length} gap(s)
                </span>
              </div>
              {tokens.visualAudit.gaps.map((gap) => (
                <div key={`${gap.category}-${gap.detail}`} className="bg-muted/40 p-3 space-y-1">
                  <p className="font-mono text-xs font-semibold text-foreground">{gap.category}</p>
                  <p className="text-xs text-muted-foreground text-pretty">{gap.detail}</p>
                  <p className="font-mono text-[11px] text-foreground/85">Fix: {gap.recommendation}</p>
                </div>
              ))}
              {tokens.visualAudit.notes.map((note) => (
                <p key={note} className="font-mono text-[11px] text-muted-foreground">{note}</p>
              ))}
            </div>
          )}
        </Card>
      )}

      {tokens.darkModeColors && tokens.darkModeColors.length > 0 && (
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl text-foreground">Detected Dark Mode Overrides</h2>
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
  );
}
