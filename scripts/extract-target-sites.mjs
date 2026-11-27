import fs from 'node:fs';
import path from 'node:path';
import { runExtractionPipeline } from '../packages/extractor/src/index.ts';

const CACHE_DIR = path.resolve('apps/web/.extractions-cache');
if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

const SITES = [
  { id: 'ext_landonorris', url: 'https://landonorris.com/', name: 'Lando Norris' },
  { id: 'ext_resend', url: 'https://resend.com/', name: 'Resend' },
  { id: 'ext_linear', url: 'https://linear.app/', name: 'Linear' },
  { id: 'ext_vercel', url: 'https://vercel.com/', name: 'Vercel' },
  { id: 'ext_supabase', url: 'https://supabase.com/', name: 'Supabase' },
];

async function extractSite(site) {
  console.log(`\n========================================`);
  console.log(`🚀 Starting extraction: ${site.name} (${site.url})`);
  console.log(`========================================`);

  const startTime = Date.now();
  try {
    const result = await runExtractionPipeline(
      site.url,
      ['desktop'],
      (step, progress) => {
        console.log(`  [${site.name}] ${progress}% - ${step}`);
      },
      1 // Scan primary page thoroughly
    );

    let screenshotDataUrl = null;
    if (result.desktopScreenshot) {
      screenshotDataUrl = `data:image/png;base64,${result.desktopScreenshot.toString('base64')}`;
      console.log(`  📸 Screenshot captured: ${result.desktopScreenshot.length} bytes`);
    }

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
      created_at: new Date(Date.now() - Math.floor(Math.random() * 3600000)).toISOString(),
      updated_at: new Date().toISOString(),
      user_id: 'usr_demo_studio',
      error: null,
    };

    const outPath = path.join(CACHE_DIR, `${site.id}.json`);
    fs.writeFileSync(outPath, JSON.stringify(record, null, 2), 'utf-8');

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`✅ Extracted ${site.name} in ${duration}s!`);
    console.log(`   - Colors: ${result.tokens.colors?.length || 0}`);
    console.log(`   - Font families: ${result.tokens.fonts?.families?.length || 0}`);
    console.log(`   - Type scales: ${result.tokens.fonts?.scale?.length || 0}`);
    console.log(`   - Spacing tokens: ${result.tokens.layout?.spacing?.length || 0}`);
    console.log(`   - Components: ${result.tokens.components?.length || 0}`);
    console.log(`   - Saved to: ${outPath}`);
    return { ok: true, site: site.name, tokens: result.tokens };
  } catch (err) {
    console.error(`❌ Failed extracting ${site.name}:`, err.message);
    return { ok: false, site: site.name, error: err.message };
  }
}

async function main() {
  console.log('Starting batch extraction for test websites...');
  const results = [];
  for (const site of SITES) {
    const res = await extractSite(site);
    results.push(res);
  }

  console.log('\n========================================');
  console.log('SUMMARY:');
  for (const r of results) {
    console.log(`- ${r.site}: ${r.ok ? 'SUCCESS' : 'FAILED: ' + r.error}`);
  }
  console.log('========================================');
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
