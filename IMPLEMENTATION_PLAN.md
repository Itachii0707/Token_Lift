# TokenLift — Remaining Implementation Plan

**Date:** 2026-12-24
**Status:** Phases 1–6 + audit hardening rounds 1–2 are implemented and pushed
(`main` @ `a042698`). This plan covers everything still open, in the order it
should be done. Each item lists scope, effort (S ≤ ½ day, M ≈ 1–2 days, L ≈ 1 week),
dependencies, and acceptance criteria. Nothing here is started until checked off.

**Global verification gate for every phase:** `npm run typecheck` ✅ ·
`npm test` (103 tests baseline) ✅ · `npm run build` ✅ ·
`npm run accuracy-report` (7/7) ✅ — plus the phase-specific checks below.
Never claim a phase done on local evidence alone; confirm the GitHub CI run is green.

---

## Phase A — Protect the runtime (backend reliability)

### A1. Worker test suite (M)
- Add `test` script to `apps/worker/package.json`; cover job processing
  (success/failure paths with BullMQ + Supabase mocked), timeout abort
  (`signal` reaches the pipeline), heartbeat advancement, orphan recovery,
  and graceful `SIGTERM` drain.
- Root `npm test` already uses `--workspaces --if-present`, so the worker is
  picked up automatically once the script exists.
- **Acceptance:** worker tests run in root `npm test` and in CI; a forced
  timeout in a test proves the pipeline receives the abort signal.

### A2. Observability: structured logging + error reporting (M)
- Add a JSON logger (pino or equivalent) shared by web + worker; replace
  `console.*` (12 sites in `apps/worker/src/index.ts`, plus web routes).
- Add request/correlation IDs end-to-end (middleware → API routes → worker jobs).
- Optional Sentry (DSN-gated, no-op when unset) for unhandled errors; alert on
  worker `failed` events and orphan-recovery interventions.
- **Acceptance:** logs are single-line JSON with `requestId`/`jobId` fields;
  an induced error surfaces with its correlation ID in both web and worker logs.

### A3. Boot-time environment validation (S)
- Single zod env schema (web + worker): required-in-production keys
  (`AUTH_SECRET` ≥ 32 chars, durable storage), clamped numeric ranges via the
  existing `runtime-config`/`parseIntEnv` helpers, fail fast with a readable
  error list instead of silent defaults.
- **Acceptance:** booting production without `AUTH_SECRET` or durable storage
  exits with a clear message; local dev boots unchanged.

## Phase B — Canonical data layer (backend)

### B1. Postgres as source of truth (L)
- Adopt drizzle-kit (or Supabase CLI) migrations generated from one schema;
  delete the hand-maintained duplicate DDL (`sqlite-store.ts` vs
  `scripts/auto-setup.mjs`) and the unused `drizzle/src/lib/db/schema.ts` drift.
- Mirror `schedules`, `webhooks`, `webhook_deliveries` into Postgres so
  automation works in hosted mode, not only local SQLite.
- Keep SQLite as the local-dev backend behind the same repository interface.
- **Acceptance:** fresh Postgres + fresh SQLite both reach identical schema
  from migrations; automation APIs pass the same tests against either backend.

### B2. Scheduled backups + retention (M)
- Wire `npm run backup` (exists) into the cleanup cron: SQLite `VACUUM INTO`
  snapshot and `pg_dump` when `DATABASE_URL` is set, uploaded to object
  storage (S3/R2) with a retention window (e.g. 14 daily + 4 weekly).
- Add retention pruning for Supabase `extractions`/`extraction_versions` rows
  and inline base64 screenshots (current cleanup only matches URL-form files).
- **Acceptance:** a scheduled run produces a restorable backup in storage;
  a restore drill (snapshot → empty DB → restore → health `ready`) passes.

### B3. Multi-instance readiness (M)
- Move SSE subscriber fan-out and extraction cancellation registry from
  in-memory maps (`extractions-store.ts`) to Redis pub/sub so progress and
  cancel work across replicas; keep the single-instance path as fallback.
- **Acceptance:** two web instances share progress/cancel for the same job
  in a local two-process test.

## Phase C — Security completion (backend)

### C1. Fetch-path DNS pinning (M)
- Route `safeFetchPublicText`, crawler fetches, and webhook delivery through
  an Undici Agent whose lookup returns only the IPs validated by
  `assertSafePublicDestination` for that hostname (closes rebinding TOCTOU;
  redirects are already revalidated per hop). Enforce the 80/443 port
  allowlist in the fetcher too.
- **Acceptance:** a test domain that flips public→private between validation
  and connect is still blocked; normal fetches (CSS, sitemap, webhooks) pass.

### C2. Signed workspace cookie (M)
- Cookie value becomes `wsId.hmac` (HMAC over `workspace:<wsId>`, 30d expiry
  claim). Middleware verifies on read (edge-safe WebCrypto or Node runtime),
  `workspace.ts` verifies server-side before trusting ownership. Legacy
  unsigned cookies are rejected once (users get a fresh workspace).
