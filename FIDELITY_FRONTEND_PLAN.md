# TokenLift — Fidelity & Frontend Improvement Plan (Phases 1–9)

**Created:** 2026-12-25 · **Base:** `main` @ `5746650` (Fidelity‑1 backend + Fidelity‑2 frontend done)
**Rule:** implement phases in order, one at a time. After each phase run the global gate:
`npm run typecheck` · `npm test` · `npm run lint --workspace=@tokenlift/web` ·
`npm run test:coverage --workspace=@tokenlift/web` · `npm run build` ·
`npm run accuracy-report` · `npx playwright test` (in `apps/web`) — all must pass, then commit + push.
Honest ceiling: literal 100% pixel‑identical rebuilds of dynamic sites are impossible
(ads, animation timing, personalization, A/B tests). We measure and ratchet toward
**≥95% visual metrics on static pages**, never claim otherwise.

---

## Phase 1 — Fidelity measurement: layout + text coverage (backend) ← IMPLEMENT NOW

**Goal:** turn “looks the same?” into numbers a test can assert, beyond palette match.

1. **Text coverage (in `evaluateDomTokens`):**
   - `visibleWords` = word count of `document.body.innerText`.
   - `capturedWords` = words present in captured typography `sampleText`s (the text
     actually represented in tokens; samples are capped/deduped, so this is honest).
   - Return as `textCoverage: { visibleWords, capturedWords }` in the DOM payload.
2. **Layout/section coverage:**
   - `sectionCoverage: { detected, captured }` — detected = sectioning elements found
     (`header, nav, main > section, main > div, section, article, footer`, capped 30);
     captured = snapshots that pass the size filter.
3. **Plumbing:** `BrowserCaptureOutput.textCoverage?/sectionCoverage?` →
   pipeline computes `textCoveragePct` / `layoutCoveragePct` (null‑safe) →
   `visualAudit` gains `textCoveragePct`, `layoutCoveragePct` (+ visible/captured
   counts) and an explanatory note. Static/manual captures leave them undefined.
4. **Frontend surface (small):** confidence strip in `ResultView` shows
   `Text {n}%` / `Layout {n}%` chips only when present.
5. **Tests:** unit (buildVisualAudit fields/note, pct maths incl. zero‑visible guard),
   browser integration (fixture page: >0 visible words, captured >0, detected ≥ captured),
   UI chip test.
6. **Acceptance:** live run on example.com reports both metrics; all gates green.

## Phase 2 — Real-site benchmark in CI (backend/QA) ✅ DONE 2026-12-25

- [x] Corpus of 8 representative public sites (calibration, marketing, SaaS, docs, reference, commerce, encyclopedia) in `scripts/benchmark-sites.mjs`.
- [x] Nightly workflow (`.github/workflows/benchmark.yml`, 04:00 UTC + manual dispatch):
      extracts each site (desktop, 1 page), records palette‑match %, preview similarity %,
      text/layout coverage; uploads `benchmarks/latest.json` artifact + job summary.
      Report‑mode only (never blocks PRs); `--strict` exits 1 on >5pt regressions or median palette < 80.
- [x] Baseline committed at `benchmarks/baseline.json` (first live run 2026‑12‑25:
      median palette **97.4%**; weakest stripe 80.3%/68.9%, MDN/Wikipedia static‑fallback nulls recorded honestly).
      Refresh with `node scripts/benchmark-sites.mjs --update-baseline` and commit.
- **Acceptance:** benchmark table committed with first baselines; regression >5pts flagged. ✅

## Phase 3 — Token search, filter & copy actions (frontend) ✅ DONE 2026-12-25

- [x] Search box + context filter chips in Overview token sections.
- [x] Per-token copy buttons: HEX / CSS var / Tailwind (colours), px + rem (type), spacing-scale copy.
- [x] Result counts (“Showing X of Y colours”) update live; empty states via `role="status"`; axe-clean.
- **Acceptance:** UI tests for search, context filter, and CSS/Tailwind/rem copy passed. ✅

## Phase 4 — Radix lightbox focus trap (frontend) ✅ DONE 2026-12-25

- [x] Screenshot lightbox now uses Radix Dialog (Portal/Overlay/Content/Close):
      focus trap + scroll lock + Escape/backdrop close + focus restore (library),
      same open/close API and UX; hand‑rolled overlay + Escape/focus effect removed.
- **Acceptance:** lightbox tests pass — focus lands on close on open, Tab stays
  trapped inside while open, Escape closes (jsdom cannot exercise Radix’s
  focus‑restore path, noted in test). ✅

## Phase 5 — Iframe / form / media capture (backend) ✅ DONE 2026-12-25

- [x] Same‑origin iframe traversal in `evaluateDomTokens` (BFS ≤5 frames, computed
      styles + text sampled, nested frames followed); cross‑origin frames skipped
      and counted (`framesScanned`/`framesSkipped` on the payload).
- [x] Form element states (input/select/textarea/button: type, placeholder, required,
      disabled, borders/background/colour/radius/font-size) sampled — values never read.
- [x] Media inventory: image `srcset` candidates, `loading`, intrinsic size, alt;
      video poster/duration/muted/loop.
- **Acceptance:** integration fixture covers iframe + form + srcset/video; no SSRF
  regression (frame subresources still pass the route guard). Live Stripe check:
  2 cross‑origin frames skipped, 33 form elements, 39 media items, palette/preview
  unchanged vs baseline (80.8%/68.9%). ✅

