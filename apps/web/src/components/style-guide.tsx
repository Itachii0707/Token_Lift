'use client';

import type { TokensPayload } from '@tokenlift/extractor/browser';
import { Check, Copy, Monitor, Moon, RotateCcw, Smartphone, Sun } from 'lucide-react';
import { useState } from 'react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 0.5;
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function StyleGuide({ tokens }: { tokens: TokensPayload }) {
  const [darkPreview, setDarkPreview] = useState(false);
  const [frameWidth, setFrameWidth] = useState<'desktop' | 'mobile'>('desktop');
  const [specimenInput, setSpecimenInput] = useState('name@company.com');
  const [customAccent, setCustomAccent] = useState<string | null>(null);
  const [customRadiusPx, setCustomRadiusPx] = useState<number | null>(null);
  const [copiedCss, setCopiedCss] = useState(false);

  const surfacePrimary = tokens.colors.find((c) => c.role === 'surface-primary')?.hex ?? '#ffffff';
  const surfaceSecondary = tokens.colors.find((c) => c.role === 'surface-secondary')?.hex ?? surfacePrimary;
  const textPrimary = tokens.colors.find((c) => c.role === 'text-primary')?.hex ?? '#111111';
  const textMuted = tokens.colors.find((c) => c.role === 'text-muted')?.hex ?? '#666666';
  const extractedAccent = tokens.colors.find((c) => c.role === 'accent-primary')?.hex ?? '#f25820';
  const borderSubtle = tokens.colors.find((c) => c.role === 'border-subtle')?.hex ?? '#d4d4d8';

  const accentPrimary = customAccent ?? extractedAccent;
  const extractedRadiusRaw = tokens.layout.radii[0]?.value ?? '4px';
  const extractedRadiusNum = Number.parseInt(extractedRadiusRaw, 10);
  const defaultRadiusNum = Number.isFinite(extractedRadiusNum) ? Math.min(24, Math.max(0, extractedRadiusNum)) : 4;
  const radius = customRadiusPx !== null ? `${customRadiusPx}px` : extractedRadiusRaw;
  const pickerHex = /^#[0-9a-fA-F]{6}$/.test(accentPrimary) ? accentPrimary : '#c2410c';
  const hasOverrides = customAccent !== null || customRadiusPx !== null;

  const copyCustomCss = async () => {
    const css = `:root {\n  --surface-primary: ${surfacePrimary};\n  --surface-secondary: ${surfaceSecondary};\n  --text-primary: ${textPrimary};\n  --accent-primary: ${accentPrimary};\n  --radius-base: ${radius};\n}\n`;
    try {
      await navigator.clipboard?.writeText(css);
      setCopiedCss(true);
      setTimeout(() => setCopiedCss(false), 1800);
    } catch {
      // clipboard blocked in headless test environments
    }
  };

  const bg = darkPreview ? '#111214' : surfacePrimary;
  const isDarkBg = relativeLuminance(bg) < 0.35;
  const cardBg = darkPreview ? '#191b1f' : surfaceSecondary;
  const fg = darkPreview
    ? '#f3f4f6'
    : contrastRatio(bg, textPrimary) >= 4.5
      ? textPrimary
      : isDarkBg
        ? '#f4f4f5'
        : '#111111';
  const mutedFg = darkPreview
    ? '#a1a1aa'
    : contrastRatio(bg, textMuted) >= 3.5
      ? textMuted
      : isDarkBg
        ? '#a1a1aa'
        : '#52525b';
  const accentFg = relativeLuminance(accentPrimary) > 0.35 ? '#111111' : '#ffffff';
  const linkColor = contrastRatio(bg, accentPrimary) >= 3.0 ? accentPrimary : fg;
  const isDarkCard = relativeLuminance(cardBg) < 0.35;
  const cardFg = contrastRatio(cardBg, fg) >= 4.5 ? fg : isDarkCard ? '#f4f4f5' : '#111111';
  const cardMutedFg = contrastRatio(cardBg, mutedFg) >= 3.5 ? mutedFg : isDarkCard ? '#a1a1aa' : '#52525b';
  const border = darkPreview || isDarkBg ? 'rgba(255,255,255,0.16)' : borderSubtle;
  const liveContrast = contrastRatio(bg, fg).toFixed(2);

  const displayFont = tokens.fonts.families[0] || 'system-ui, sans-serif';
  const bodyFont = tokens.fonts.families[1] || tokens.fonts.families[0] || 'system-ui, sans-serif';
  const h1Spec = tokens.fonts.scale.find((t) => t.role === 'h1');
  const bodySpec = tokens.fonts.scale.find((t) => t.role === 'body');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">Live Specimen</p>
            <Badge variant={Number(liveContrast) >= 4.5 ? 'success' : 'warning'}>
              {liveContrast}:1 {Number(liveContrast) >= 4.5 ? 'AA' : 'Below AA'}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Rendered exclusively with extracted tokens from {tokens.meta.title}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-sm border border-border bg-muted/50 p-0.5"
            role="group"
            aria-label="Specimen frame width"
          >
            <button
              type="button"
              onClick={() => setFrameWidth('desktop')}
              aria-pressed={frameWidth === 'desktop'}
              className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 font-mono text-[11px] transition-colors cursor-pointer ${
                frameWidth === 'desktop'
                  ? 'bg-card text-foreground font-semibold shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Monitor className="size-3.5" aria-hidden="true" />
              Desktop
            </button>
            <button
              type="button"
              onClick={() => setFrameWidth('mobile')}
              aria-pressed={frameWidth === 'mobile'}
              className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 font-mono text-[11px] transition-colors cursor-pointer ${
                frameWidth === 'mobile'
                  ? 'bg-card text-foreground font-semibold shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Smartphone className="size-3.5" aria-hidden="true" />
              390px
            </button>
          </div>

          <Button variant="outline" size="sm" onClick={() => setDarkPreview((v) => !v)}>
            {darkPreview ? <Sun className="size-3.5" aria-hidden="true" /> : <Moon className="size-3.5" aria-hidden="true" />}
            {darkPreview ? 'Light specimen' : 'Dark specimen'}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-border bg-muted/30 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-5">
          <label className="inline-flex items-center gap-2 font-mono text-xs text-foreground">
            <span className="text-muted-foreground">Accent</span>
            <input
              type="color"
              aria-label="Custom accent color"
              value={pickerHex}
              onChange={(e) => setCustomAccent(e.target.value)}
              className="h-6 w-8 cursor-pointer rounded-sm border border-border bg-transparent p-0"
            />
            <span className="tabular-nums">{pickerHex}</span>
          </label>
          <label className="inline-flex items-center gap-2 font-mono text-xs text-foreground">
            <span className="text-muted-foreground">Radius</span>
            <input
              type="range"
              aria-label="Custom corner radius"
              min={0}
              max={24}
              step={2}
              value={customRadiusPx ?? defaultRadiusNum}
              onChange={(e) => setCustomRadiusPx(Number(e.target.value))}
              className="w-24 accent-[var(--accent)] cursor-pointer"
            />
            <span className="w-10 tabular-nums">{radius}</span>
          </label>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void copyCustomCss()}>
            {copiedCss ? (
              <Check className="size-3.5 text-success" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5" aria-hidden="true" />
            )}
            {copiedCss ? 'Copied CSS' : 'Copy Custom CSS'}
          </Button>
          {hasOverrides && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setCustomAccent(null);
                setCustomRadiusPx(null);
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Reset
            </Button>
          )}
        </div>
      </div>

      <div
        className={`border border-border p-6 sm:p-8 transition-[background-color,color,max-width] duration-200 mx-auto ${
          frameWidth === 'mobile' ? 'max-w-[390px]' : 'w-full'
        }`}
        style={{
          backgroundColor: bg,
          color: fg,
          fontFamily: bodyFont,
          borderRadius: radius,
        }}
      >
        <div className="max-w-3xl space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="px-2.5 py-1 text-xs font-medium"
              style={{
                backgroundColor: accentPrimary,
                color: accentFg,
                borderRadius: radius,
              }}
            >
              Primary Badge
            </span>
            <span
              className="px-2.5 py-1 text-xs font-medium border"
              style={{
                borderColor: border,
                color: mutedFg,
                borderRadius: radius,
              }}
            >
              {tokens.layout.baseGridPx}px Grid · {radius} Radius
            </span>
          </div>

          <h2
            className="text-balance"
            style={{
              fontFamily: displayFont,
              fontSize:
                frameWidth === 'mobile' && h1Spec?.mobileFontSizePx
                  ? `${h1Spec.mobileFontSizePx}px`
                  : h1Spec
                    ? `${Math.min(h1Spec.fontSizePx, 52)}px`
                    : '44px',
              fontWeight: h1Spec?.fontWeight ?? 600,
              lineHeight: h1Spec?.lineHeight ?? '1.08',
              letterSpacing: h1Spec?.letterSpacing ?? '-0.02em',
            }}
          >
            {h1Spec?.sampleText || 'Specimen Display Headline'}
          </h2>

          <p
            className="text-pretty"
            style={{
              fontSize: bodySpec ? `${bodySpec.fontSizePx}px` : '16px',
              lineHeight: bodySpec?.lineHeight ?? '1.6',
              color: mutedFg,
            }}
          >
            {tokens.synthesis.designPhilosophy}{' '}
            <a
              href="#specimen-link"
              onClick={(e) => e.preventDefault()}
              style={{ color: linkColor, textDecoration: 'underline' }}
            >
              Inline token link
            </a>
            .
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="px-5 py-2.5 text-sm font-medium transition-opacity hover:opacity-90 active:scale-[0.985] cursor-pointer"
              style={{
                backgroundColor: accentPrimary,
                color: accentFg,
                borderRadius: radius,
              }}
            >
              Primary Action
            </button>
            <button
              type="button"
              className="px-5 py-2.5 text-sm font-medium border transition-opacity hover:opacity-80 active:scale-[0.985] cursor-pointer"
              style={{
                backgroundColor: cardBg,
                color: fg,
                borderColor: border,
                borderRadius: radius,
              }}
            >
              Secondary Action
            </button>
          </div>

          <div className={`grid gap-4 pt-2 ${frameWidth === 'mobile' ? 'grid-cols-1' : 'sm:grid-cols-2'}`}>
            <div
              className="p-5 border space-y-2"
              style={{
                backgroundColor: cardBg,
                color: cardFg,
                borderColor: border,
                borderRadius: radius,
                boxShadow: tokens.layout.shadows[0]?.value,
              }}
            >
              <p className="text-sm font-semibold">Sample Surface Card</p>
              <p className="text-xs" style={{ color: cardMutedFg }}>
                Uses extracted card background, subtle border, and primary elevation shadow.
              </p>
            </div>
            <div
              className="p-5 border space-y-2"
              style={{
                backgroundColor: cardBg,
                color: cardFg,
                borderColor: border,
                borderRadius: radius,
              }}
            >
              <label htmlFor="specimen-input-demo" className="block text-xs font-medium" style={{ color: cardMutedFg }}>
                Specimen Input
              </label>
              <input
                id="specimen-input-demo"
                type="text"
                value={specimenInput}
                onChange={(e) => setSpecimenInput(e.target.value)}
                className="w-full px-3 py-2 text-sm border bg-transparent"
                style={{
                  borderColor: border,
                  borderRadius: radius,
                  color: cardFg,
                }}
              />
            </div>
          </div>

          <div className="pt-4 border-t space-y-2" style={{ borderColor: border }}>
            <p className="text-xs uppercase tracking-wider" style={{ color: mutedFg }}>
              Extracted Type Scale
            </p>
            {tokens.fonts.scale.slice(0, 6).map((t, idx) => (
              <div
                key={`${t.role}-${idx}`}
                className="flex items-baseline justify-between gap-4 py-1 border-b"
                style={{ borderColor: border }}
              >
                <span className="text-xs font-mono tabular-nums" style={{ color: mutedFg }}>
                  {t.role} ({t.fontSizePx}px / {t.fontWeight})
                </span>
                <span
                  className="truncate"
                  style={{
                    fontFamily: t.fontFamily,
                    fontSize: `${Math.min(t.fontSizePx, 28)}px`,
                    fontWeight: t.fontWeight,
                  }}
                >
                  {t.sampleText || 'The quick brown fox'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
