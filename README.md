# Tokenlift

Automated Design System & Motion Reverse-Engineering Engine. Extracts OKLCH palettes, WCAG 2.2 AA/AAA contrast audits, Project Wallace CSS telemetry, typography scales, spacing grids, `:hover`/`:focus` deltas, Top/Bottom Bar scroll transitions, SVGs, and component blueprints from any live website into AI-ready `design.md`, `SKILL.md`, W3C DTCG (`tokens.dtcg.json`), Tailwind v4, shadcn/ui, Style Dictionary, and Figma variables.

---

## Quickstart (100% Free & Zero Manual Setup)

Node.js `>= 22` (includes built-in `node:sqlite`) runs the full stack with **zero API keys, zero Docker, and zero external DBs required**:

```bash
npm install
npm run setup     # Auto-creates apps/web/.env.local, initializes SQLite & builds extractor
npm run build
npm run dev       # Starts web app on http://localhost:3000
```

- **Database:** Built-in SQLite (`.data/tokenlift.db`, WAL mode) + JSON mirror cache. Override the data directory with `TOKENLIFT_DATA_DIR`.
- **LLM Synthesis:** Deterministic by default. Optional tiers are `GEMINI_API_KEY` / `OPENAI_API_KEY` (explicit keys), local Ollama (auto-discovered on your machine), and the free Pollinations endpoint **only when `FREE_LLM_ENABLED=true`** is set explicitly. Scraped data never goes to a third-party LLM without that opt-in.
- **UI language:** English only for now (i18n is a deliberate future decision; extraction `locale` controls the *target browser* locale, not the UI language).

---

## Figma Free Starter Tier Workflow (No Figma OAuth Required)

Users import directly into their **own Figma Starter (Free) Drafts** without granting Tokenlift OAuth access:

1. Extract any website and open the **Figma** tab -> click **Download Figma Plugin (.zip)** and **Download figma-payload.json**.
2. In Figma Desktop (free app), open any Drafts file -> **Plugins -> Development -> Import plugin from manifest...** -> pick `manifest.json`.
3. Upload or paste `figma-payload.json` into **Tokenlift Importer** to create variables, Swatch Boards, Text Styles, Shadow Effect Styles, Auto-Layout frames, component state sets, and SVG Vector Icons.

Figma payload schema `1.2.0` adds optional `variableCollections` (Light + Dark when dark-mode overrides were observed) and `componentSets` (from the component state matrix). Older `1.0.0` / `1.1.0` payloads still import unchanged.

---

## Automation, Webhooks & Operations

| Endpoint | Methods | Auth | Purpose |
| --- | --- | --- | --- |
| `/api/schedules` | GET, POST | Workspace session | List or create recurring re-scan schedules (1 min - 30 days) |
| `/api/schedules/{id}` | DELETE | Workspace owner | Delete a schedule |
| `/api/webhooks` | GET, POST | Workspace session | List masked webhooks or register a signed endpoint |
| `/api/webhooks/{id}` | DELETE | Workspace owner | Delete a webhook |
| `/api/cron/rescan` | GET, POST | `CRON_SECRET` | Run due schedules (returns 503 if `CRON_SECRET` is unset) |
| `/api/cron/cleanup` | GET, POST | `CRON_SECRET` | Expire old screenshots and webhook delivery logs |
| `/api/health` | GET | Public | Liveness snapshot: storage, Redis ping, queue mode, LLM mode, browser cache |
| `/api/ready` | GET | Public | Readiness probe: `200` when durable storage is ready, `503` otherwise |
| `/api/openapi` | GET | Public | OpenAPI 3.1 document for the REST surface |

- **Webhooks:** URLs are validated against the extractor's SSRF guard at creation and again at delivery time (`https` required in production, redirects rejected, 5s timeout). Deliveries send `X-TokenLift-Event`, `X-TokenLift-Timestamp`, and `X-TokenLift-Signature: sha256=HMAC(secret, "${timestamp}.${body}")`.
- **Cron auth:** Send `Authorization: Bearer <CRON_SECRET>` (Vercel Cron) or `x-cron-secret: <CRON_SECRET>`. Comparison is constant-time.
- **Progress transport:** Extraction events stream over Server-Sent Events (`/api/extractions/{id}/events`); polling is only an exponential-backoff fallback when SSE errors.
- **Rate limiting:** Atomic Redis Lua scripts with per-route scopes. `STRICT_RATE_LIMIT=true` fails closed when Redis is unreachable instead of falling back to in-memory counters.

---

## Production Deployment

