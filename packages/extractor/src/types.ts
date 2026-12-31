import { z } from 'zod';
import type { BrandIdentity } from './brand.js';
import type { VisualAuditResult } from './visual-audit.js';
import type { DesignMdLintResult } from './design-md-lint.js';

export const ViewportKindSchema = z.enum(['desktop', 'tablet', 'mobile']);
export type ViewportKind = z.infer<typeof ViewportKindSchema>;

export interface BrowserExtractionOptions {
  locale?: string;
  timezone?: string;
  acceptLanguage?: string;
  extraHeaders?: Record<string, string>;
  cookie?: string;
  cdpEndpoint?: string;
  browser?: 'chromium' | 'firefox';
  slow?: boolean;
  sitemap?: boolean;
}

export const ColorRoleSchema = z.enum([
  'surface-primary',
  'surface-secondary',
  'surface-elevated',
  'text-primary',
  'text-muted',
  'accent-primary',
  'accent-secondary',
  'border-subtle',
  'status-success',
  'status-warning',
  'status-error',
  'palette',
]);
export type ColorRole = z.infer<typeof ColorRoleSchema>;

export interface TokenProvenance {
  introducedOn: string;
  inheritedBy: string[];
}

export type TokenEvidenceKind = 'computed' | 'css-declared' | 'inferred' | 'default';

export interface TokenEvidence {
  kind: TokenEvidenceKind;
  confidence: number;
  selector?: string;
  cssProperty?: string;
  sourcePage?: string;
  reason?: string;
}

export interface ContrastPairSample {
  foregroundHex: string;
  backgroundHex: string;
  foregroundAlpha: number;
  backgroundAlpha: number;
  selectorHint: string;
  sourcePage?: string;
  state?: 'default' | 'hover' | 'focus' | 'active' | 'disabled';
  context: 'text' | 'button' | 'link' | 'surface';
  count: number;
}

export interface ColorToken {
  name: string;
  role: ColorRole;
  hex: string;
  hsl: string;
  oklch: string;
  usageCount: number;
  contexts: string[];
  sourcePage?: string;
  sourcePages?: string[];
  provenance?: TokenProvenance;
  alpha?: number;
  confidence?: number;
  evidenceKind?: TokenEvidenceKind;
  evidence?: TokenEvidence;
  runnerUp?: { hex: string; role?: ColorRole; reason: string };
}

export interface GradientToken {
  value: string;
  type: 'linear' | 'radial' | 'conic';
  stops: string[];
  usageCount: number;
}

export interface TypographyToken {
  role: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'body' | 'caption' | 'button' | 'nav' | 'code';
  fontFamily: string;
  fontSize: string;
  fontSizePx: number;
  mobileFontSizePx?: number;
  tabletFontSizePx?: number;
  fontWeight: number;
  lineHeight: string;
  letterSpacing: string;
  textTransform?: string;
  sampleText?: string;
  sourcePage?: string;
  sourcePages?: string[];
  provenance?: TokenProvenance;
  evidenceKind?: TokenEvidenceKind;
  breakpoint?: 'desktop' | 'mobile' | 'shared';
}

export interface SpacingToken {
  name: string;
  px: number;
  rem: string;
  usageCount: number;
  sourcePage?: string;
  sourcePages?: string[];
  provenance?: TokenProvenance;
}

export interface RadiusToken {
  name: string;
  value: string;
  px: number;
  usageCount: number;
  sourcePage?: string;
  sourcePages?: string[];
  provenance?: TokenProvenance;
}

export interface ShadowToken {
  name: string;
  value: string;
  usageCount: number;
  sourcePage?: string;
  sourcePages?: string[];
  provenance?: TokenProvenance;
}

export interface MotionEasing {
  name: string;
  value: string;
  usageCount: number;
}

export interface MotionDuration {
  name: string;
  ms: number;
  value: string;
  usageCount: number;
}

/** Per-element computed CSS animation measured in the rendered page (not just declared CSS). */
export interface ComputedAnimationToken {
  name: string;
  durationMs: number;
  delayMs: number;
  iterations: string;
  timingFunction: string;
  selectorHint: string;
  usageCount: number;
  timeline?: string;
}