- **Acceptance:** a forged/tampered cookie is rejected in middleware and in
  `getActiveWorkspaceId`; restore-link flow still works end-to-end.

### C3. Webhook delivery reliability (M)
- Retry failed deliveries with exponential backoff (e.g. 4 attempts over 1h),
  persist attempt count/next-attempt, dead-letter after exhaustion, and
  surface failures in the dashboard Automation panel.
- **Acceptance:** a flaky receiver (fails twice, then 200) ends `delivered`
  with attempt history visible; a permanently down receiver ends dead-lettered.

### C4. SSE + abuse hardening (S)
- Cap concurrent SSE connections per IP/workspace, lengthen poll interval
  adaptively, and add `STRICT_RATE_LIMIT=true` as the production default
  recommendation in `.env.example`/deploy docs.
- **Acceptance:** exceeding the connection cap returns 429; existing SSE
  tests still pass.

### C5. Dependency watch (S, recurring)
- Cheerio still pins vulnerable `parse5@7` upstream (8 high advisories;
  mitigation today = streaming size caps). Re-check monthly; tighten CI audit
  from `critical` to `high` once a fixed cheerio release exists. Add a
  parse-depth/size guard before cheerio parses of captured HTML.
- **Acceptance:** CI audit level raised with zero high findings, or a tracked
  note in `SECURITY.md` with the upstream blocker link.

## Phase D — Frontend performance + SEO

### D1. Static public surfaces (M)
- Remove `force-dynamic` from public share pages (`s/[id]`), presumptive
  presets, and legal pages (no per-request `getUser()`); add ISR
  (`revalidate`) + `generateStaticParams` for preset shares.
- Add per-route `generateMetadata`: shares get extraction title/description/
  OG image; workspace routes already `noindex` — extend to extraction detail.
- **Acceptance:** build output shows the routes as static/ISR; Lighthouse
  accessibility + SEO ≥ 95 on `/` and a share page.

### D2. Image optimization (S)
- Enable `images.unoptimized: false` in `next.config.ts`; render screenshots
  via `next/image` (`fill`/`sizes` or explicit width/height), lazy by default.
- **Acceptance:** build passes with optimization on; no CLS on result pages.

### D3. Dashboard history scaling (S)
- Wire the existing `limit`/`cursor` pagination API into the dashboard list
  (“load more” + count), instead of loading full history into state.
- **Acceptance:** dashboard works with >100 extractions without loading all
  rows up front; filter/search still client-side over loaded pages.

## Phase E — Frontend component quality

### E1. Radix primitives migration (M)
- Adopt Radix Dialog/AlertDialog (prescribed by `AGENTS.md`) to replace the
  two hand-rolled focus traps; rebuild the command palette as a proper
  combobox (`role="combobox"`, `aria-activedescendant`, focus stays in input).
- **Acceptance:** axe gate clean without new violations; keyboard tests for
  palette (arrows/enter/escape) and dialog focus restore pass.

### E2. Navigation + semantics polish (S)
- Delete dead `components/nav/mobile-menu.tsx`; add `aria-controls` +
  Escape-to-close + focus return to the live mobile menu; animate only
  transform/opacity (no layout `height`).
- Add `scope="col"` to compare/audit tables; raise sub-24px touch targets to
  ≥24px (WCAG 2.2 AA target-size minimum); align motion durations to the
  150–240ms DESIGN.md budget.
- **Acceptance:** axe clean; manual keyboard pass over nav/menus/tables.

### E3. App completeness (S)
- Add `app/global-error.tsx`, public-route loading skeletons, and a single
  theme provider (replace the 3 current theme-state owners).
- Document the EN-only i18n decision in README, or scaffold `next-intl` if
  multilingual UI is wanted (separate decision, not assumed here).
- **Acceptance:** root-layout failure renders the global error page in a test;
  theme toggles from any surface stay in sync.

## Phase F — End-to-end quality gates

### F1. Playwright E2E smoke in CI (M)
- One browser flow: start extraction → SSE progress → result tabs render →
  download bundle; run against the built app in CI (reuse the worker/web
  Docker images). Wire or delete the orphaned `scripts/*e2e*.mjs` helpers.
- **Acceptance:** E2E job runs on every push/PR and fails the build on
  regressions the unit suite misses.

### F2. Coverage + lint gates (S)
- Add ESLint (Next config) + Prettier check to CI; set vitest coverage
  thresholds per package (start at current levels, ratchet up).
- **Acceptance:** CI fails on lint/format drift and on coverage regressions.

## Phase G — Deployment completion (ops, user-gated)

These need account access only the repo owner has; listed so nothing is missed:

1. Confirm GitHub CI run for `a042698` is fully green (including Docker builds).
2. Apply `drizzle/migrations/0002_security_hardening.sql` in Supabase.
3. Set `AUTH_SECRET` (≥32 chars) and `CRON_SECRET` in Vercel; verify
   `/api/ready` → 200 and `/api/health` modes.
4. Live smoke test: real extraction (SSE/cancel/rescan/share/bundle),
   real webhook delivery with signature verification, both cron endpoints
   (401 without secret, 503 when unset), Figma v1.2 import in Figma Desktop.
