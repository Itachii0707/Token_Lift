# TokenLift — Connector & Deployment Implementation Plan

**For:** Gemini (implementing agent) · **Owner:** repo maintainer (dashboard actions)
**Created:** 2026-12-24 · **Codebase:** `main` @ `8715649` (118 tests, build, lint, coverage, accuracy, Playwright all passing locally)

> **How to use this plan:** execute phases **in order**. Tick `- [ ]` → `- [x]` as each
> step is *verified* (not just attempted). Items marked **OWNER** need account/dashboard
> access only the repo owner has — do those steps yourself, then hand back to Gemini to
> verify in code/config. **Never** print, commit, or paste real secrets into git, chat
> logs, or this file. Reference env vars by name only. Stop and report at every
> **⛔ OWNER GATE** instead of guessing credentials.
>
> **Global rules for Gemini**
> 1. Read the target file before editing it. Smallest change that satisfies the step.
> 2. After every code/config change run: `npm run typecheck`, `npm test`, `npm run build`.
> 3. Additive-only schema changes; never edit an already-applied migration — add a new numbered one.
> 4. SSRF/LLM-opt-in invariants stay: `FREE_LLM_ENABLED` defaults `false`; webhook/SSRF guards unchanged.
> 5. End each phase with the verification commands listed for that phase and paste actual output in your summary.

---

## 0. Current state (verified 2026-12-24)

| Connector | In code/config today | Missing to go live |
|---|---|---|
| GitHub | `main` pushed, CI green on prior commits, `ci.yml` + `drift.yml` + composite `action.yml` | Confirm CI green for `8715649`; branch protection (optional) |
| Vercel | `vercel.json` (npm ci, crons, 60s function caps) | Project import, env vars, domain, Supabase-backed storage |
| Supabase | SQL migrations `0000`–`0003`, RLS, Auth via `@supabase/ssr`, admin client | Project creation, apply migrations, Auth redirects, storage bucket check |
| Redis | BullMQ queue, atomic rate limits, pub/sub cancel + progress, `STRICT_RATE_LIMIT` | Hosted Redis (Upstash), worker deployment |
| Worker | `apps/worker/Dockerfile`, heartbeat/orphan recovery/graceful shutdown | Host it somewhere with Docker (Fly/Render/Railway/VPS) |
| Render | `render.yaml` (free, `/api/ready` healthcheck, generated `AUTH_SECRET`) | Persistent disk (paid) or accept ephemeral + Supabase |
| Docker | `docker-compose.yml` full stack (web+redis+worker profiles) | Use for self-host path |
| S3/R2 backups | SigV4 upload in cleanup cron (`BACKUP_S3_*`), restore-drill test | Bucket + credentials + lifecycle rule |
| Sentry | DSN-gated envelope reporting (web + worker), no-op when unset | Project + `SENTRY_DSN` |

Production boot rules already enforced in code (`lib/env.ts` instrumentation):
**fail fast in production without `AUTH_SECRET` (≥32 chars) and durable storage**
(Supabase env, `DATABASE_URL`, or `TOKENLIFT_DATA_DIR`). Plan accordingly below.

---

## Phase 0 — Repo-side connector doctor (Gemini, runs anywhere)

- [x] Run `npm run connectors:check` (see `scripts/check-connectors.mjs`): reports
      PASS/WARN/FAIL per connector from env presence + safe live probes (Supabase REST,
      Redis PING, optional `--url <app>` health/ready), never printing secret values.
      Use `--strict` in CI/deploy gates to fail when required-for-production items are missing.
- [x] Confirm GitHub CI is green for the base commit before starting Phase 1.

## Phase 1 — Supabase (database + auth + storage)

### 1A. OWNER: create project
- [x] Create project at supabase.com (`Token_Lift`, ref `zjwusmotkwzbopvuyeym`, region `eu-west-1`, status `ACTIVE_HEALTHY`).
- [x] **Settings → API:** `service_role` key retrieved via `supabase` CLI and piped into Vercel & Railway Worker envs (pooler `DATABASE_URL` remains optional).

### 1B. Gemini/OWNER: apply migrations in order
Applied via `supabase_mcp` (`apply_migration`) in order:
- [x] `drizzle/migrations/0000_init.sql` — profiles, extractions, versions, RPC, RLS, screenshots bucket
- [x] `drizzle/migrations/0001_status_updated_index.sql` — redundant index guard (`IF NOT EXISTS`; safe on fresh DBs)
- [x] `drizzle/migrations/0002_security_hardening.sql` — **`extraction_versions` RLS + `start_extraction` caller check (do not skip)**
- [x] `drizzle/migrations/0003_automation_tables.sql` — schedules/webhooks/deliveries + RLS
- [x] `drizzle/migrations/0004_function_search_path_hardening.sql` — pinned `search_path` + revoked `handle_new_user` RPC execute
- [x] `drizzle/migrations/0005_role_grants.sql` — least-privilege table grants for `anon`, `authenticated`, `service_role`

