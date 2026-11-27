# Whole-Website Design Extraction Enhancements

> **Implementation Status: ALL PHASES 1–8 COMPLETE & VERIFIED**
> - **Phase 1: Per-Page Token Attribution** — ✅ Implemented & Verified
> - **Phase 2: Design System Drift Detection** — ✅ Implemented & Verified
> - **Phase 3: Component Library Consolidation** — ✅ Implemented & Verified
> - **Phase 4: Responsive Breakpoint Mapping** — ✅ Implemented & Verified
> - **Phase 5: Page Hierarchy & Template Detection** — ✅ Implemented & Verified
> - **Phase 6: Token Inheritance Chain** — ✅ Implemented & Verified
> - **Phase 7: Whole-Website Export (.zip & per-page .md)** — ✅ Implemented & Verified
> - **Phase 8: Design System Versioning & Snapshots** — ✅ Implemented & Verified

## Executive Summary

Tokenlift currently extracts design systems from a single URL (typically the homepage) with limited inner-page crawling. This document proposes enhancements to extract and synthesize design systems across the **entire website**, enabling users to capture complete design systems including inner pages, component variations, responsive breakpoints, and design token inheritance.

---

## Current State Analysis

### What Works Today

- Single-page extraction with Playwright (desktop + mobile viewports)
- Inner page crawling (up to 4 priority pages: pricing, features, product, etc.)
- Token aggregation across crawled pages (colors, typography, spacing, etc.)
- Component blueprint detection from DOM sections
- AI synthesis + deterministic fallback
- Markdown, Tailwind, shadcn, Figma exports

### Limitations for Whole-Website Extraction

1. **No per-page token attribution** — tokens are aggregated without indicating which page they came from
2. **No design system drift detection** — can't identify inconsistencies across pages
3. **No component library consolidation** — same component on different pages isn't recognized as identical
4. **No responsive breakpoint mapping** — desktop/mobile tokens aren't compared side-by-side
5. **No page hierarchy understanding** — doesn't know which pages are templates vs. one-offs
6. **No design token inheritance chain** — can't trace where a token originated
7. **No cross-page component variation tracking** — button styles on pricing vs. homepage aren't compared
8. **Limited inner page selection** — hardcoded priority patterns, no user control
9. **No design system versioning** — can't track changes over time
10. **No export of per-page specs** — only one consolidated output

---

## Enhancement Proposals

### Phase 1: Per-Page Token Attribution (High Impact, Low Effort)

**Problem:** Tokens extracted from multiple pages are merged without attribution, making it impossible to know which page introduced a color, font, or spacing value.

**Solution:** Add `sourcePage` field to all token types and track page-level token maps.

**Files to modify:**

- `packages/extractor/src/types.ts` — Add `sourcePage?: string` to `ColorToken`, `TypographyToken`, `SpacingToken`, `RadiusToken`, `ShadowToken`, `ComponentBlueprint`
- `packages/extractor/src/playwright-runner.ts` — Tag tokens with their source page URL during aggregation
- `packages/extractor/src/pipeline.ts` — Pass page context through the pipeline
- `packages/extractor/src/exports/markdown.ts` — Group tokens by source page in output
- `apps/web/src/components/result-view.tsx` — Add per-page token filter UI

**Implementation:**

```typescript
// types.ts
export interface ColorToken {
  name: string;
  role: ColorRole;
  hex: string;
  hsl: string;
  oklch: string;
  usageCount: number;
  contexts: string[];
  sourcePage?: string; // NEW: which page this token was observed on
}

export interface TypographyToken {
  // ... existing fields ...
  sourcePage?: string; // NEW
}
```

---

### Phase 2: Design System Drift Detection (High Impact, Medium Effort)

**Problem:** Large websites often have inconsistent design tokens across pages (e.g., different blue accents on pricing vs. homepage). Currently undetectable.

**Solution:** Compare tokens across pages and flag inconsistencies as "drift" with severity levels.

**Files to modify:**

- `packages/extractor/src/types.ts` — Add `DesignDrift` interface and `drift` field to `SynthesisResult`
- `packages/extractor/src/synthesize.ts` — Add drift detection logic comparing per-page tokens
- `apps/web/src/components/result-view.tsx` — Add drift visualization section