## Phase 6 — Authenticated extraction in web UI (full‑stack) ✅ DONE 2026-12-25

- [x] Optional cookie field in the dashboard (details/summary, labelled textarea,
      safety copy: cookies are passwords, sent only to the target site, never
      stored/logged) + API zod (`cookie`, ≤8192 chars, single-line) threaded via
      `browserOptions.cookie` (CLI `--cookie` and MCP `cookie` arg share the path;
      worker jobs carry it transiently in the queue payload only).
- [x] Origin-scoped injection (stronger than `extraHTTPHeaders`): the SSRF route
      guard sets the sanitized Cookie header **only** when the request origin
      exactly matches the target origin — third‑party subresources and cross‑origin
      redirects never receive it; any Cookie in `extraHeaders` is stripped.
      CR/LF are stripped (header‑injection guard) and length capped at 8192.
- **Acceptance:** unit tests for sanitize/origin logic + route‑guard handler test
  (same‑origin gets cookie, cross‑origin doesn’t), dashboard field UI test; no
  cookie persisted in extraction records or logs (only transient queue payload). ✅
  Note: a live header‑gated *server* test isn’t possible through the guard (it
  SSRF‑blocks loopback by design), so the guard handler is verified with a fake
  route instead.

## Phase 7 — Print/PDF report + view preferences (frontend) ✅ DONE 2026-12-25

- [x] Print stylesheet (`@media print` in globals.css): site header/footer/nav, tab
      bar, dialogs, toasts, and `[data-print-hide]` controls (header actions, token
      copy buttons) are removed; page expands full-width on white. Result header
      gains a **Print / PDF** button (`window.print()` → Save as PDF).
- [x] Result-view preferences persisted in localStorage: density
      (`tokenlift:result-density`, Comfortable/Compact segmented control threaded
      to Overview card/row density) and default tab (`tokenlift:result-tab`;
      `?tab=` URL param still wins when present).
- **Acceptance:** test proves print invocation and that density + selected tab
  survive a remount; print CSS hides chrome/buttons by construction. ✅

## Phase 8 — Landing performance + SEO (frontend) ✅ DONE 2026-12-25

- [x] Features/Testimonials/Pricing/Footer/CTA converted to server components
      (`'use client'` removed; only Hero remains client, ScrollReveal/StatCounter
      stay client children). Landing page‑specific JS dropped 17.4 → 12.8 kB.
- [x] FAQ section (`sections/faq.tsx`, native details/summary) rendered before the
      CTA with FAQPage JSON‑LD mirroring the same Q&A (server component).
- [x] Bundle budget gate in CI: build output teed to a file, then
      `scripts/check-bundle-budget.mjs` fails when `/` First Load JS > 400 kB
      (measured 379 kB after this phase; parser handles UTF‑8/UTF‑16 logs).
- **Acceptance:** Playwright smoke asserts FAQ heading + JSON‑LD script present;
  budget script verified pass at 400 and fail at 300 locally. ✅

## Phase 9 — Hosted tablet screenshot + ops polish (full‑stack/owner) ✅ CODE DONE 2026-12-25

- [x] DB column for tablet screenshot path (`0006_tablet_screenshot.sql`:
      `extractions.tablet_screenshot_url`), worker writes it on completion
      (best‑effort upload, path stored — unit‑tested), detail page signs it via
      `signScreenshotUrl` and the Overview tablet toggle surfaces hosted captures.
      (Local direct path already supports tablet.)
- [ ] Owner actions (from CONNECTOR_DEPLOYMENT_PLAN.md): Sentry DSN, custom SMTP/domain,
      backup lifecycle rule, signed‑in B1 live check, Figma Desktop import check.
      **These still require the owner's accounts/dashboards — see checklist below.**
- [x] Coverage ratchet (step): web thresholds 35/33/37/35 → **36/36/39/37**
      (measured 37.7/37.9/40.6/38.4 on 2026‑12‑25). Target 45/40/45/45 remains
      future work as more surface tests land — not claimed yet.
- **Acceptance:** tablet screenshot visible on a hosted extraction — code path
  complete + unit‑tested; live confirmation pending owner applying migration
  `0006` in Supabase and running one tablet‑enabled hosted extraction.

### Owner checklist (Phase 9 remainder)

1. Supabase SQL Editor: run `drizzle/migrations/0006_tablet_screenshot.sql`.
2. Redeploy/confirm worker picks up `tablet_screenshot_url` writes (CI green).
3. Signed‑in B1 check: create a schedule + webhook on a hosted extraction (Phase 8 acceptance in CONNECTOR plan).
4. Figma Desktop: import a fresh `figma-payload.json` (v1.2.0) and confirm collections/component sets render.
5. Optional: Sentry project → `SENTRY_DSN` on Vercel + Railway; custom SMTP/domain; R2 bucket lifecycle expiry 60d.
6. Tomorrow: Vercel Cron Jobs → confirm 03:00 `/api/cron/cleanup` succeeded.

## Explicitly out of scope

- Literal 100% pixel‑identical rebuilds of dynamic sites (impossible; we measure instead).
- Cheerio/`parse5@8` (upstream), i18n (EN‑only decision), billing/teams.