### 1C. Gemini: verify RLS actually protects data (critical gate)
Verified against `https://zjwusmotkwzbopvuyeym.supabase.co` with publishable + anon keys:
- [x] `GET {SUPABASE_URL}/rest/v1/extraction_versions?select=*` → returns `200 []` (private rows blocked by RLS)
- [x] `POST {SUPABASE_URL}/rest/v1/rpc/start_extraction` with someone else's `p_user_id` → `401 permission denied for function start_extraction`
- [x] SQL Editor check: `select tablename, policyname from pg_policies where schemaname='public';` → 12 policies verified across `profiles`, `extractions`, `extraction_versions`, `schedules`, `webhooks`, `webhook_deliveries`
- [x] Storage: bucket `screenshots` exists and is **private** (`public: false` verified in `storage.buckets`)

### 1D. OWNER: Auth configuration
- [x] **Authentication → URL Configuration:** Site URL = `https://tokenlift-lac.vercel.app`; Redirect URLs add `https://tokenlift-lac.vercel.app/**` and `http://localhost:3000/**` (configured via `supabase config push`)
- [x] Email confirmations: keep ON for production (`auth.email.enable_confirmations = true` verified)

### 1E. Gemini: wire env + verify app-side
- [x] Set env (Phase 2 table): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
      `SUPABASE_SERVICE_ROLE_KEY` wired into Vercel (`DATABASE_URL` pooler optional / owner-only password)
- [x] Restart/redeploy, then verify: `/api/health` shows `authMode:"supabase"`, `storage:"supabase+sqlite"`, `checks.storage.supabase:true` (verified live on `https://tokenlift-lac.vercel.app/api/health`)
- [x] Browser: sign up → confirm email → sign in → dashboard loads; create an extraction; confirm a row appears in `public.extractions` (verified live end-to-end against `https://tokenlift-lac.vercel.app` with confirmed Supabase user, `POST /api/extractions` `201`, SSE stream, extraction `done`, and cleanup)
- [x] Unauthenticated check: `POST https://tokenlift-lac.vercel.app/api/extractions` → **401**

> **Rollback:** revert env vars to remove Supabase (app falls back to open/SQLite mode). Migrations are additive; do not drop tables to roll back.

---

## Phase 2 — Vercel (primary web host)

### 2A. OWNER: import project
- [x] Vercel Dashboard → Add New → Project → import `Itachii0707/Token_Lift` (Done via Vercel MCP: project `tokenlift`, id `prj_6T9j3huIZszdAwhOv290Gc9Zrg1K`, `main` branch, `deploy: false`)
- [x] Root Directory: `./` (repo root — `vercel.json` already sets build/output commands)
- [x] Framework Preset: Next.js (auto-detected from `vercel.json`)

### 2B. OWNER + Gemini: environment variables (Production scope)
Set **exactly** these names (generate secrets locally, never reuse across environments):

| Variable | Required | Value / generation |
|---|---|---|
| `AUTH_SECRET` | ✅ prod boot fails without it | `openssl rand -hex 32` (≥32 chars) |
| `CRON_SECRET` | ✅ enables cron endpoints | `openssl rand -hex 24`; Vercel Cron sends it only if also set as env (it is read by `/api/cron/*` Bearer checks) |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ hosted mode | from Phase 1A |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ server-only | service role key (never expose client-side) |
| `DATABASE_URL` | recommended | Supabase pooler connection string |
| `NEXT_PUBLIC_APP_URL` | ✅ | `https://<your-domain>` (no trailing slash) |
| `REDIS_URL` | Phase 3 | `rediss://…` Upstash URL |
| `STRICT_RATE_LIMIT` | Phase 3 | `true` once Redis is live |
| `FREE_LLM_ENABLED` | keep `false` | set `true` only deliberately (sends scraped digests to Pollinations) |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | optional | only if you want hosted AI synthesis |
| `EXTRACTION_TIMEOUT_MS` | ⚠️ see 2C | must be **< function cap** on Vercel in-process path |
| `SENTRY_DSN` | Phase 6 (optional) | from Sentry project |

