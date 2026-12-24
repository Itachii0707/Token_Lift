import type { TokensPayload } from './types.js';

export interface DesignMdLintIssue {
  level: 'error' | 'warning';
  rule: string;
  message: string;
}

export interface DesignMdLintResult {
  /** 0–100 confidence that DESIGN.md contains only observed values. */
  score: number;
  passed: boolean;
  issues: DesignMdLintIssue[];
  checkedTokens: number;
}

/** Returns the indented block under a top-level YAML key, stopping at the next top-level key. */
function extractSection(yaml: string, key: string): string {
  const lines = yaml.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`${key}:`));
  if (start === -1) return '';
  const collected: string[] = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^[A-Za-z0-9_-]+:/.test(line) || /^---/.test(line) || /^#/.test(line)) break;
    collected.push(line);
  }
  return collected.join('\n');
}

const FALLBACK_HEXES = new Set(['#ffffff', '#111111', '#2563eb']);

/**
 * Validates an emitted DESIGN.md against the measured token payload:
 * every color and font size in YAML front matter must be observed on the source site.
 */
export function lintDesignMd(markdown: string, tokens: TokensPayload): DesignMdLintResult {
  const issues: DesignMdLintIssue[] = [];
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    return {
      score: 0,
      passed: false,
      issues: [{ level: 'error', rule: 'front-matter', message: 'DESIGN.md is missing YAML front matter.' }],
      checkedTokens: 0,
    };
  }
  const yaml = match[1];
  const observedHexes = new Set(tokens.colors.map((c) => c.hex.toLowerCase()));
  const observedSizes = new Set(tokens.fonts.scale.map((t) => `${t.fontSizePx}px`));
  let checkedTokens = 0;

  const colorSection = extractSection(yaml, 'colors');
  for (const line of colorSection.split(/\r?\n/)) {
    const m = line.match(/^\s{2}[\w-]+:\s*['"]?(#[0-9a-fA-F]{3,8})['"]?/);
    if (!m) continue;
    checkedTokens += 1;
    const hex = m[1].toLowerCase();
    if (!observedHexes.has(hex)) {
      issues.push({
        level: 'error',
        rule: 'observed-color',
        message: `YAML color ${hex} is not present in measured tokens.`,
      });
    } else if (FALLBACK_HEXES.has(hex) && tokens.colors.length === 0) {
      issues.push({
        level: 'warning',
        rule: 'fallback-color',
        message: `Default fallback ${hex} emitted without measured colors.`,
      });
    }
  }

  const typeSection = extractSection(yaml, 'typography');
  for (const m of typeSection.matchAll(/fontSize:\s*['"]?(\d+(?:\.\d+)?px)['"]?/g)) {
    checkedTokens += 1;
    if (!observedSizes.has(m[1])) {
      issues.push({
        level: 'warning',
        rule: 'observed-type-size',
        message: `YAML fontSize ${m[1]} is not present in measured typography scale.`,
      });
    }
  }

  const errors = issues.filter((i) => i.level === 'error').length;
  const warnings = issues.length - errors;
  const score = Math.max(0, Math.min(100, 100 - errors * 20 - warnings * 5));
  return { score, passed: errors === 0, issues, checkedTokens };
}
