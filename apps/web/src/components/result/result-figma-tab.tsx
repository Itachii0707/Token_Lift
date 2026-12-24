'use client';

import type { FigmaPayload } from '@tokenlift/extractor/browser';
import { Check, Copy, Download } from 'lucide-react';
import { motion } from 'motion/react';
import { triggerTextDownload } from '@/lib/download';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';

interface ResultFigmaTabProps {
  figma: FigmaPayload;
  copiedKey: string | null;
  onCopy: (key: string, value: string, label?: string) => void;
}

export function ResultFigmaTab({ figma, copiedKey, onCopy }: ResultFigmaTabProps) {
  const payloadJson = JSON.stringify(figma, null, 2);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      >
        <Card className="p-6 space-y-4 h-full">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-xs uppercase text-accent">Import into Figma</p>
          <Badge variant="success">Free Starter Plan Ready · No Login</Badge>
        </div>
        <h3 className="font-display text-3xl text-foreground">Tokenlift Figma Plugin</h3>
        <p className="text-xs text-muted-foreground leading-relaxed text-pretty">
          No Figma OAuth login or paid plan required. Single-mode variable collections work directly
          inside Personal Drafts on Figma Starter accounts.
        </p>
        <ol className="list-decimal pl-5 space-y-2 text-sm text-muted-foreground">
          <li>
            Download <code className="font-mono text-foreground">tokenlift-figma-plugin.zip</code>{' '}
            (unzip) and <code className="font-mono text-foreground">figma-payload.json</code> below.
          </li>
          <li>
            In Figma Desktop, open <em>Plugins → Development → Import plugin from manifest</em> and
            select <code className="font-mono text-foreground">manifest.json</code>.
          </li>
          <li>
            Upload or paste <code className="font-mono text-foreground">figma-payload.json</code> to
            generate single-mode Color/Spacing variables, Swatch Board, Text Styles, Shadow Effect
            Styles, Auto-Layout frames, component state sets, and SVG icons.
          </li>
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
              triggerTextDownload('figma-payload.json', payloadJson, 'application/json')
            }
          >
            <Download className="size-3.5" aria-hidden="true" />
            Download figma-payload.json
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onCopy('figma-json', payloadJson, 'figma-payload.json')}
          >
            {copiedKey === 'figma-json' ? (
              <Check className="size-3.5" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5" aria-hidden="true" />
            )}
            {copiedKey === 'figma-json' ? 'Copied!' : 'Copy JSON'}
          </Button>
        </div>
      </Card>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
      >
        <Card className="p-4 space-y-3 h-full">
        <p className="font-mono text-xs text-muted-foreground tabular-nums">
          Payload summary ({figma.schemaVersion}):{' '}
          {figma.variables.filter((v) => v.type === 'COLOR').length} color variables ·{' '}
          {figma.variables.filter((v) => v.type === 'FLOAT').length} spacing/radius variables ·{' '}
          {figma.textStyles.length} text styles · {figma.effectStyles?.length ?? 0} effect styles ·{' '}
          {figma.frames.length} Auto-Layout frames · {figma.icons.length} vector icons
          {figma.variableCollections && figma.variableCollections.length > 1
            ? ` · ${figma.variableCollections.length} variable collections (${figma.variableCollections.map((c) => c.mode).join(' + ')})`
            : ''}
          {figma.componentSets && figma.componentSets.length > 0
            ? ` · ${figma.componentSets.length} component state sets`
            : ''}
        </p>
        <pre className="overflow-x-auto text-xs font-mono text-foreground max-h-[420px] rounded-sm bg-muted/35 p-3">
          {payloadJson}
        </pre>
      </Card>
      </motion.div>
    </div>
  );
}