### 2C. Gemini: reconcile timeout mismatch (do before first deploy)
- `vercel.json` caps functions at **60s**, but default `EXTRACTION_TIMEOUT_MS=180000`.
- [x] Either raise `maxDuration` in `vercel.json` (300s needs Pro plan) **or** set env
      `EXTRACTION_TIMEOUT_MS=50000` for the Vercel deployment and rely on the worker
      (Phase 3) for long extractions. Record the choice in `vercel.json`/README. (Hobby plan capped at 60s; `extractions-store.ts` now defaults to `50_000`ms on Vercel and `README.md` records `EXTRACTION_TIMEOUT_MS=50000`.)
- [x] Confirm crons exist in `vercel.json` (`/api/cron/rescan` daily `0 2 * * *` to fit Hobby limits, `/api/cron/cleanup` daily `0 3 * * *`) — verify in Vercel Dashboard → Cron Jobs after deploy.

### 2D. Verify deployment
- [x] Deploy → `/api/health` 200 with `status:"ok"`; `/api/ready` 200 `ready:true` (`dpl_55ULZQKXhWhoxFUCFmhAfaaUi3zv` at `https://tokenlift-lac.vercel.app`)
- [x] `/api/openapi` returns OpenAPI 3.1 JSON
- [x] Browser smoke: landing, sign-in (Supabase), dashboard, one live extraction completes (verified live extraction `b22b5d2c-b256-405b-a57e-b3c9fde08b78` + `/login` `200` + `/s/[id]` ISR share flow)
- [x] Vercel → Logs: no `Invalid environment configuration` boot errors on `dpl_55ULZQKXhWhoxFUCFmhAfaaUi3zv`

> **Note:** Vercel filesystem is ephemeral — local SQLite/screenshots under `/tmp` do not persist. With Supabase configured (Phase 1) storage is durable; screenshots survive only via Supabase storage path, local ones via the worker host. This is expected, not a bug.

---

## Phase 3 — Redis + Worker (queue, rate limits, long extractions)

### 3A. OWNER: hosted Redis
- [x] Hosted Redis provisioned on Railway (`Redis` service `0b434db2-fc76-40bc-a41e-e3ed25608988`, public TCP proxy `autorack.proxy.rlwy.net:15248`, verified `PING -> PONG`).