**Implementation:**

```typescript
// types.ts
export interface DesignDrift {
  tokenType: "color" | "typography" | "spacing" | "radius" | "shadow";
  tokenName: string;
  pages: Array<{ url: string; value: string }>;
  severity: "low" | "medium" | "high";
  recommendation: string;
}

export interface SynthesisResult {
  // ... existing fields ...
  drift: DesignDrift[]; // NEW
}
```

**Drift detection logic:**

- Same role, different hex across pages → color drift
- Same role, different font-size across pages → typography drift
- Same component kind, different layout across pages → component drift

---

### Phase 3: Component Library Consolidation (High Impact, Medium Effort)

**Problem:** The same component (e.g., "Primary Button") appears on multiple pages with slightly different styles. Currently each page's instance is treated as a separate blueprint.

**Solution:** Cluster similar components across pages into a unified component library with variation tracking.

**Files to modify:**

- `packages/extractor/src/components.ts` — Add component clustering logic
- `packages/extractor/src/types.ts` — Add `ComponentVariant` and `ComponentLibrary` interfaces
- `packages/extractor/src/exports/figma.ts` — Generate Figma frames for component library
- `apps/web/src/components/result-view.tsx` — Add component library browser UI

**Implementation:**

```typescript
// types.ts
export interface ComponentVariant {
  id: string;
  pageUrl: string;
  kind: ComponentBlueprint["kind"];
  layout: string;
  tokensUsed: string[];
  differences: string[]; // How this variant differs from the canonical
}

export interface ComponentLibrary {
  id: string;
  name: string;
  kind: ComponentBlueprint["kind"];
  canonical: ComponentBlueprint;
  variants: ComponentVariant[];
  usageCount: number;
  pages: string[];
}
```

---

### Phase 4: Responsive Breakpoint Mapping (Medium Impact, Low Effort)

**Problem:** Desktop and mobile tokens are extracted separately but not compared. Users can't see how the design system adapts across breakpoints.

**Solution:** Side-by-side desktop/mobile token comparison with breakpoint-specific overrides.

**Files to modify:**

- `packages/extractor/src/types.ts` — Add `breakpoint` field to token types
- `packages/extractor/src/playwright-runner.ts` — Tag tokens with viewport during mobile pass
- `apps/web/src/components/result-view.tsx` — Add responsive token comparison table

**Implementation:**

```typescript
// types.ts
export interface TypographyToken {
  // ... existing fields ...
  breakpoint?: "desktop" | "mobile" | "shared";
  mobileFontSizePx?: number; // Already exists, make it more prominent
}
```

---

### Phase 5: Page Hierarchy & Template Detection (Medium Impact, Medium Effort)

**Problem:** The crawler picks inner pages by hardcoded patterns but doesn't understand page roles (template, landing, article, product detail, etc.).

**Solution:** Classify pages by structure and content, then generate page-type-specific design specs.

**Files to modify:**

- `packages/extractor/src/crawler.ts` — Add page classification logic
- `packages/extractor/src/types.ts` — Add `PageType` enum and `PageSpec` interface
- `packages/extractor/src/pipeline.ts` — Generate per-page-type specs

**Implementation:**

```typescript
// types.ts
export type PageType =
  | "homepage"
  | "landing"
  | "pricing"
  | "features"
  | "product"
  | "about"
  | "blog"
  | "docs"
  | "contact"
  | "unknown";

export interface PageSpec {
  url: string;
  type: PageType;
  tokens: TokensPayload;
  components: ComponentBlueprint[];
  uniqueTokens: string[]; // Tokens only found on this page type
}
```

**Page classification heuristics:**

- URL contains `/pricing` → `pricing`
- URL contains `/features` or `/product` → `features`
- URL contains `/about` → `about`
- URL contains `/blog` → `blog`
- Has hero section + CTA → `landing`
- Default → `unknown`

---

### Phase 6: Design Token Inheritance Chain (Low Impact, Medium Effort)

**Problem:** Users can't trace where a design token originated. Was the primary color from the homepage or the pricing page?

**Solution:** Track token provenance — which page first introduced each token, and which pages inherit it.

**Files to modify:**