/** One JS-driven style animation observed via mutation sampling (e.g. GSAP inline-style tweens). */
export interface JsAnimationEvidence {
  selectorHint: string;
  property: string;
  from: string;
  to: string;
  changes: number;
}

export interface KeyframeToken {
  name: string;
  cssText: string;
}

export interface FontFaceDescriptor {
  family: string;
  weight?: string;
  style?: string;
  display?: string;
  src?: string;
  isVariable?: boolean;
}

export interface BarTransitionSpec {
  region: 'top-bar' | 'bottom-bar';
  selector: string;
  position: string;
  heightPx: number;
  scrollBehavior: 'static' | 'sticky' | 'fixed-overlay' | 'hide-on-scroll' | 'shrink-on-scroll' | 'glass-on-scroll';
  transition?: string;
  backdropFilter?: string;
  initialBackground?: string;
  scrolledBackground?: string;
  itemHoverTransitions: string[];
  notes: string[];
}

export interface TextMotionSpec {
  role: string;
  sampleText: string;
  effectType:
    | 'kinetic-split'
    | 'gradient-clip'
    | 'hover-underline'
    | 'color-shift'
    | 'variable-axis'
    | 'scroll-reveal'
    | 'keyframe';
  properties: string[];
  transition?: string;
  animationName?: string;
}

/** One GSAP tween spec read from the live global timeline (best-effort). */
export interface GsapsTweenSpec {
  targets: string[];
  durationMs: number;
  delayMs?: number;
  ease: string;
  props: Record<string, string>;
  triggerStart?: string;
  triggerEnd?: string;
}

/** One scroll-depth screenshot captured during extraction (rebuild reference). */
export interface StoryboardEntry {
  scrollY: number;
  storagePath?: string;
  url?: string;
}

/** One canvas element screenshot captured during extraction. */
export interface CanvasAssetEntry {
  label: string;
  width?: number;
  height?: number;
  storagePath?: string;
  url?: string;
}

/** Verbatim copy captured from a page section, for faithful rebuilds. */
export interface SectionCopyEntry {
  kind: ComponentBlueprint['kind'];
  heading?: string;
  text: string;
  sourcePage?: string;
}

export interface ComponentMotionBinding {
  componentKind: string;
  animationName: string;
  engine: 'css-animation' | 'css-transition' | 'waapi' | 'scroll-timeline';
  durationMs: number;
  easing: string;
  iterations: string;
  animatedProperties: string[];
  compositorSafe: boolean;
}

export interface MotionAuditSummary {
  compositorOnlyCount: number;
  layoutTriggeringCount: number;
  prefersReducedMotionSupported: boolean;
  declaredAnimationCount?: number;
  notes: string[];
}

export interface ThemeMatrixDelta {
  token: string;
  light?: string;
  dark?: string;
  desktop?: string;
  mobile?: string;
}

export interface ThemeMatrix {
  themes: Array<'light' | 'dark'>;
  viewports: ViewportKind[];
  deltas: ThemeMatrixDelta[];
}

export interface ComponentStateMatrixEntry {
  elementType: 'button' | 'link' | 'input' | 'card' | 'nav-item';
  selectorHint: string;
  states: Record<'default' | 'hover' | 'active' | 'focus', Record<string, string>>;
}

export interface InteractionDelta {
  elementType: 'button' | 'link' | 'input' | 'card' | 'nav-item';
  selectorHint: string;
  trigger: 'hover' | 'focus' | 'active';
  changes: Array<{
    property: string;
    before: string;
    after: string;
  }>;
  transition?: string;
}

/** One observed style change of a tracked element at a specific scroll depth. */
export interface ScrollStyleSample {
  selectorHint: string;
  scrollY: number;
  opacity: string;
  transform: string;
}

export interface ScrollBehaviorToken {
  stickyHeader: boolean;
  stickyHeaderHeightPx?: number;
  scrollRevealCount: number;
  observedProperties: string[];
  notes: string[];
  samples?: ScrollStyleSample[];
}

export interface ComponentBlueprint {
  id: string;
  kind: 'header' | 'hero' | 'feature-grid' | 'card' | 'pricing' | 'form' | 'footer' | 'section';
  name: string;
  layout: string;
  anatomy: string[];
  tokensUsed: string[];
  responsiveNotes: string;
  sourcePage?: string;
  sourcePages?: string[];
}

