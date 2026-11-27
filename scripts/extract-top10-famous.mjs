import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { runExtractionPipeline } from '../packages/extractor/src/index.ts';

const CACHE_DIR = path.resolve('apps/web/.extractions-cache');
const DATA_DIR = path.resolve('apps/web/.data');
if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// Strictly NEW world-class websites (zero overlap with previous 11 extractions)
const CANDIDATE_SITES = [
  { id: 'ext_apple', url: 'https://www.apple.com/', name: 'Apple' },
  { id: 'ext_figma', url: 'https://www.figma.com/', name: 'Figma' },
  { id: 'ext_shopify', url: 'https://www.shopify.com/', name: 'Shopify' },
  { id: 'ext_notion', url: 'https://www.notion.so/', name: 'Notion' },
  { id: 'ext_webflow', url: 'https://webflow.com/', name: 'Webflow' },
  { id: 'ext_arc', url: 'https://arc.net/', name: 'Arc Browser' },
  { id: 'ext_mintlify', url: 'https://mintlify.com/', name: 'Mintlify' },
  { id: 'ext_clerk', url: 'https://clerk.com/', name: 'Clerk' },
  { id: 'ext_posthog', url: 'https://posthog.com/', name: 'PostHog' },
  { id: 'ext_lenskart', url: 'https://www.lenskart.com/', name: 'Lenskart' },
  // Clean backups ONLY if any candidate enforces an external Cloudflare/WAF block
  { id: 'ext_nextjs', url: 'https://nextjs.org/', name: 'Next.js' },
  { id: 'ext_astro', url: 'https://astro.build/', name: 'Astro' },
  { id: 'ext_cal', url: 'https://cal.com/', name: 'Cal.com' },
  { id: 'ext_sanity', url: 'https://www.sanity.io/', name: 'Sanity' },
  { id: 'ext_prisma', url: 'https://www.prisma.io/', name: 'Prisma' },
];

const TARGET_COUNT = 10;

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

async function extractOne(site) {
  console.log(`\n----------------------------------------`);
  console.log(`Extracting: ${site.name} (${site.url})`);
  const start = Date.now();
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

    const sec = ((Date.now() - start) / 1000).toFixed(1);
    console.log(
      `SUCCESS ${site.name} (${site.id}) in ${sec}s | colors=${result.tokens.colors.length} | fonts=${result.tokens.fonts.families.length} | rules=${result.tokens.cssStats?.totalRules ?? 0} | svgs=${result.icons.length} | wcag=${result.tokens.wcagAudit?.scorePct ?? 100}% | synth=${result.tokens.synthesis.source}`
    );
    return { ok: true, ...site, sec, colors: result.tokens.colors.length, svgs: result.icons.length, wcag: result.tokens.wcagAudit?.scorePct ?? 100 };
  } catch (err) {
    console.warn(`SKIPPED ${site.name}: ${err.message}`);
    return { ok: false, ...site, error: err.message };
  }
}

async function main() {
  const succeeded = [];
  const skipped = [];

  for (const site of CANDIDATE_SITES) {
    if (succeeded.length >= TARGET_COUNT) break;
    const res = await extractOne(site);
    if (res.ok) succeeded.push(res);
    else skipped.push(res);
  }

  console.log('\n========================================');
  console.log(`TOP-10 EXTRACTION COMPLETE (${succeeded.length}/${TARGET_COUNT})`);
  console.log('========================================');
  for (const s of succeeded) {
    console.log(`- ${s.name} (${s.id}): ${s.url} | ${s.colors} colors | ${s.svgs} SVGs | WCAG ${s.wcag}% | ${s.sec}s`);
  }
  if (skipped.length > 0) {
    console.log('\nSkipped / Blocked Targets:');
    for (const sk of skipped) console.log(`- ${sk.name}: ${sk.error}`);
  }
  if (succeeded.length < TARGET_COUNT) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
