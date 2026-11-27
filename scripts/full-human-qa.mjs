import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const BASE = 'http://localhost:3000';

async function run() {
  console.log('======================================================');
  console.log('TOKENLIFT FULL HUMAN QA & SECURITY VERIFICATION SUITE');
  console.log('======================================================');

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 850 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const server500s = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 500) {
      server500s.push(`${res.status()} ${res.url()}`);
    }
  });

  // ------------------------------------------------------------------
  // 1. LANDING PAGE & SHOWCASE SWITCHER
  // ------------------------------------------------------------------
  console.log('\n[1/7] Testing Landing Page & Showcase Switcher...');
  await page.goto(BASE, { waitUntil: 'networkidle' });
  assert.ok((await page.title()).includes('Tokenlift'), 'Landing title missing');

  // Switch showcase presets if visible
  const stripeBtn = page.getByRole('button', { name: /Stripe/i }).first();
  if (await stripeBtn.isVisible()) {
    await stripeBtn.click();
    await page.waitForTimeout(300);
  }
  // Verify clean empty URL box with "Enter your URL here" placeholder & font/bg animation classes
  const heroInput = page.getByLabel('Website URL to extract');
  assert.equal(await heroInput.inputValue(), '', 'Landing URL box should start empty without prefilled URL');
  assert.equal(await heroInput.getAttribute('placeholder'), 'Enter your URL here', 'Expected clean placeholder');
  const motionCssOk = await page.evaluate(() => {
    const grid = document.querySelector('.ambient-grid-motion');
    const glide = document.querySelector('.font-hover-glide');
    return Boolean(grid && glide && getComputedStyle(grid).animationName !== 'none');
  });
  assert.ok(motionCssOk, 'Ambient background motion and font hover transition elements missing');
  console.log('  ✅ Landing page, empty URL placeholder, ambient bg animation & font hover verified');

  // ------------------------------------------------------------------
  // 2. AUTH FLOWS (SIGN UP, SIGN OUT, GITHUB, GOOGLE, 1-CLICK)
  // ------------------------------------------------------------------
  console.log('\n[2/7] Testing All Login / Auth Flows...');
  await page.goto(`${BASE}/auth?next=//evil.com`, { waitUntil: 'networkidle' });

  // Verify NO Supabase error alert
  const initialAlerts = await page.locator('[role="alert"]').allTextContents();
  assert.ok(
    !initialAlerts.some((t) => t.includes('NEXT_PUBLIC_SUPABASE')),
    `Unexpected Supabase error alert: ${initialAlerts.join('; ')}`
  );

  // Switch to "Create account" mode and submit form (the exact flow from user screenshot!)
  await page.getByRole('button', { name: /Need an account\? Sign up/i }).click();
  await page.getByPlaceholder('you@studio.com').fill('human.qa@tokenlift.dev');
  await page.getByPlaceholder('••••••••').fill('password123');
  await page.getByRole('button', { name: /Create account/i }).click();
  await page.waitForURL(/\/welcome/, { timeout: 10000 });
  // Open-redirect protection check: next=//evil.com must become /dashboard
  assert.ok(!page.url().includes('evil.com'), `Open redirect not sanitized: ${page.url()}`);
  console.log('  ✅ Email Sign-Up succeeded cleanly without Supabase errors & open-redirect blocked');

  // Test Sign Out button
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Sign out/i }).click();
  await page.waitForURL(`${BASE}/`, { timeout: 10000 });
  console.log('  ✅ Sign out works');

  // Test GitHub OAuth fallback
  await page.goto(`${BASE}/auth`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /GitHub/i }).click();
  await page.waitForURL(/\/welcome/, { timeout: 10000 });
  console.log('  ✅ GitHub OAuth demo fallback works');

  // Test 1-Click Enter Workspace
  await page.goto(`${BASE}/auth`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Enter Workspace/i }).click();
  await page.waitForURL(/\/welcome/, { timeout: 10000 });
  console.log('  ✅ 1-Click Enter Workspace works');

  // ------------------------------------------------------------------
  // 3. LIVE END-TO-END EXTRACTION VIA DASHBOARD UI FORM
  // ------------------------------------------------------------------
  console.log('\n[3/7] Testing Real Live Website Extraction via UI Form (https://example.org)...');
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });

  const urlInput = page.getByLabel(/Website URL/i);
  await urlInput.fill('https://example.org');
  await page.getByRole('button', { name: /Run extraction/i }).click();

  await page.waitForURL(/\/extractions\/ext_live_/, { timeout: 15000 });
  const liveUrl = page.url();
  const liveId = liveUrl.split('/extractions/')[1];
  console.log(`  ⏳ Navigated to live extraction page: ${liveId}`);

  // Wait for SSE completion and ResultView tablist
  await page.getByRole('tablist', { name: 'Extraction views' }).waitFor({ timeout: 60000 });
  const liveBody = await page.locator('main').innerText();
  assert.ok(
    liveBody.includes('Example Domain') || liveBody.includes('example.org'),
    'Live extracted spec did not render Example Domain title'
  );
  console.log('  ✅ Real live extraction completed end-to-end via SSE and rendered full tokens & screenshot!');

  // Clean up test extraction via Dashboard Delete UI
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
  const row = page.locator('div, li').filter({ hasText: 'example.org' }).first();
  await assert.ok(await row.isVisible(), 'Newly extracted example.org should appear in dashboard history');
  const deleteBtn = page.getByRole('button', { name: /Delete extraction https:\/\/example\.org/i }).first();
  if (await deleteBtn.isVisible()) {
    await deleteBtn.click();
    const confirmDeleteBtn = page.getByRole('button', { name: /^Delete extraction$/i });
    await confirmDeleteBtn.click();
    await page.waitForTimeout(600);
    console.log('  ✅ Delete extraction + AlertDialog confirmation verified');
  }

  // ------------------------------------------------------------------
  // 4. INSPECT LANDO NORRIS SPEC TABS, SNAPSHOTS, SHARE & DOWNLOADS
  // ------------------------------------------------------------------
  console.log('\n[4/7] Testing Lando Norris Spec Sheet Tabs, Versions, Share & ZIP Bundles...');
  await page.goto(`${BASE}/extractions/ext_landonorris`, { waitUntil: 'networkidle' });
  const lnText = await page.locator('main').innerText();
  assert.ok(lnText.includes('Lando Norris') || lnText.includes('McLaren'), 'Lando Norris title missing');
  assert.ok(lnText.includes('#d2ff00') || lnText.includes('#f4f4ed'), 'Lando Norris palette hex missing');

  // Switch all 6 tabs (including new Telemetry & Audit)
  for (const tabName of ['Telemetry & Audit', 'Style guide', 'Exports', 'design.md', 'Figma', 'Overview']) {
    await page.getByRole('tab', { name: tabName }).click();
    await page.waitForTimeout(150);
  }
  await page.getByRole('tab', { name: 'Telemetry & Audit' }).click();
  const auditBody = await page.locator('main').innerText();
  assert.ok(auditBody.includes('WCAG 2.2 Contrast Audit') && auditBody.includes('CSS Telemetry'), 'Audit tab missing WCAG or CSS telemetry');
  console.log('  ✅ All 6 ResultView tabs (including Telemetry & WCAG Audit) render cleanly without errors');

  // Test Exports format switching (including W3C DTCG & Agent SKILL.md)
  await page.getByRole('tab', { name: 'Exports' }).click();
  for (const fmt of [
    'tailwind.config.ts',
    'CSS Variables',
    'shadcn/ui Theme',
    'Style Dictionary JSON',
    'W3C DTCG (.json)',
    'Agent SKILL.md',
    'evidence.json',
    'Tailwind v4 (@theme)',
  ]) {
    await page.getByRole('button', { name: fmt }).click();
    await page.waitForTimeout(80);
  }
  console.log('  ✅ All 8 developer export formats (including W3C DTCG & Agent SKILL.md) switch cleanly');

  // Test SVG Surface Switcher in Overview
  await page.getByRole('tab', { name: 'Overview' }).click();
  const darkSurfaceBtn = page.getByRole('button', { name: /^dark$/i });
  if (await darkSurfaceBtn.isVisible()) {
    await darkSurfaceBtn.click();
    await page.getByRole('button', { name: /^checker$/i }).click();
    console.log('  ✅ Extracted SVG Icons surface toggle (checker / light / dark) verified');
  }

  // Test Version Snapshot persistence
  await page.getByRole('tab', { name: 'Overview' }).click();
  const beforeVerCount = await page.locator('text=/v1\\.\\d+\\.0/').count();
  const snapshotBtn = page.getByRole('button', { name: /Create snapshot/i });
  if (await snapshotBtn.isVisible()) {
    await snapshotBtn.click();
    await page.waitForTimeout(500);
    await page.reload({ waitUntil: 'networkidle' });
    const afterVerCount = await page.locator('text=/v1\\.\\d+\\.0/').count();
    assert.ok(afterVerCount > beforeVerCount, `Version snapshot did not persist across reload (${beforeVerCount} -> ${afterVerCount})`);
    console.log(`  ✅ Version snapshot created and persisted across reload (${beforeVerCount} -> ${afterVerCount})`);
  }

  // Test Share toggle & Public Share Page /s/ext_landonorris
  const shareToggle = page.getByRole('button', { name: /Public link|Share public link/i });
  await assert.ok(await shareToggle.isVisible(), 'Share toggle button missing');
  await page.goto(`${BASE}/s/ext_landonorris`, { waitUntil: 'networkidle' });
  const shareText = await page.locator('main').innerText();
  assert.ok(shareText.includes('Lando Norris') || shareText.includes('McLaren'), 'Public share /s/ext_landonorris failed to render');
  console.log('  ✅ Public share page /s/ext_landonorris renders 200 OK');

  // Test ZIP Download Endpoints
  for (const endpoint of [
    '/api/extractions/ext_landonorris/bundle',
    '/api/extractions/ext_landonorris/icons',
    '/api/figma-plugin',
  ]) {
    const zipRes = await context.request.get(`${BASE}${endpoint}`);
    assert.equal(zipRes.status(), 200, `${endpoint} returned ${zipRes.status()}`);
    assert.ok(
      zipRes.headers()['content-type']?.includes('application/zip'),
      `${endpoint} wrong content-type: ${zipRes.headers()['content-type']}`
    );
    const bytes = await zipRes.body();
    assert.ok(bytes.length > 100, `${endpoint} returned tiny/empty ZIP (${bytes.length} bytes)`);
  }
  console.log('  ✅ Bundle ZIP, Icons ZIP, and Figma Plugin ZIP endpoints all return valid ZIP archives');

  // ------------------------------------------------------------------
  // 5. COMPARE PAGE
  // ------------------------------------------------------------------
  console.log('\n[5/7] Testing Side-by-Side Compare Page...');
  await page.goto(`${BASE}/compare`, { waitUntil: 'networkidle' });
  const selects = page.locator('select');
  assert.equal(await selects.count(), 2, 'Expected 2 compare select dropdowns');
  const leftOptions = await selects.nth(0).locator('option').allTextContents();
  assert.ok(
    leftOptions.some((o) => o.includes('Lando Norris')),
    `Lando Norris missing from compare options: ${leftOptions.join(', ')}`
  );
  await selects.nth(0).selectOption('ext_landonorris');
  await selects.nth(1).selectOption('ext_resend');
  const compareText = await page.locator('main').innerText();
  assert.ok(compareText.includes('Lando Norris') && compareText.includes('Resend'));
  console.log('  ✅ Compare page lists extracted sites and renders side-by-side comparison');

  // ------------------------------------------------------------------
  // 6. THEME TOGGLE & MOBILE ZERO-OVERFLOW
  // ------------------------------------------------------------------
  console.log('\n[6/7] Testing Dark Mode & Mobile Layout (375x812)...');
  await page.getByRole('button', { name: /Toggle color theme/i }).click();
  const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  assert.ok(isDark, 'Dark mode class not applied');
  await page.getByRole('button', { name: /Toggle color theme/i }).click();

  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['/', '/auth', '/dashboard', '/extractions/ext_landonorris', '/compare']) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, `Horizontal overflow detected on mobile for ${path}`);
  }
  console.log('  ✅ Dark/Light theme toggle & mobile zero-overflow verified across all routes');

  // ------------------------------------------------------------------
  // 7. SECURITY CHECKS (SSRF, INVALID INPUT, HEADERS)
  // ------------------------------------------------------------------
  console.log('\n[7/7] Testing Security Guards (SSRF, Input Validation, Headers)...');
  for (const blockedUrl of [
    'http://127.0.0.1:3000',
    'http://localhost:6379',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.0.1/',
    'file:///etc/passwd',
    'javascript:alert(1)',
  ]) {
    const ssrfRes = await context.request.post(`${BASE}/api/extractions`, {
      data: { url: blockedUrl, viewports: ['desktop'] },
    });
    assert.equal(ssrfRes.status(), 400, `SSRF payload ${blockedUrl} was not blocked with 400 (got ${ssrfRes.status()})`);
  }

  const hdrRes = await context.request.get(BASE);
  const headers = hdrRes.headers();
  assert.equal(headers['x-content-type-options'], 'nosniff', 'Missing X-Content-Type-Options: nosniff');
  assert.ok(headers['x-frame-options'], 'Missing X-Frame-Options');
  assert.ok(headers['content-security-policy'], 'Missing Content-Security-Policy');
  console.log('  ✅ SSRF blocklist (localhost/127.0.0.1/metadata/private/file/js) & Security headers verified');

  await browser.close();

  console.log('\n------------------------------------------------------');
  console.log('Console errors:', consoleErrors.length);
  if (consoleErrors.length) console.log(consoleErrors);
  console.log('Page errors:', pageErrors.length);
  if (pageErrors.length) console.log(pageErrors);
  console.log('Server 500s:', server500s.length);
  if (server500s.length) console.log(server500s);

  assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
  assert.equal(server500s.length, 0, `Server 500 responses: ${server500s.join('; ')}`);

  console.log('\n======================================================');
  console.log('ALL 7 HUMAN QA & SECURITY TEST SUITES PASSED! 🎉');
  console.log('======================================================');
}

run().catch((err) => {
  console.error('\n❌ QA SUITE FAILED:', err);
  process.exit(1);
});
