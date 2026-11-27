import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { runExtractionPipeline } from '../packages/extractor/src/index.ts';

const CACHE_DIR = path.resolve('apps/web/.extractions-cache');
const DATA_DIR = path.resolve('apps/web/.data');
if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// Brand-new famous live sites NOT previously extracted
const FRESH_SITES = [
  { id: 'ext_raycast', url: 'https://raycast.com/', name: 'Raycast' },
  { id: 'ext_stripe', url: 'https://stripe.com/', name: 'Stripe' },
  { id: 'ext_tailwindcss', url: 'https://tailwindcss.com/', name: 'Tailwind CSS' },
  { id: 'ext_framer', url: 'https://framer.com/', name: 'Framer' },
];

function saveToSqlite(record) {
  const req = createRequire(import.meta.url);
  const { DatabaseSync } = req('node:sqlite');
  const db = new DatabaseSync(path.join(DATA_DIR, 'tokenlift.db'));
  db.exec(`
    CREATE TABLE IF NOT EXISTS extractions (
      id TEXT PRIMARY KEY,
      url TEXT NOT NULL,
      title TEXT,
      status TEXT NOT NULL,
      step TEXT NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      user_id TEXT,
      is_public INTEGER NOT NULL DEFAULT 1,
      pages_scanned INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );
  `);
  db.prepare(`
    INSERT INTO extractions (
      id, url, title, status, step, progress, error, user_id,
      is_public, pages_scanned, created_at, updated_at, payload_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      url = excluded.url,
      title = excluded.title,
      status = excluded.status,
      step = excluded.step,
      progress = excluded.progress,
      error = excluded.error,
      user_id = excluded.user_id,
      is_public = excluded.is_public,
      pages_scanned = excluded.pages_scanned,
      updated_at = excluded.updated_at,
      payload_json = excluded.payload_json
  `).run(
    record.id,
    record.url,
    record.title,
    record.status,
    record.step,
    record.progress,
    null,
    record.user_id,
    1,
    record.pages_scanned,
    record.created_at,
    record.updated_at,
    JSON.stringify(record)
  );
  db.close?.();
}

async function extractFreshSite(site) {
  console.log(`\n========================================`);
  console.log(`Extracting fresh famous site: ${site.name} (${site.url})`);
  console.log(`========================================`);
  const startTime = Date.now();
  try {
    const result = await runExtractionPipeline(
      site.url,
      ['desktop'],
      (step, progress) => console.log(`  [${site.name}] ${progress}% - ${step}`),
      1
    );

    const screenshotDataUrl = result.desktopScreenshot
      ? `data:image/png;base64,${result.desktopScreenshot.toString('base64')}`
      : null;

    const record = {
      id: site.id,
      url: site.url,
      viewports: ['desktop'],
      status: 'done',
      step: 'Completed',
      progress: 100,
      title: result.tokens.meta.title || site.name,
      tokens: result.tokens,
      markdown: result.markdown,
      figma: result.figma,
      icons: result.icons,
      signed_screenshot_url: screenshotDataUrl,
      is_public: true,
      pages_scanned: result.tokens.meta.pagesScanned.length,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      user_id: 'usr_demo_studio',
      error: null,
    };

    fs.writeFileSync(path.join(CACHE_DIR, `${site.id}.json`), JSON.stringify(record, null, 2), 'utf-8');
    saveToSqlite(record);

    const sec = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`SUCCESS ${site.name} in ${sec}s`);
    console.log(`  - Synthesis Source: ${result.tokens.synthesis.source}`);
    console.log(`  - Colors: ${result.tokens.colors.length} | Dark Overrides: ${result.tokens.darkModeColors?.length ?? 0}`);
    console.log(`  - WCAG AA Score: ${result.tokens.wcagAudit?.scorePct ?? 'N/A'}%`);
    console.log(`  - CSS Rules: ${result.tokens.cssStats?.totalRules ?? 0} | Findings: ${result.tokens.findings?.length ?? 0}`);
    console.log(`  - SVGs: ${result.icons.length}`);
    return { site: site.name, ok: true, id: site.id, source: result.tokens.synthesis.source };
  } catch (err) {
    console.error(`FAILED ${site.name}:`, err.message);
    return { site: site.name, ok: false, error: err.message };
  }
}

async function main() {
  const results = [];
  for (const site of FRESH_SITES) {
    results.push(await extractFreshSite(site));
  }
  console.log('\n=== SUMMARY ===');
  for (const r of results) {
    console.log(`${r.site}: ${r.ok ? `OK (${r.id}, synthesis=${r.source})` : `FAILED: ${r.error}`}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