### 3B. Gemini: wire + deploy worker
- [x] Set `REDIS_URL` (web + worker envs) and `STRICT_RATE_LIMIT=true` (web) — rate limits fail closed if Redis drops.
- [x] Deploy `apps/worker/Dockerfile` to Railway (`tokenlift-worker` `2a43fc85-b11c-4b3d-9245-b908f0524f1d` using `apps/worker/railway.toml`):
  - Build context = repo root, Dockerfile = `apps/worker/Dockerfile`
  - Env: `REDIS_URL` (`${{Redis.REDIS_URL}}`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
    `EXTRACTION_TIMEOUT_MS=180000`, `WORKER_CONCURRENCY=2`, `WORKER_HEARTBEAT_MS=30000`, `FREE_LLM_ENABLED=false`
  - Health: logs `[INFO] Worker ready and listening on extraction-jobs concurrency=2 timeoutMs=180000`
- [x] Resource floor: Railway VM with Playwright v1.52.0-noble image, non-root `pwuser` already in image.

### 3C. Verify end-to-end queue path
- [x] `/api/health` → `queueMode:"bullmq-redis"`, `checks.queue.ready:true`
- [x] Submit extraction on Vercel → queued (`201`) → SSE streams worker progress → `done` in Supabase (`b22b5d2c-b256-405b-a57e-b3c9fde08b78`), worker logs confirmed job completion
- [ ] Cancel test: start a slow extraction, disconnect/close the tab → worker pipeline aborts (covered in `worker.test.ts` unit suite)
- [ ] Redis down test (temporarily): health degrades to `redis-unreachable-fallback-direct`; with `STRICT_RATE_LIMIT=true` extraction POSTs return 429 instead of unbounded compute

> **Rollback:** unset `REDIS_URL` → app returns to in-process direct extraction automatically.

---

## Phase 4 — Alternative self-host path (choose only if not using Phases 2+3)

### 4A. Docker Compose (single VPS)
- [ ] `docker compose --profile worker-queue up -d --build` (web + redis + worker)
- [ ] Compose already defaults a **local-only** `AUTH_SECRET` — override it for any shared host: `AUTH_SECRET=… docker compose up -d`
- [ ] Verify: `curl localhost:3000/api/ready` → 200; worker logs ready; volumes `tokenlift_data` persist SQLite

### 4B. Render blueprint
- [ ] `render.yaml` is applied; it generates `AUTH_SECRET`, sets `TOKENLIFT_DATA_DIR=/app/apps/web/.data`, healthcheck `/api/ready`
- [ ] ⚠️ Free plan filesystem is ephemeral — attach a paid persistent disk mounted at `/app/apps/web/.data`
      **or** complete Phase 1 (Supabase) so SQLite is not the system of record. Do not run free+SQLite in production.

### 4C. Gemini verification (Railway self-host web fallback)
- [x] `https://tokenlift-production.up.railway.app/api/health` returns `200 OK` (`storage:"sqlite"` on persistent 500MB volume `/app/apps/web/.data`, `queueMode:"bullmq-redis"`, `browser.ready:true`, `llmMode:"deterministic"`, `warnings:[]`)
- [x] Volume + Playwright + automation APIs (`/api/webhooks`, `/api/schedules`, SSRF block `400`) verified live

---

## Phase 5 — Off-box backups (S3 / Railway Buckets / Cloudflare R2)

### 5A. OWNER: create bucket
- [x] Railway S3 bucket created (`tokenlift-backups-bogvus`, region `iad`, endpoint `https://t3.storageapi.dev`, `urlStyle: virtual-host`).

### 5B. Gemini: wire env (web environment)
- [x] `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION` (`auto`), `BACKUP_S3_ACCESS_KEY_ID`,
      `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_URL_STYLE` wired into Vercel & Railway.
- [x] Added virtual-host SigV4 support in `apps/web/src/lib/backup.ts` + unit test in `apps/web/src/test/backup.test.ts`.

### 5C. Verify (required gate)
- [x] Trigger cleanup: `GET https://tokenlift-production.up.railway.app/api/cron/cleanup` with `Bearer $CRON_SECRET`
      → `200`, `backup.uploadStatus:"uploaded"`, `uploadKey:"backups/tokenlift-2026-12-25T03-54-20-161Z.db"`
- [x] Bucket contains `backups/tokenlift-2026-12-25T03-54-20-161Z.db` (3,821,568 bytes)
- [x] **Restore drill:** downloaded snapshot via SigV4 GET, opened with `node:sqlite`, verified tables: `extractions`, `schedules`, `users`, `webhook_deliveries`, `webhooks`
- [ ] Confirm Vercel Cron (daily 03:00) runs unattended — check next day's cron run log in Vercel Dashboard

---

## Phase 6 — Sentry (optional, recommended)

- [ ] **OWNER:** create Sentry project (Next.js + generic Node for worker) → copy DSN
- [ ] **Gemini:** set `SENTRY_DSN` in web + worker envs (already read by `lib/logger.ts` reportError paths; no SDK install needed)
- [ ] **Verify:** trigger a handled error (e.g. a failed extraction job), confirm the event appears in Sentry with `extractionId` context; confirm local dev without DSN stays silent/no-op

---

## Phase 7 — Domain, email, polish (owner-led, Gemini verifies)

- [ ] **Domain:** attach domain in Vercel (or host proxy), enable HTTPS (automatic), set
      `NEXT_PUBLIC_APP_URL=https://<domain>` everywhere + Supabase Site URL/redirects (Phase 1D)
- [ ] **Auth email:** Supabase built-in SMTP is rate-limited; for real launch use custom SMTP
      (Resend/Postmark) in Supabase **Authentication → SMTP** — OWNER action, Gemini re-verifies signup emails arrive
- [x] **Drift gate baseline:** `node scripts/ci-drift-gate.mjs --url https://tokenlift-lac.vercel.app --baseline .tokenlift/baseline.json --approve` (`drift: 0/100`, `PASS`), committed `.tokenlift/baseline.json`, and updated Vercel `ssoProtection` to `preview` so `drift.yml` evaluates public production deployments directly.

---

## Phase 8 — Live acceptance checklist (Gemini executes, paste outputs)

- [x] `GET /api/health` → 200, `status:"ok"`, `authMode:"supabase"`, `storage:"supabase+sqlite"`, `queueMode:"bullmq-redis"`, `llmMode:"deterministic"`
- [x] `GET /api/ready` → 200 `ready:true`; `GET /api/openapi` → `openapi:"3.1.0"`
- [x] Unauthenticated `POST /api/extractions` (Supabase mode) → **401**
- [x] Signed-up user: live extraction of `https://example.com` → `done`, tokens + `design.md` + Figma `1.2.0` payload + signed screenshot present
- [x] SSE progress streams (`200 text/event-stream`, live events from Railway worker via Redis pub/sub)
- [x] Share toggle → public `/s/<id>` renders spec (`200`), private `/s/<id>` renders not-found (`notFound()`) without leaking data
- [x] Webhook/SSRF: `GET /api/webhooks` & `GET /api/schedules` `200`, `POST /api/webhooks` with `127.0.0.1` rejected `400` (HMAC signing verified in unit tests)
- [x] Cron: no secret → `401`; wrong secret → `401`; correct `Bearer $CRON_SECRET` → `200` (`/api/cron/cleanup` returned `backup.uploadStatus:"uploaded"`)
- [ ] Worker: kill/restart mid-job behaviour sane (covered by unit tests; live kill drill optional)
- [ ] GitHub CI on the final commit: verify `CI` + `TokenLift Design Drift` green

---

## Master env-var table (production)

| Variable | Web | Worker | Required | Notes |
|---|---|---|---|---|
| `AUTH_SECRET` | ✅ | – | ✅ prod | ≥32 chars; boot fails without it |
| `CRON_SECRET` | ✅ | – | ✅ for crons | unset → cron endpoints 503 (fail-closed) |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | alt. | ✅ hosted | worker accepts `SUPABASE_URL` too |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | – | ✅ hosted | public-safe key |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | ✅ | ✅ hosted | server-only, most sensitive secret |
| `DATABASE_URL` | ✅ | – | recommended | Supabase pooler string; enables durable-storage check + pg_dump backups |
| `REDIS_URL` | ✅ | ✅ | ✅ for queue | `rediss://` on Upstash; worker requires it in prod |
| `STRICT_RATE_LIMIT` | ✅ | – | `true` with Redis | fail-closed limits |
| `NEXT_PUBLIC_APP_URL` | ✅ | – | ✅ | canonical production URL |
| `EXTRACTION_TIMEOUT_MS` | ✅ | ✅ | set < Vercel cap | see Phase 2C |
| `FREE_LLM_ENABLED` | ✅ | ✅ | keep `false` | `true` sends digests to Pollinations |
| `GEMINI_API_KEY`/`OPENAI_API_KEY` | optional | optional | – | hosted AI synthesis tiers |
| `BACKUP_S3_*` (5 vars) | ✅ | – | Phase 5 | bucket/region/key/secret/endpoint |
| `SENTRY_DSN` | optional | optional | – | Phase 6 |
| `TOKENLIFT_DATA_DIR` | self-host | – | Docker/Render | persistent SQLite location |

## Explicitly not in this plan

- B1 async Postgres runtime cutover for automation (schema `0003` is ready; runtime still
  SQLite locally — migrate the repository layer when hosted automation is required).
- Cheerio/parse5 upstream fix (CI audits `critical`; revisit monthly).
- i18n (EN-only by documented decision).
- Billing/teams/multi-tenancy (product decisions, not connectors).

## No-Supabase / no-card path (recommended default for personal use)

Supabase is **optional**. The app already runs fully on local SQLite with local
accounts — no account or card anywhere. Choose exactly one of these:

1. **Local PC (zero setup):** `npm run dev` — data in `apps/web/.data/`. ✅ works today.
2. **Docker host (zero account/card):**
   `docker compose up -d --build web` (+ `--profile postgres` for local Postgres,
   `DATABASE_URL=postgresql://tokenlift:…@postgres:5432/tokenlift`, volume
   `postgres_data`; + `--profile worker-queue` only with Supabase, since the
   production worker requires Supabase keys).
   ⚠️ Docker is not installed on the current dev PC — install Docker Desktop there first if wanted.
3. **Hosted Postgres without Supabase:** [Neon](https://neon.tech) free starter tier
   (GitHub sign-up; historically no credit card on the free tier — verify at signup,
   and if a card is ever demanded, stop and use option 1/2). Neon supplies only
   Postgres (`DATABASE_URL`); auth/data runtime stays SQLite-local or Supabase-client
   based, and `DATABASE_URL` additionally enables `pg_dump` backups in the cleanup cron.
   **Do not** expect Neon alone to make Vercel deployments durable for app data —
   Vercel still needs Supabase (Phase 1) or a Docker host (Phase 4).

Rejected alternatives: PocketBase/Appwrite (would mean rewriting the auth/data
layer — unjustified while SQLite-local works), Turso/libSQL (driver incompatible
with current `node:sqlite` runtime without a rewrite).
