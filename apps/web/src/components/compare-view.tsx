'use client';

import type { TokensPayload } from '@tokenlift/extractor/browser';
import { useState } from 'react';
import { Badge } from './ui/badge';
import { Card } from './ui/card';

export interface CompareItem {
  id: string;
  title: string;
  url: string;
  tokens: TokensPayload;
}

export function CompareView({ items }: { items: CompareItem[] }) {
  const [leftId, setLeftId] = useState(items[0]?.id ?? '');
  const [rightId, setRightId] = useState(items[1]?.id ?? items[0]?.id ?? '');

  const left = items.find((i) => i.id === leftId);
  const right = items.find((i) => i.id === rightId);

  if (items.length < 2) {
    return (
      <Card className="p-8 text-center space-y-2">
        <p className="font-display text-3xl text-foreground">Need two finished extractions</p>
        <p className="text-sm text-muted-foreground">
          Run at least two website extractions from your dashboard to compare palettes, type scales, and motion side by side.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground">
            Left System (A)
          </label>
          <select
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
        <div className="space-y-1.5">
          <label className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground">
            Right System (B)
          </label>
          <select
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

      {left && right && (
        <div className="grid gap-px bg-border border border-border grid-cols-1 lg:grid-cols-2">
          {[left, right].map((entry, idx) => (
            <div key={`${entry.id}-${idx}`} className="bg-card p-6 space-y-6">
              <div className="space-y-1.5 border-b border-border pb-4">
                <div>
                  <Badge variant="accent">{idx === 0 ? 'System A' : 'System B'}</Badge>
                </div>
                <h2 className="font-display text-3xl text-foreground font-hover-glide">{entry.title}</h2>
                <p className="font-mono text-xs text-muted-foreground truncate">{entry.url}</p>
              </div>

              <div className="space-y-2">
                <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground">Palette</p>
                <div className="grid grid-cols-6 gap-1.5">
                  {entry.tokens.colors.slice(0, 6).map((c, ci) => (
                    <div key={ci} className="space-y-1">
                      <div className="h-8 rounded-sm border border-border" style={{ backgroundColor: c.hex }} />
                      <p className="font-mono text-[10px] text-muted-foreground truncate">{c.hex}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 text-xs font-mono">
                <p className="uppercase tracking-[0.16em] text-muted-foreground">Typography &amp; Grid</p>
                <p>Fonts: {entry.tokens.fonts.families.join(', ') || 'system-ui'}</p>
                <p>Base grid: {entry.tokens.layout.baseGridPx}px</p>
                <p>Radii: {entry.tokens.layout.radii.map((r) => r.value).join(', ') || '0px'}</p>
                <p>
                  H1 / Body:{' '}
                  {entry.tokens.fonts.scale.find((t) => t.role === 'h1')?.fontSizePx ?? '—'}px /{' '}
                  {entry.tokens.fonts.scale.find((t) => t.role === 'body')?.fontSizePx ?? '—'}px
                </p>
              </div>

              <div className="space-y-2 text-xs font-mono">
                <p className="uppercase tracking-[0.16em] text-muted-foreground">Motion &amp; Components</p>
                <p>Easings: {entry.tokens.motion.easings.map((e) => e.value).slice(0, 2).join(', ') || 'none'}</p>
                <p>Hover/Focus deltas: {entry.tokens.motion.interactions.length}</p>
                <p>Blueprints: {entry.tokens.components.map((b) => b.kind).join(', ')}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