- `packages/extractor/src/types.ts` — Add `provenance` field to tokens
- `packages/extractor/src/playwright-runner.ts` — Track first-seen page for each token
- `apps/web/src/components/result-view.tsx` — Add provenance visualization

---

### Phase 7: Whole-Website Export (High Impact, Medium Effort)

**Problem:** Current exports produce a single consolidated spec. Users can't export per-page or per-component specs.

**Solution:** Add export options for:

- Per-page design system markdown
- Component library JSON
- Cross-page drift report
- Complete website design system bundle (zip)

**Files to modify:**

- `packages/extractor/src/exports/formats.ts` — Add `buildWebsiteBundleZip()`
- `packages/extractor/src/exports/markdown.ts` — Add `generatePageSpecMarkdown()`
- `apps/web/src/app/api/extractions/[id]/exports/` — New API route for bulk exports
- `apps/web/src/components/result-view.tsx` — Add export UI options

---

### Phase 8: Design System Versioning (Low Impact, High Effort)

**Problem:** No way to track how a website's design system changes over time.

**Solution:** Store historical extractions and diff them to show design system evolution.

**Files to modify:**

- `drizzle/migrations/` — Add `extraction_versions` table
- `apps/web/src/app/api/extractions/[id]/versions/` — New API route
- `apps/web/src/components/result-view.tsx` — Add version history UI

---

## Implementation Priority

| Phase | Enhancement                         | Effort | Impact | Files                                                                     |
| ----- | ----------------------------------- | ------ | ------ | ------------------------------------------------------------------------- |
| 1     | Per-page token attribution          | Low    | High   | types.ts, playwright-runner.ts, pipeline.ts, markdown.ts, result-view.tsx |
| 2     | Design system drift detection       | Medium | High   | types.ts, synthesize.ts, result-view.tsx                                  |
| 3     | Component library consolidation     | Medium | High   | components.ts, types.ts, figma.ts, result-view.tsx                        |
| 4     | Responsive breakpoint mapping       | Low    | Medium | types.ts, playwright-runner.ts, result-view.tsx                           |
| 5     | Page hierarchy & template detection | Medium | Medium | crawler.ts, types.ts, pipeline.ts                                         |
| 6     | Token inheritance chain             | Medium | Low    | types.ts, playwright-runner.ts, result-view.tsx                           |
| 7     | Whole-website export                | Medium | High   | formats.ts, markdown.ts, API routes, result-view.tsx                      |
| 8     | Design system versioning            | High   | Low    | migrations, API routes, result-view.tsx                                   |

---

## Recommended Implementation Order

1. **Start with Phase 1** (per-page token attribution) — foundational for all other enhancements
2. **Then Phase 2** (drift detection) — provides immediate user value by surfacing inconsistencies
3. **Then Phase 3** (component library) — enables component-level design system management
4. **Then Phase 7** (whole-website export) — gives users tangible deliverables

---

## Example: Enhanced Markdown Output Structure

```
# Design System Specification — Acme Corp

> Extracted from https://acme.com on 2026-11-25
> Pages scanned: 8 (homepage, pricing, features, about, blog, contact, docs, login)

## 1. Visual Aesthetic & Philosophy
...

## 2. Cross-Page Design System Drift

### ⚠️ Color Drift: accent-primary
| Page | Value |
|------|-------|
| https://acme.com | #2563eb |
| https://acme.com/pricing | #3b82f6 |
| https://acme.com/features | #2563eb |

**Recommendation:** Standardize accent-primary to #2563eb across all pages.

### ✅ No typography drift detected

## 3. Component Library (12 components across 8 pages)

### Primary Button (8 variants)
- Canonical: homepage
- Variants: pricing (larger padding), features (different radius)
...

## 4. Per-Page Specs
### Homepage
- Colors: 12 tokens
- Typography: 6 scale entries
- Components: header, hero, feature-grid, footer

### Pricing Page
- Colors: 10 tokens (2 unique to this page)
- ...
```

---

## Conclusion

These enhancements transform Tokenlift from a single-page extraction tool into a comprehensive whole-website design system extraction platform. The phased approach allows incremental delivery of value while building toward a complete design system intelligence solution.

**Estimated total effort:** 4-6 weeks for Phases 1-3 (core whole-website extraction), 2-3 weeks for Phases 4-7 (exports and advanced features).
