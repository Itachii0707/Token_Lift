'use client';

import {
  buildWebsiteBundleZip,
  generatePageSpecMarkdown,
  type SvgIcon,
  type TokensPayload,
} from '@tokenlift/extractor/browser';
import { Check, Copy, Download } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { triggerTextDownload } from '@/lib/download';
import { Button } from '../ui/button';
import { Card } from '../ui/card';

export type ExportFormatKey =
  | 'tailwindV4'
  | 'tailwindV3'
  | 'cssVars'
  | 'shadcn'
  | 'styleDict'
  | 'dtcg'
  | 'skill'
  | 'evidence';

interface ResultExportsTabProps {
  extractionId?: string;
  isPublic?: boolean;
  tokens: TokensPayload;
  icons: SvgIcon[];
  markdown: string;
  exportMap: Record<ExportFormatKey, { label: string; filename: string; code: string }>;
  copiedKey: string | null;
  onCopy: (key: string, value: string, label?: string) => void;
}

export function ResultExportsTab({
  extractionId,
  isPublic = false,
  tokens,
  icons,
  markdown,
  exportMap,
  copiedKey,
  onCopy,
}: ResultExportsTabProps) {
  const [exportFormat, setExportFormat] = useState<ExportFormatKey>('tailwindV4');
  const currentExport = exportMap[exportFormat];
  const lineCount = currentExport.code.split('\n').length;

  return (
    <div className="space-y-4">
      <Card className="p-6 space-y-4 border-accent/40 bg-accent/5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">
              Whole-Website Design System Bundle (.zip)
            </p>
            <p className="text-xs text-muted-foreground text-pretty">
              Includes root spec, per-page specs, components.json, drift-report.json, responsive
              overrides, and tokens.
            </p>
          </div>
          {extractionId ? (
            <a
              href={`/api/extractions/${extractionId}/bundle`}
              download
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-sm bg-accent px-3.5 font-mono text-xs font-semibold text-accent-foreground hover:opacity-90 transition-opacity"
            >
              <Download className="size-3.5" aria-hidden="true" />
              Download Bundle (.zip)
            </a>
          ) : (
            <Button
              size="sm"
              className="shrink-0"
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
                  <Download className="size-3.5" aria-hidden="true" />
                  {spec.type}.md
                </Button>
              ))}
            </div>
          </div>
        )}

        {extractionId && isPublic && (
          <div className="border-t border-border pt-3 space-y-2">
            <span className="font-mono text-xs text-muted-foreground uppercase tracking-wider">
              Direct AI-Agent Spec URLs (text/markdown &amp; JSON):
            </span>
            <div className="flex flex-wrap gap-2">
              {(['design.md', 'tokens.dtcg.json', 'skill.md'] as const).map((fmt) => {
                const path = `/s/${extractionId}/raw?format=${fmt}`;
                const fullUrl =
                  typeof window !== 'undefined' ? `${window.location.origin}${path}` : path;
                const copyId = `raw-url-${fmt}`;
                return (
                  <Button
                    key={fmt}
                    variant="outline"
                    size="sm"
                    onClick={() => onCopy(copyId, fullUrl, `${fmt} raw URL`)}
                  >
                    {copiedKey === copyId ? (
                      <Check className="size-3.5 text-success" aria-hidden="true" />
                    ) : (
                      <Copy className="size-3.5" aria-hidden="true" />
                    )}
                    {fmt}
                  </Button>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(exportMap) as ExportFormatKey[]).map((k) => (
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

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
          <div className="flex items-center gap-3 font-mono text-xs text-muted-foreground tabular-nums">
            <span className="font-medium text-foreground">{currentExport.filename}</span>
            <span>{lineCount} lines</span>
            <span>{(currentExport.code.length / 1024).toFixed(1)} KB</span>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onCopy(`exp-${exportFormat}`, currentExport.code, currentExport.filename)}
            >
              {copiedKey === `exp-${exportFormat}` ? (
                <Check className="size-3.5" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5" aria-hidden="true" />
              )}
              {copiedKey === `exp-${exportFormat}` ? 'Copied!' : 'Copy'}
            </Button>
            <Button
              size="sm"
              onClick={() => triggerTextDownload(currentExport.filename, currentExport.code)}
            >
              <Download className="size-3.5" aria-hidden="true" />
              Download
            </Button>
          </div>
        </div>
        <motion.pre
          key={exportFormat}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="overflow-x-auto text-xs font-mono leading-relaxed text-foreground max-h-[520px] rounded-sm bg-muted/35 p-3"
        >
          {currentExport.code}
        </motion.pre>
      </Card>
    </div>
  );
}