export interface ComponentVariant {
  id: string;
  pageUrl: string;
  kind: ComponentBlueprint['kind'];
  layout: string;
  tokensUsed: string[];
  differences: string[];
}

export interface ComponentLibrary {
  id: string;
  name: string;
  kind: ComponentBlueprint['kind'];
  canonical: ComponentBlueprint;
  variants: ComponentVariant[];
  usageCount: number;
  pages: string[];
}

export interface SvgIcon {
  id: string;
  name: string;
  viewBox: string;
  width: number;
  height: number;
  svg: string;
}

export interface ImageMetric {
  aspectRatio: string;
  count: number;
  placement: string;
  altExamples: string[];
}

/** Per-element form control sampled in its rendered (default) state. Values are never read. */
export interface FormStateToken {
  elementType: 'input' | 'select' | 'textarea' | 'button';
  inputType?: string;
  selectorHint: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  borderColor: string;
  backgroundColor: string;
  color: string;
  borderRadius: string;
  fontSizePx: number;
}

/** Per-element media inventory entry (image srcset candidates / video poster+duration / canvas / embed). */
export interface MediaInventoryItem {
  kind: 'image' | 'video' | 'canvas' | 'embed';
  src: string;
  srcsetCandidates?: string[];
  poster?: string;
  loading?: string;
  width?: number;
  height?: number;
  alt?: string;
  duration?: number | null;
  muted?: boolean;
  loop?: boolean;
  autoplay?: boolean;
  playsInline?: boolean;
  preload?: string;
  sources?: string[];
  glVersion?: string;
  renderer?: string;
  uniforms?: string[];
}

export interface VisionAnalysis {
  layoutSummary: string;
  visualStyle: string;
  imageryAndIllustration: string;
  rebuildTips: string[];
}

export interface DesignDrift {
  tokenType: 'color' | 'typography' | 'spacing' | 'radius' | 'shadow' | 'component';
  tokenName: string;
  pages: Array<{ url: string; value: string }>;
  severity: 'low' | 'medium' | 'high';
  recommendation: string;
}

export interface WcagContrastPair {
  id: string;
  pairLabel: string;
  foregroundHex: string;
  backgroundHex: string;
  ratio: number;
  aaNormal: boolean;
  aaaNormal: boolean;
  aaLarge: boolean;
  suggestion?: string;
  state?: 'default' | 'hover' | 'focus' | 'active' | 'disabled';
  estimated?: boolean;
  selectorHint?: string;
}

export interface WcagAuditSummary {
  scorePct: number;
  passedCount: number;
  totalChecked: number;
  pairs: WcagContrastPair[];
  auditVersion?: 2;
  measuredPairsCount?: number;
  estimatedPairsCount?: number;
  measuredScorePct?: number | null;
}

export interface DesignFinding {
  id: string;
  category:
    | 'contrast'
    | 'color-duplicate'
    | 'spacing-drift'
    | 'radius-sprawl'
    | 'motion-perf'
    | 'typography'
    | 'css-bloat';
  severity: 'info' | 'warning' | 'critical';
  title: string;
  detail: string;
  recommendation: string;
}

export interface CssTelemetryStats {
  totalStylesheets: number;
  totalRules: number;
  totalDeclarations: number;
  uniqueSelectors: number;
  importantCount: number;
  customPropertiesCount: number;
  uniqueColorCount: number;
  uniqueFontSizeCount: number;
  maxZIndex: number;
  cssCoveragePct?: number | null;
  unusedCssBytes?: number;
  unusedCssPct?: number | null;
  orphanedCustomProperties?: number;
  shadowRootsScanned?: number;
  declaredAnimationCount?: number;
}

export interface UiStyleProfile {
  styleTag: string;
  confidence: 'high' | 'medium';
  traits: string[];
}

export interface SynthesisResult {
  designPhilosophy: string;
  keywords: string[];
  colorUsageRules: string[];
  typographyRules: string[];
  motionGuidelines: string[];
  aiDirective: string;
  source: 'ai' | 'ai-free-llm' | 'ai-ollama' | 'deterministic-fallback';
  drift?: DesignDrift[];
  styleProfile?: UiStyleProfile;
}

