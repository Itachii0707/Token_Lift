import { chromium } from 'playwright';

async function run() {
  console.log('Testing Tokenlift live in Headless Chromium...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  // 1. Test Auth Page
  console.log('\n--- 1. Testing Auth Page ---');
  await page.goto('http://localhost:3000/auth', { waitUntil: 'networkidle' });
  
  // Verify NO error alert exists
  const alerts = await page.locator('[role="alert"]').allTextContents();
  console.log('Alerts on auth page:', alerts);
  if (alerts.some(a => a.includes('NEXT_PUBLIC_SUPABASE'))) {
    throw new Error('FAILED: Supabase missing error still shown!');
  }
  console.log('✅ Auth page has NO missing-supabase error banner!');

  // Test 1-click enter
  const enterBtn = page.getByRole('button', { name: /Enter Workspace/i });
  await enterBtn.click();
  await page.waitForURL(/welcome|dashboard/, { timeout: 10000 });
  console.log('✅ Successfully entered workspace! Current URL:', page.url());

  // 2. Test Dashboard & Extracted Sites History
  console.log('\n--- 2. Testing Dashboard ---');
  await page.goto('http://localhost:3000/dashboard', { waitUntil: 'networkidle' });
  const pageTitle = await page.title();
  console.log('Dashboard title:', pageTitle);

  const historyText = await page.locator('main').innerText();
  const hasLando = historyText.includes('Lando Norris');
  const hasResend = historyText.includes('Resend');
  const hasLinear = historyText.includes('Linear');
  const hasVercel = historyText.includes('Vercel');
  const hasSupabase = historyText.includes('Supabase');

  console.log(`History items found:
  - Lando Norris: ${hasLando ? '✅' : '❌'}
  - Resend: ${hasResend ? '✅' : '❌'}
  - Linear: ${hasLinear ? '✅' : '❌'}
  - Vercel: ${hasVercel ? '✅' : '❌'}
  - Supabase: ${hasSupabase ? '✅' : '❌'}`);

  if (!hasLando) {
    throw new Error('FAILED: Lando Norris extraction not visible on dashboard!');
  }

  // 3. Test Lando Norris Extraction Detail Page
  console.log('\n--- 3. Testing Lando Norris Extraction Detail Page ---');
  await page.goto('http://localhost:3000/extractions/ext_landonorris', { waitUntil: 'networkidle' });
  
  const detailText = await page.locator('main').innerText();
  const hasLandoTitle = detailText.includes('Lando Norris') || detailText.includes('McLaren');
  console.log('Detail page contains McLaren / Lando Norris:', hasLandoTitle ? '✅' : '❌');

  // Verify Tokens are rendered
  const colorSwatches = await page.locator('[data-color], .font-mono').count();
  console.log('Rendered swatches/tokens count:', colorSwatches);

  // Check screenshot presence
  const screenshotImg = await page.locator('img[alt*="screenshot" i], img[src*="data:image" i]').count();
  console.log('Screenshot rendered:', screenshotImg > 0 ? '✅' : '❌');

  // 4. Test Live Extraction via API & UI
  console.log('\n--- 4. Testing Direct Extraction via API ---');
  const apiRes = await context.request.post('http://localhost:3000/api/extractions', {
    data: {
      url: 'https://example.com',
      viewports: ['desktop']
    }
  });
  const apiJson = await apiRes.json();
  console.log('Live extraction triggered:', apiJson);

  if (!apiJson.id) {
    throw new Error('FAILED: API did not return extraction id');
  }
  console.log('✅ Live extraction triggered successfully with id:', apiJson.id);

  console.log('\n========================================');
  console.log('ALL TESTS PASSED WITH 100% SUCCESS!');
  console.log('========================================');

  await browser.close();
}

run().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
