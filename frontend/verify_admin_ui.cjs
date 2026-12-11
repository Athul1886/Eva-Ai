const puppeteer = require('puppeteer-core');
const assert = require('assert');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const FRONTEND_URL = 'http://localhost:5173';
const BACKEND_URL = 'http://127.0.0.1:5000/api';

async function runVerification() {
  console.log('================================================================');
  console.log('    Admin Pending Requests Frontend End-to-End UI Test Suite     ');
  console.log('================================================================\n');

  const timestamp = Date.now();
  const testProviderEmail = `e2e.prov.${timestamp}@eva.ai`;
  const testProviderBusiness = `E2E Atelier ${timestamp}`;
  const testProviderName = `E2E Test Lead ${timestamp}`;
  const testProviderPhone = '9847099999';
  const testProviderLocation = 'Kochi, Kerala';

  // 1. Register a Real Brand-New Provider via Backend API
  console.log('--- Step 1: Registering Real New Provider via Backend API ---');
  const regRes = await fetch(`${BACKEND_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: testProviderName,
      email: testProviderEmail,
      phone: testProviderPhone,
      password: 'ProvPassword123!',
      businessName: testProviderBusiness,
      category: 'photographer',
      location: testProviderLocation,
      experienceYears: 5,
      startingPrice: 50000,
    }),
  });

  const regData = await regRes.json();
  assert.strictEqual(regRes.status, 201, `Provider registration status should be 201. Got ${regRes.status}: ${JSON.stringify(regData)}`);
  const newProviderId = regData.user?.providerProfile?.id;
  console.log(`[PASS] Real Provider registered:`);
  console.log(`       ID: ${newProviderId}`);
  console.log(`       Business: ${testProviderBusiness}`);
  console.log(`       Email: ${testProviderEmail}\n`);

  // 2. Launch Puppeteer Browser
  console.log('--- Step 2: Launching Chrome Browser for UI Testing ---');
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,900'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  // Track network requests
  const interceptedRequests = [];
  const interceptedResponses = [];

  page.on('request', (req) => {
    const url = req.url();
    if (url.includes('/admin/providers/pending') || url.includes('/status')) {
      interceptedRequests.push({
        url,
        method: req.method(),
        headers: req.headers(),
        postData: req.postData(),
      });
    }
  });

  page.on('response', async (res) => {
    const url = res.url();
    if (url.includes('/admin/providers/pending') || url.includes('/status')) {
      try {
        const body = await res.json();
        interceptedResponses.push({
          url,
          status: res.status(),
          body,
        });
      } catch (e) {
        // Not JSON
      }
    }
  });

  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('[Admin Pending]')) {
      console.log(`  [Browser Console] ${text}`);
    }
  });

  try {
    // 3. Navigate to Admin Login
    console.log('--- Step 3: Navigating to /admin/login ---');
    await page.goto(`${FRONTEND_URL}/admin/login`, { waitUntil: 'networkidle0' });
    console.log('[PASS] Reached Admin Login page');

    // Fill credentials
    await page.type('input[type="email"]', 'admin@eva.ai');
    await page.type('input[type="password"]', 'AdminEva2026!');
    await page.click('button[type="submit"]');

    // Wait for client-side navigation to /admin/pending
    await page.waitForFunction(() => window.location.pathname.includes('/admin/pending'), { timeout: 10000 });
    console.log(`[PASS] Admin authenticated. Current URL: ${page.url()}`);
    assert(page.url().includes('/admin/pending'), 'Should navigate to /admin/pending');

    // Wait for the pending list to load
    await new Promise((r) => setTimeout(r, 1500));

    // 4. Verify Network Request made by the Pending Requests Page
    console.log('\n--- Step 4: Verifying Network Request for Pending Providers ---');
    const pendingReq = interceptedRequests.find((r) => r.url.includes('/admin/providers/pending') && r.method === 'GET');
    assert(pendingReq, 'Pending Requests page must make GET request to /admin/providers/pending');
    console.log(`[PASS] Actual URL requested: ${pendingReq.url}`);
    
    assert(pendingReq.headers.authorization, 'Request must contain Authorization header');
    assert(pendingReq.headers.authorization.startsWith('Bearer '), 'Authorization header must start with Bearer ');
    console.log(`[PASS] Authorization header sent: Bearer ${pendingReq.headers.authorization.slice(7, 20)}...`);

    const pendingRes = interceptedResponses.find((r) => r.url.includes('/admin/providers/pending'));
    assert(pendingRes, 'Should receive response from /admin/providers/pending');
    assert.strictEqual(pendingRes.status, 200, 'Response status must be 200');
    console.log(`[PASS] Response status: ${pendingRes.status}`);

    const responseBody = pendingRes.body;
    assert(Array.isArray(responseBody.providers), 'Response body must contain providers array');
    console.log(`[PASS] Response contains providers array. Total items: ${responseBody.providers.length}`);
    
    // Check our newly registered provider in response
    const providerInApi = responseBody.providers.find((p) => p.id === newProviderId);
    assert(providerInApi, `Newly registered provider ID ${newProviderId} must be present in API response`);
    console.log(`[PASS] Verified provider in API response:`);
    console.log(`       id: ${providerInApi.id}`);
    console.log(`       businessName: ${providerInApi.businessName}`);
    console.log(`       fullName: ${providerInApi.fullName}`);
    console.log(`       email: ${providerInApi.email}`);
    console.log(`       phone: ${providerInApi.phone}`);
    console.log(`       location: ${providerInApi.location}`);
    console.log(`       approvalStatus: ${providerInApi.approvalStatus}`);

    // 5. Verify the Pending Requests UI Renders the Provider
    console.log('\n--- Step 5: Verifying UI DOM Renders the New Provider ---');
    const pageText = await page.evaluate(() => document.body.innerText);

    assert(pageText.includes(testProviderBusiness), `UI must display businessName: "${testProviderBusiness}"`);
    console.log(`[PASS] UI displays businessName: "${testProviderBusiness}"`);

    assert(pageText.includes(testProviderName), `UI must display fullName: "${testProviderName}"`);
    console.log(`[PASS] UI displays fullName: "${testProviderName}"`);

    assert(pageText.includes(testProviderEmail), `UI must display email: "${testProviderEmail}"`);
    console.log(`[PASS] UI displays email: "${testProviderEmail}"`);

    assert(pageText.includes(testProviderLocation), `UI must display location: "${testProviderLocation}"`);
    console.log(`[PASS] UI displays location: "${testProviderLocation}"`);

    assert(pageText.includes('PENDING'), 'UI must display PENDING status badge');
    console.log('[PASS] UI displays PENDING status badge');

    // 6. Test Approve Workflow in UI
    console.log('\n--- Step 6: Testing "Approve" Action in the UI ---');
    
    // Find card with testProviderBusiness and click its "Approve" button
    const approvedClicked = await page.evaluate((bName) => {
      const cards = Array.from(document.querySelectorAll('div.rounded-3xl'));
      const targetCard = cards.find((c) => c.innerText.includes(bName));
      if (!targetCard) return false;
      const btns = Array.from(targetCard.querySelectorAll('button'));
      const approveBtn = btns.find((b) => b.innerText.includes('Approve'));
      if (approveBtn) {
        approveBtn.click();
        return true;
      }
      return false;
    }, testProviderBusiness);

    assert(approvedClicked, 'Successfully found and clicked Approve button on provider card');
    console.log('[PASS] Clicked "Approve" button on provider card');

    // Wait for PATCH request to complete
    await new Promise((r) => setTimeout(r, 2000));

    // Verify PATCH request
    const patchReq = interceptedRequests.find((r) => r.url.includes(`/admin/providers/${newProviderId}/status`) && r.method === 'PATCH');
    assert(patchReq, `UI must dispatch PATCH /api/admin/providers/${newProviderId}/status`);
    console.log(`[PASS] Actual PATCH URL: ${patchReq.url}`);
    
    const patchBody = JSON.parse(patchReq.postData);
    assert.strictEqual(patchBody.status, 'APPROVED', 'PATCH body must contain { status: "APPROVED" }');
    console.log(`[PASS] PATCH payload sent: ${JSON.stringify(patchBody)}`);

    const patchRes = interceptedResponses.find((r) => r.url.includes(`/admin/providers/${newProviderId}/status`));
    assert(patchRes && patchRes.status === 200, 'PATCH response status must be 200');
    console.log(`[PASS] PATCH response status: ${patchRes.status}`);

    // Verify provider disappeared from the UI list
    const updatedPageText = await page.evaluate(() => document.body.innerText);
    assert(!updatedPageText.includes(testProviderBusiness), `Approved provider "${testProviderBusiness}" must disappear from UI pending list`);
    console.log(`[PASS] Approved provider "${testProviderBusiness}" immediately disappeared from the UI pending requests list!`);

    console.log('\n================================================================');
    console.log('      ALL END-TO-END UI & INTEGRATION CHECKS PASSED 100%!       ');
    console.log('================================================================\n');
  } finally {
    await browser.close();
  }
}

runVerification().catch((err) => {
  console.error('\n[FATAL ERROR]', err.message);
  process.exit(1);
});
