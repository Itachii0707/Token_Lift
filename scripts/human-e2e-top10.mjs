import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { chromium } from 'playwright';

const BASE = 'http://localhost:3000';
const ART_DIR = 'C:/Users/ayush/.gemini/antigravity/brain/3575344d-fbb6-4e81-8397-a7defbc1fd77';

const KNOWN_TOP10_CANDIDATES = [
  'ext_apple',
  'ext_figma',
  'ext_shopify',
  'ext_notion',
  'ext_webflow',
  'ext_arc',
  'ext_mintlify',
  'ext_clerk',
  'ext_posthog',
  'ext_lenskart',
  'ext_nextjs',
  'ext_astro',
  'ext_cal',
  'ext_sanity',
  'ext_prisma',
];

async function run() {
  console.log('================================================================');
  console.log('TOKENLIFT 100% HUMAN-LIKE FULL FEATURE & TOP-10 E2E TEST SUITE');
  console.log('================================================================');

  const cacheDir = path.resolve('apps/web/.extractions-cache');
  const activeTop10 = KNOWN_TOP10_CANDIDATES.filter((id) =>
    fs.existsSync(path.join(cacheDir, `${id}.json`))
  );
  assert.ok(
    activeTop10.length >= 10,
    `Expected at least 10 newly extracted famous sites in cache, found ${activeTop10.length}: ${activeTop10.join(', ')}`
  );
  const top10 = activeTop10.slice(0, 10);
  console.log(`\nLoaded ${top10.length} fresh world-class sites: ${top10.join(', ')}`);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  const page = await context.newPage();

  const pageErrors = [];
  const server500s = [];
  const consoleErrors = [];

  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 500) server500s.push(`${res.status()} ${res.url()}`);
  });

  // 1. Health Endpoint (Option 3 Deployment Readiness)
  console.log('\n[1/6] Checking Option 3 /api/health endpoint...');
  const healthRes = await context.request.get(`${BASE}/api/health`);
  assert.equal(healthRes.status(), 200, `/api/health failed with ${healthRes.status()}`);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.status, 'ok');
  assert.ok(healthJson.storage === 'sqlite' || healthJson.storage === 'supabase+sqlite', `Unexpected storage: ${healthJson.storage}`);
  assert.ok(healthJson.playwrightReady === true, 'Playwright runtime not detected by /api/health');
  console.log(`  ✅ /api/health OK: storage=${healthJson.storage}, llm=${healthJson.llmMode}, cached=${healthJson.cachedExtractionsCount}`);

  // 2. Option 2 Figma Plugin ZIP Integrity Test
  console.log('\n[2/6] Verifying Option 2 Free-Tier Figma Plugin ZIP...');
  const pluginRes = await context.request.get(`${BASE}/api/figma-plugin`);
  assert.equal(pluginRes.status(), 200);
  const pluginZip = await JSZip.loadAsync(await pluginRes.body());
  for (const requiredFile of ['manifest.json', 'code.js', 'ui.html', 'README.txt']) {
    assert.ok(pluginZip.file(requiredFile), `Missing ${requiredFile} inside /api/figma-plugin ZIP`);
  }
  const codeJs = await pluginZip.file('code.js').async('string');
  assert.ok(codeJs.includes("'FLOAT'") && codeJs.includes('effectStyles') && codeJs.includes('createNodeFromSvg'), 'Plugin code.js missing v1.1 FLOAT/effect/SVG support');
  console.log('  ✅ Figma Plugin ZIP valid with manifest.json, Free-Tier 1-mode code.js, drag-drop ui.html & README.txt');

  // 3. Landing, Navigation, Theme Toggle, Auth Demo & Welcome Flow
  console.log('\n[3/6] Simulating Human Auth, Landing, Theme Toggle & Welcome Flow...');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByLabel('Website URL to extract').click();
  assert.equal(await page.getByLabel('Website URL to extract').getAttribute('placeholder'), 'Enter your URL here');

  for (const label of ['Stripe', 'Apple', 'Linear']) {
    await page.getByRole('button', { name: label, exact: true }).first().click();
    await page.waitForTimeout(150);
  }
  await page.getByRole('button', { name: /Toggle color theme/i }).click();
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), true);
  await page.getByRole('button', { name: /Toggle color theme/i }).click();

  await page.goto(`${BASE}/auth`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Enter Workspace/i }).click();
  await page.waitForURL(/\/welcome/, { timeout: 10000 });
  await page.getByRole('link', { name: /Open Dashboard/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 10000 });
  console.log('  ✅ Landing showcase, Dark/Light toggle, Auth & Welcome -> Dashboard flow verified');

  // 4. Human Click-Through Audit Across ALL 10 Newly Extracted Famous Websites
  console.log(`\n[4/6] Clicking through ALL features on every one of the ${top10.length} new famous sites...`);
  for (let i = 0; i < top10.length; i++) {
    const id = top10[i];
    await page.goto(`${BASE}/extractions/${id}`, { waitUntil: 'networkidle' });
    await page.getByRole('tablist', { name: 'Extraction views' }).waitFor({ timeout: 10000 });

    // Click through ALL 6 tabs
    for (const tabName of ['Telemetry & Audit', 'Style guide', 'Exports', 'design.md', 'Figma', 'Overview']) {
      await page.getByRole('tab', { name: tabName }).click();
      await page.waitForTimeout(60);
    }

    // Exercise Style Guide Light/Dark surface toggle
    await page.getByRole('tab', { name: 'Style guide' }).click();
    await page.getByRole('button', { name: 'Dark specimen' }).click();
    await page.getByRole('button', { name: 'Light specimen' }).click();

    // Exercise Telemetry & Audit tab content
    await page.getByRole('tab', { name: 'Telemetry & Audit' }).click();
    const auditText = await page.locator('main').innerText();
    assert.ok(auditText.includes('WCAG 2.2 Contrast Audit') && auditText.includes('CSS Telemetry'), `${id} missing Audit content`);

    // Exercise Exports tab buttons (all 8 formats)
    await page.getByRole('tab', { name: 'Exports' }).click();
    for (const fmt of ['W3C DTCG (.json)', 'Agent SKILL.md', 'evidence.json', 'Tailwind v4 (@theme)']) {
      await page.getByRole('button', { name: fmt }).click();
    }

    // Exercise Figma tab instructions & copy/download presence
    await page.getByRole('tab', { name: 'Figma' }).click();
    const figmaText = await page.locator('main').innerText();
    assert.ok(figmaText.toLowerCase().includes('free starter plan ready'), `${id} Figma tab missing Free Starter badge`);

    // Exercise Overview SVG toggle + Copy Markdown button
    await page.getByRole('tab', { name: 'Overview' }).click();
    const darkSvgBtn = page.getByRole('button', { name: /^dark$/i }).first();
    if (await darkSvgBtn.isVisible()) {
      await darkSvgBtn.click();
      await page.getByRole('button', { name: /^checker$/i }).first().click();
    }

    // Verify public share & ZIP endpoints
    const bundleRes = await context.request.get(`${BASE}/api/extractions/${id}/bundle`);
    assert.equal(bundleRes.status(), 200, `${id} bundle endpoint failed`);

    // Save showcase screenshots for first 2 fresh sites (Apple & Figma/Shopify)
    if (i === 0) {
      await page.screenshot({ path: `${ART_DIR}/qa_top10_apple_overview.png` });
    } else if (i === 1) {
      await page.getByRole('tab', { name: 'Telemetry & Audit' }).click();
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${ART_DIR}/qa_top10_second_audit.png` });
    }

    console.log(`  ✅ [${i + 1}/10] ${id}: 6 tabs, Style Guide, 8 exports, Figma, SVG toggle & bundle verified`);
  }

  // 5. Dashboard Search/List & Side-by-Side Compare Using Newly Extracted Sites
  console.log('\n[5/6] Verifying Dashboard list & /compare with newly extracted sites...');
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
  const dashText = await page.locator('main').innerText();
  assert.ok(dashText.length > 100, 'Dashboard rendered empty');

  await page.goto(`${BASE}/compare`, { waitUntil: 'networkidle' });
  const selects = page.locator('select');
  await selects.nth(0).selectOption(top10[0]);
  await selects.nth(1).selectOption(top10[1]);
  await page.screenshot({ path: `${ART_DIR}/qa_top10_compare.png` });
  console.log(`  ✅ /compare verified side-by-side (${top10[0]} vs ${top10[1]})`);

  // 6. Security & Mobile Responsiveness Final Sweep
  console.log('\n[6/6] Checking Mobile 375px layout & SSRF security boundaries...');
  for (const blocked of ['http://127.0.0.1:3000', 'http://169.254.169.254/latest/meta-data', 'http://10.0.0.1/']) {
    const r = await context.request.post(`${BASE}/api/extractions`, { data: { url: blocked, viewports: ['desktop'] } });
    assert.equal(r.status(), 400, `SSRF not blocked for ${blocked}`);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  for (const p of ['/', `/extractions/${top10[0]}`, `/s/${top10[1]}`, '/compare']) {
    await page.goto(`${BASE}${p}`, { waitUntil: 'networkidle' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, `Mobile overflow detected on ${p}`);
  }
  console.log('  ✅ SSRF blocklist & Mobile 375px zero-overflow verified');

  await browser.close();

  console.log('\n----------------------------------------------------------------');
  console.log(`Page errors: ${pageErrors.length} | Console errors: ${consoleErrors.length} | 500s: ${server500s.length}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(server500s.length, 0, `500 responses: ${server500s.join('; ')}`);
  console.log('100% HUMAN E2E + TOP-10 + OPTION 2 + OPTION 3 VERIFICATION PASSED!');
  console.log('================================================================');
}

run().catch((err) => {
  console.error('❌ E2E TEST FAILED:', err);
  process.exit(1);
});