### Option A - Deploy to Vercel
`vercel.json` is pre-configured for the `@tokenlift/web` monorepo with `maxDuration: 60` on API routes (Hobby plan cap). Accordingly, set `EXTRACTION_TIMEOUT_MS=50000` on Vercel for the in-process fallback path (and `extractions-store.ts` defaults to `50000` ms when `VERCEL` is set) while relying on the BullMQ worker (`apps/worker`, `EXTRACTION_TIMEOUT_MS=180000`) for long extractions:
1. Connect the repository in Vercel Dashboard (Root Directory: `.`).
2. Add optional environment variables (`GEMINI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`). Without any AI key the app runs deterministic synthesis; set `FREE_LLM_ENABLED=true` only if you explicitly want the free third-party LLM tier.
3. For full Playwright Chromium extraction on serverless, point `REDIS_URL` to Upstash/Redis and run `apps/worker` on a container host.
4. To enable scheduled rescans/cleanup on Vercel, set `CRON_SECRET`. `vercel.json` runs `/api/cron/rescan` daily (`0 2 * * *`) and `/api/cron/cleanup` daily (`0 3 * * *`) to stay within Vercel Hobby's daily cron limit (use Vercel Pro or an external scheduler if you want hourly rescans).

### Option B - Self-Host with Docker (Railway / Fly / Render / VPS)
Includes `apps/web/Dockerfile` (`mcr.microsoft.com/playwright:v1.52.0-noble` with built-in Chromium + SQLite + rootless `pwuser`) and `docker-compose.yml`:

```bash
docker compose up -d --build web
# Health check: curl http://localhost:3000/api/health
# Readiness:    curl http://localhost:3000/api/ready
```

Worker behavior is tunable via `WORKER_CONCURRENCY`, `WORKER_HEARTBEAT_MS`, `EXTRACTION_TIMEOUT_MS`, and `ORPHAN_RECOVERY_INTERVAL_MS`; jobs abort cleanly on timeout and the worker drains in-flight jobs on `SIGTERM`/`SIGINT`.

See `.env.example` for the full environment reference.

---

## CLI, MCP & CI Drift Gate

```bash
# CLI - measured tokens, observation-only exports
node packages/cli/dist/index.js https://example.com --crawl 4 --wcag --dtcg --design-md --save-output

# MCP server (stdio) for Claude Code / Cursor / Codex
node packages/mcp/dist/index.js
# tools: extract_site, get_job_status, get_design_tokens, get_color_palette,
#        get_typography, get_wcag, get_findings, export_dtcg, generate_design_md,
#        get_motion, get_components, get_css_health, lint_design_md, compare_drift

# CI drift gate (compare against a pinned baseline, fail on drift)
node scripts/ci-drift-gate.mjs --url https://example.com --baseline .tokenlift/baseline.json --max-drift 0
# --tokens tokens.dtcg.json --max-off-token 0 --approve --html drift-report.html
```

`action.yml` wraps the drift gate as a composite GitHub Action (see `.github/workflows/drift.yml`). `.github/workflows/ci.yml` runs typecheck, unit tests, build, and the accuracy report on every push/PR.

## Extraction Accuracy

Every token now carries provenance (`evidenceKind`, `confidence`, selector/CSS custom property, runner-up accent). WCAG pairs are audited from real rendered foreground/background combinations with alpha compositing; fallback role pairs are explicitly marked `estimated`. Exports are observed-only - unobserved slots are omitted rather than filled with invented defaults. DTCG exports follow W3C DTCG 2025.10 structured values. The UI audit tab and exports include a `DESIGN.md` grounding lint result, and comparison views report a 0-100 drift score with per-role CIEDE2000 delta E values.

```bash
npm run accuracy-report   # 7 deterministic fixtures: observed %, determinism, WCAG grounding, lint, self-drift
node scripts/benchmark-sites.mjs   # real-site fidelity corpus (8 sites, nightly in CI; --update-baseline to refresh benchmarks/baseline.json)
```

## Verification

```bash
npm run typecheck   # builds the extractor first so fresh clones work
npm test            # web + worker + extractor + cli + mcp (146 tests incl. axe-core a11y gate)
npm run build
npm run accuracy-report
npm run lint --workspace=@tokenlift/web   # ESLint (Next core-web-vitals + typescript)
npm run test:coverage --workspace=@tokenlift/web   # coverage gate (thresholds in vitest.config.ts)
cd apps/web && npx playwright test        # browser smoke tests (needs production build)
npm run backup      # consistent SQLite snapshot into .backups/ (+ pg_dump when DATABASE_URL is set)
```
