# Tokenlift

Automated Design System & Motion Reverse-Engineering Engine. Extracts OKLCH palettes, WCAG 2.2 AA/AAA contrast audits, Project Wallace CSS telemetry, typography scales, spacing grids, `:hover`/`:focus` deltas, Top/Bottom Bar scroll transitions, SVGs, and component blueprints from any live website into AI-ready `design.md`, `SKILL.md`, W3C DTCG (`tokens.dtcg.json`), Tailwind v4, shadcn/ui, Style Dictionary, and Figma variables.

---

## Quickstart (100% Free & Zero Manual Setup)

Node.js `>= 22` (includes built-in `node:sqlite`) runs the full stack with **zero API keys, zero Docker, and zero external DBs required**:

```bash
npm install
npm run setup     # Auto-creates apps/web/.env.local, initializes .data/tokenlift.db & builds extractor
npm run build
npm run dev       # Starts web app on http://localhost:3000
```

- **Database:** Built-in SQLite (`apps/web/.data/tokenlift.db`) + JSON mirror cache (`.extractions-cache/`).
- **LLM Synthesis:** Multi-tier auto cascade (`GEMINI_API_KEY` / `OPENAI_API_KEY` -> Local Ollama -> Zero-key Free Pollinations OpenAI endpoint -> Deterministic fallback).

---

## Figma Free Starter Tier Workflow (No Figma OAuth Required)

Users import directly into their **own Figma Starter (Free) Drafts** without granting Tokenlift OAuth access:

1. Extract any website and open the **Figma** tab -> click **Download Figma Plugin (.zip)** and **Download figma-payload.json**.
2. In Figma Desktop (free app), open any Drafts file -> **Plugins -> Development -> Import plugin from manifest...** -> pick `manifest.json`.
3. Upload or paste `figma-payload.json` into **Tokenlift Importer** to create single-mode Color/Spacing/Radius variables, Swatch Board, Text Styles, Shadow Effect Styles, Auto-Layout frames, and SVG Vector Icons.

---

## Production Deployment (Option 3)

### Option A — Deploy to Vercel
`vercel.json` is pre-configured for the `@tokenlift/web` monorepo with `maxDuration: 60` on API routes:
1. Connect the repository in Vercel Dashboard (Root Directory: `.`).
2. Add optional environment variables (`GEMINI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) or run in `AI_PROVIDER=free-auto` mode.
3. For full Playwright Chromium extraction on serverless, point `REDIS_URL` to Upstash/Redis and run `apps/worker` on a container host.

### Option B — Self-Host with Docker (Railway / Fly / Render / VPS)
Includes `apps/web/Dockerfile` (`mcr.microsoft.com/playwright:v1.52.0-noble` with built-in Chromium + SQLite + rootless `pwuser`) and `docker-compose.yml`:

```bash
docker compose up -d --build web
# Health check: curl http://localhost:3000/api/health
```

---

## Verification

```bash
npm run typecheck
npm test
npm run build
```