export type PageType =
  | 'homepage'
  | 'landing'
  | 'pricing'
  | 'features'
  | 'product'
  | 'about'
  | 'blog'
  | 'docs'
  | 'contact'
  | 'unknown';

export interface PageSpec {
  url: string;
  type: PageType;
  tokensCount: {
    colors: number;
    typography: number;
    spacing: number;
    components: number;
  };
  uniqueTokens: string[];
  components: ComponentBlueprint[];
}

export interface ResponsiveBreakpointOverride {
  role: string;
  property: string;
  desktop: string;
  mobile: string;
  tablet?: string;
}

export interface ResponsiveMap {
  viewports: ViewportKind[];
  overrides: ResponsiveBreakpointOverride[];
}

export interface TokensPayload {
  meta: {
    url: string;
    finalUrl: string;
    title: string;
    extractedAt: string;
    viewports: ViewportKind[];
    pagesScanned: string[];
    stylesheetsLoaded: number;
    captureTier?: 'rich' | 'safe-mode' | 'static' | 'manual';
    browserEngine?: 'chromium' | 'firefox';
    locale?: string;
    authoredVariables?: Record<string, string>;
    shadowRootsScanned?: number;
    warnings?: string[];
    evidenceVersion?: 2;
  };
  colors: ColorToken[];
  gradients: GradientToken[];
  cssVariables: Record<string, string>;
  cssVariableScopes?: Record<string, Record<string, string>>;
  fonts: {
    families: string[];
    fontFiles: string[];
    fontDescriptors?: FontFaceDescriptor[];
    scale: TypographyToken[];
    modularRatio?: number;
    h1ToBodyRatio?: number;
    loadedFamilies?: string[];
    unloadedFamilies?: string[];
    fontStatuses?: Array<{ family: string; weight?: string; style?: string; status: string }>;
    renderedFamilies?: Array<{ family: string; glyphCount: number; isLocal: boolean }>;
  };
  layout: {
    baseGridPx: number;
    spacing: SpacingToken[];
    containerMaxWidths: string[];
    gridTemplates: string[];
    breakpoints: string[];
    radii: RadiusToken[];
    shadows: ShadowToken[];
    backdropFilters: string[];
    zIndexLayers: number[];
  };
  motion: {
    easings: MotionEasing[];
    durations: MotionDuration[];
    keyframes: KeyframeToken[];
    interactions: InteractionDelta[];
    scroll: ScrollBehaviorToken;
    bars?: BarTransitionSpec[];
    textMotion?: TextMotionSpec[];
    componentAnimations?: ComponentMotionBinding[];
    computedAnimations?: ComputedAnimationToken[];
    gsapTweens?: GsapsTweenSpec[];
    jsAnimations?: JsAnimationEvidence[];
    detectedLibraries?: string[];
    motionAudit?: MotionAuditSummary;
  };
  components: ComponentBlueprint[];
  componentStateMatrix?: ComponentStateMatrixEntry[];
  sectionCopy?: SectionCopyEntry[];
  storyboards?: StoryboardEntry[];
  canvasAssets?: CanvasAssetEntry[];
  componentLibrary?: ComponentLibrary[];
  pageSpecs?: PageSpec[];
  responsiveMap?: ResponsiveMap;
  wcagAudit?: WcagAuditSummary;
  cssStats?: CssTelemetryStats;
  findings?: DesignFinding[];
  darkModeColors?: ColorToken[];
  images: ImageMetric[];
  formElements?: FormStateToken[];
  mediaInventory?: MediaInventoryItem[];
  framesScanned?: number;
  framesSkipped?: number;
  vision?: VisionAnalysis;
  visualAudit?: VisualAuditResult;
  designMdLint?: DesignMdLintResult;
  brand?: BrandIdentity;
  themeMatrix?: ThemeMatrix;
  domStructure?: Record<string, unknown>;
  synthesis: SynthesisResult;
}


export interface ExtractionLivePreview {
  title?: string;
  finalUrl?: string;
  colorsCount?: number;
  fonts?: string[];
  iconsCount?: number;
  cssRules?: number;
  stageTag?: 'rich' | 'safe-mode' | 'static-fallback';
  desktopThumbnailDataUrl?: string;
}

export interface ExtractionProgressEvent {
  extractionId: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  step: string;
  progress: number;
  error?: string;
  preview?: ExtractionLivePreview;
}