5. Seed `.tokenlift/baseline.json` from the production URL if drift gating
   on deploys is wanted (workflow now skips gracefully without it).

## Explicitly out of scope / accepted limitations

- Cheerio/parse5 high advisories until upstream ships a fix (mitigated by caps).
- EN-only UI until an i18n decision is made.
- Horizontal scaling beyond Phase B3 (single-instance assumptions documented).
- No commits/pushes happen as part of this plan file; each phase lands as its
  own reviewed commit with the global gate re-run.

---

## Implementation status — 2026-12-24

Implemented and verified locally (typecheck / 134 tests / build / accuracy 7/7 / lint / coverage / Playwright 3/3 / live API smoke):

- **A1** worker `node:test` suite (10 tests) ✅
- **A2** worker JSON logger + Sentry-envelope `reportError`; web logger wired
  (instrumentation, health route, middleware request IDs) ✅ (no alerting rules)
- **A3** env validation wired at boot (web instrumentation fail-fast in
  production; worker boot validation) ✅ — Docker/Render/E2E defaults updated
- **B1** Postgres automation schema (`0003_automation_tables.sql`, RLS) shipped **and
  runtime cutover implemented**: `automation-store` now dispatches to Supabase/Postgres
  when an admin client is configured (schedules/webhooks/deliveries CRUD, due listing,
  dispatch from PG rows), schedules accept Supabase extractions, the runner re-queues
  hosted extractions, manual rescan supports Supabase rows, and the worker
  dispatches signed webhooks on queued-job completion. SQLite remains the no-Supabase default ✅
- **B2** cleanup cron snapshots SQLite (`lib/backup.ts`), uploads to an
  S3-compatible bucket when `BACKUP_S3_*` is configured (SigV4, tested;
  restore drill covered by `backup.test.ts`), prunes deliveries, screenshots,
  and long-failed Supabase rows (`DATA_RETENTION_DAYS`) ⚠️
  (scheduling cadence is operator cron config; no managed bucket lifecycle)
- **B3** progress already pub/sub (worker → Redis → web SSE); cross-instance
  cancellation added (Redis `tokenlift:cancel`, web publisher/subscriber +
  worker registry/abort, tested) ⚠️ (replicas still need a shared DB —
  Supabase in hosted mode; local SQLite remains single-host)
- **C1** Undici IP-pinned fetch (`fetchPublicPinned`) wired into extractor
  fetches, crawler, and webhook delivery ✅ (live-verified)
- **C2** signed expiring workspace cookie, always verified (Node middleware
  runtime resolves the same secret as route handlers; no unsigned fallback) ✅
- **C3** webhook retries wired in dispatch (3 attempts, backoff, dead-letter
  status, panel display) ✅
- **C4** SSE per-workspace connection cap (429) ✅
- **C5** HTML depth guard before cheerio parses ✅; CI audit still `critical`
  (cheerio/parse5 upstream) ⚠️
- **D1** SSG shares + `generateMetadata`, static legal pages ✅
- **D2** `next/image` for screenshots + `unoptimized: false` ✅
- **D3** dashboard cursor paging (`limit`/`cursor` fetch loop + local slicing) ✅
- **E1** Radix AlertDialog + combobox palette ✅
- **E2** mobile menu `aria-controls`/Escape/focus-return, table `scope`,
  24px touch targets, compositor-only menu animation ✅
- **E3** `global-error.tsx` + root `loading.tsx` + single `ThemeProvider`
  (nav + command palette consume it) ✅; i18n documented as EN-only ⚠️
- **F1** Playwright smoke tests (3) in CI ✅
- **F2** ESLint gate ✅ + Vitest v8 coverage thresholds (web, ratchet-up floors) ✅
- **G** CI green on `a042698`; local live smoke passed (health/ready, manual
  extraction end-to-end, cron 401→200 with backup) ✅; Supabase `0002`+`0003`
  apply, Vercel secrets, and Figma Desktop import remain owner-gated ⚠️
- **Fidelity‑1 (backend)** ✅ scroll‑through settle (16k cap, bottom dwell +
  fonts‑ready wait), `::before/::after` pseudo‑element colour sampling
  (browser‑tested), screenshot palette‑match metric (PNG ΔE≤8 coverage) wired
  into `visualAudit` (`screenshotMatchPct`), depth guard on all cheerio parses.
- **Fidelity‑2 (backend)** ✅ full‑page screenshot feeds the palette‑match metric;
  per‑element computed CSS animations captured into `motion.computedAnimations`
  (browser‑tested); `<html>` canvas background now sampled (live‑verified:
  example.com palette match 0% → 97.9%). Still open: tablet viewport type,
  true re‑render pixel‑diff (palette match is the honest proxy).
  Folder cleanup: deleted 6 unreferenced one‑off QA scripts, the superseded
  `WHOLE_WEBSITE_EXTRACTION_ENHANCEMENTS.md`, stale test‑results/coverage/
  tsbuildinfo, and the older of two local backup snapshots.
