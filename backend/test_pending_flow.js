import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config({ path: 'd:/eva.ai/Eva-Ai/backend/.env' });

const API_BASE = 'http://127.0.0.1:5000/api';
const adminClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const anonClient = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);

const assert = (condition, title, details = '') => {
  if (condition) {
    console.log(`[PASS] ${title}`);
    if (details) console.log(`       Details: ${details}`);
    return true;
  } else {
    console.error(`[FAIL] ${title}`);
    if (details) console.error(`       Failure Details: ${details}`);
    throw new Error(`Assertion failed: ${title}`);
  }
};

async function run() {
  console.log('================================================================');
  console.log('     Admin Pending Provider Requests End-to-End Test Suite      ');
  console.log('================================================================\n');

  const suffix = Date.now().toString().slice(-6);
  const adminEmail = 'admin@eva.ai';
  const adminPassword = 'AdminEva2026!';
  
  const customerEmail = `flow.cust.${suffix}@test.com`;
  const customerPassword = 'CustPassword123!';

  const newProviderEmail = `flow.prov.${suffix}@test.com`;
  const newProviderPassword = 'ProvPassword123!';
  const newProviderBusiness = `Flow Studio ${suffix}`;
  const newProviderName = `Flow Provider ${suffix}`;
  const newProviderPhone = '9847055555';
  const newProviderCity = 'Kochi';

  let adminToken = null;
  let customerToken = null;
  let providerToken = null;
  let newProviderId = null;
  let newProviderUserId = null;
  let customerUserId = null;

  try {
    // -------------------------------------------------------------------------
    // 1. Authenticate Admin and Customer
    // -------------------------------------------------------------------------
    console.log('--- 1. Authenticating Admin and Setting up Test Customer ---');
    
    // Login Admin
    const adminLoginRes = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    });
    const adminLoginData = await adminLoginRes.json();
    adminToken = adminLoginData.token;
    assert(adminLoginRes.status === 200 && adminToken, 'Admin logged in and received JWT');

    // Register Customer
    const custRegRes = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: `Flow Customer ${suffix}`,
        email: customerEmail,
        phone: '9847011111',
        password: customerPassword,
        location: 'Kochi',
      }),
    });
    const custRegData = await custRegRes.json();
    customerToken = custRegData.token;
    customerUserId = custRegData.user?.id;
    assert(custRegRes.status === 201 && customerToken, 'Customer registered and received JWT');

    // -------------------------------------------------------------------------
    // 2. Authorization Tests on Pending Endpoints
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Testing Authorization on Pending Endpoints (401, 403, 200) ---');

    // 2A. No Token -> 401
    const resNoToken1 = await fetch(`${API_BASE}/admin/providers?status=PENDING`);
    assert(resNoToken1.status === 401, 'GET /api/admin/providers?status=PENDING without token returns 401');

    const resNoToken2 = await fetch(`${API_BASE}/admin/providers/pending`);
    assert(resNoToken2.status === 401, 'GET /api/admin/providers/pending without token returns 401');

    // 2B. Customer Token -> 403
    const resCust1 = await fetch(`${API_BASE}/admin/providers?status=PENDING`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert(resCust1.status === 403, 'GET /api/admin/providers?status=PENDING with customer token returns 403');

    const resCust2 = await fetch(`${API_BASE}/admin/providers/pending`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert(resCust2.status === 403, 'GET /api/admin/providers/pending with customer token returns 403');

    // 2C. Admin Token -> 200
    const resAdminPending = await fetch(`${API_BASE}/admin/providers?status=PENDING`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(resAdminPending.status === 200, 'GET /api/admin/providers?status=PENDING with admin token returns 200');

    const resAdminPendingDedicated = await fetch(`${API_BASE}/admin/providers/pending`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(resAdminPendingDedicated.status === 200, 'GET /api/admin/providers/pending with admin token returns 200');

    // -------------------------------------------------------------------------
    // 3. Baseline Dashboard Stats
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Capturing Baseline Dashboard Stats ---');
    const baseStatsRes = await fetch(`${API_BASE}/admin/dashboard/stats`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const baseStats = await baseStatsRes.json();
    console.log('Initial stats:', baseStats);
    const initialPending = baseStats.pendingProviders;
    const initialApproved = baseStats.approvedProviders;
    const initialRejected = baseStats.rejectedProviders;

    // -------------------------------------------------------------------------
    // 4. Real New Provider Registration Flow
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Registering a Real New Provider ---');
    const { data: cat } = await adminClient.from('categories').select('id, name, slug').limit(1).single();

    const provRegRes = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: newProviderName,
        email: newProviderEmail,
        phone: newProviderPhone,
        password: newProviderPassword,
        businessName: newProviderBusiness,
        category: cat.slug,
        location: newProviderCity,
        experienceYears: 4,
        startingPrice: 30000,
      }),
    });
    const provRegData = await provRegRes.json();
    assert(provRegRes.status === 201, 'New provider registered successfully via POST /api/auth/register');
    newProviderUserId = provRegData.user?.id;
    newProviderId = provRegData.user?.providerProfile?.id;
    providerToken = provRegData.token;

    // -------------------------------------------------------------------------
    // 5. Query Database Directly to Verify Schema State
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Querying Database Directly ---');
    const { data: dbUser } = await adminClient.from('users').select('*').eq('id', newProviderUserId).single();
    assert(dbUser.role === 'provider', 'public.users role is provider', `Role: ${dbUser.role}`);

    const { data: dbProfile } = await adminClient.from('provider_profiles').select('*').eq('id', newProviderId).single();
    assert(dbProfile.approval_status === 'pending', 'provider_profiles approval_status is pending', `Status: ${dbProfile.approval_status}`);
    assert(dbProfile.business_name === newProviderBusiness, 'provider_profiles business_name matches');
    assert(dbProfile.user_id === newProviderUserId, 'provider_profiles user_id matches auth user id');

    // -------------------------------------------------------------------------
    // 6. Verify Dashboard pendingProviders Incremented (+1)
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Verifying Dashboard pendingProviders +1 ---');
    const afterRegStatsRes = await fetch(`${API_BASE}/admin/dashboard/stats`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const afterRegStats = await afterRegStatsRes.json();
    assert(
      afterRegStats.pendingProviders === initialPending + 1,
      'Dashboard pendingProviders incremented by +1',
      `Before: ${initialPending}, After: ${afterRegStats.pendingProviders}`
    );

    // -------------------------------------------------------------------------
    // 7. Verify Admin Pending Requests Returns the Provider
    // -------------------------------------------------------------------------
    console.log('\n--- 7. Verifying Admin Pending Requests API Returns New Provider ---');
    
    // Check both query param and dedicated route
    const pendingListRes = await fetch(`${API_BASE}/admin/providers?status=PENDING`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const pendingListData = await pendingListRes.json();
    assert(Array.isArray(pendingListData.providers), 'Pending requests returns providers array');
    
    const targetProvider = pendingListData.providers.find((p) => p.id === newProviderId);
    assert(targetProvider !== undefined, 'Newly registered provider IS PRESENT in pending requests list');
    assert(targetProvider.id === newProviderId, 'Provider id is provider_profiles.id (required for PATCH /status)');
    assert(targetProvider.userId === newProviderUserId, 'Provider userId is user.id');
    assert(targetProvider.businessName === newProviderBusiness, 'Provider businessName is correct');
    assert(targetProvider.fullName === newProviderName, 'Provider fullName is correct');
    assert(targetProvider.email === newProviderEmail, 'Provider email is correct');
    assert(targetProvider.phone === newProviderPhone, 'Provider phone is correct');
    assert(targetProvider.location === newProviderCity, 'Provider location is correct');
    assert(targetProvider.approvalStatus === 'PENDING', 'Provider approvalStatus is PENDING');
    assert(typeof targetProvider.createdAt === 'string', 'Provider createdAt is present');

    // Also verify dedicated route /providers/pending
    const dedicatedRes = await fetch(`${API_BASE}/admin/providers/pending`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const dedicatedData = await dedicatedRes.json();
    const foundInDedicated = dedicatedData.providers?.some((p) => p.id === newProviderId);
    assert(foundInDedicated, 'Newly registered provider is also found on /api/admin/providers/pending');

    // Also verify Athul is in the pending requests list
    const athulInList = pendingListData.providers.find((p) => p.email === 'athul1886@gmail.com');
    assert(athulInList !== undefined, 'Athul (athul1886@gmail.com) is present in pending requests list', `Athul ID: ${athulInList?.id}`);

    // -------------------------------------------------------------------------
    // 8. Test Provider Token cannot access Admin Pending Requests (403)
    // -------------------------------------------------------------------------
    console.log('\n--- 8. Testing Provider Token Authorization on Pending Endpoints ---');
    const resProvPending = await fetch(`${API_BASE}/admin/providers?status=PENDING`, {
      headers: { Authorization: `Bearer ${providerToken}` },
    });
    assert(resProvPending.status === 403, 'Provider token receives 403 on pending providers endpoint');

    // -------------------------------------------------------------------------
    // 9. Update Status to APPROVED via PATCH /api/admin/providers/:id/status
    // -------------------------------------------------------------------------
    console.log('\n--- 9. Approving Provider via PATCH /api/admin/providers/:id/status ---');
    const patchApprovedRes = await fetch(`${API_BASE}/admin/providers/${newProviderId}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    const patchApprovedData = await patchApprovedRes.json();
    assert(patchApprovedRes.status === 200, 'PATCH status to APPROVED returns 200');
    assert(patchApprovedData.provider?.approvalStatus === 'APPROVED', 'Returned provider has approvalStatus: APPROVED');

    // Verify DB
    const { data: dbAfterApprove } = await adminClient.from('provider_profiles').select('approval_status').eq('id', newProviderId).single();
    assert(dbAfterApprove.approval_status === 'approved', 'Database approval_status is approved');

    // -------------------------------------------------------------------------
    // 10. Verify Provider Disappears from Pending List
    // -------------------------------------------------------------------------
    console.log('\n--- 10. Verifying Provider Disappears from Pending List ---');
    const afterApprovePendingRes = await fetch(`${API_BASE}/admin/providers?status=PENDING`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const afterApprovePendingData = await afterApprovePendingRes.json();
    const stillInPending = afterApprovePendingData.providers?.some((p) => p.id === newProviderId);
    assert(!stillInPending, 'Approved provider DISAPPEARED from pending requests list');

    // -------------------------------------------------------------------------
    // 11. Verify Dashboard Stats: approvedProviders +1
    // -------------------------------------------------------------------------
    console.log('\n--- 11. Verifying Dashboard approvedProviders +1 ---');
    const afterApproveStatsRes = await fetch(`${API_BASE}/admin/dashboard/stats`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const afterApproveStats = await afterApproveStatsRes.json();
    assert(
      afterApproveStats.approvedProviders === initialApproved + 1,
      'approvedProviders incremented by +1',
      `Before: ${initialApproved}, After: ${afterApproveStats.approvedProviders}`
    );

    // -------------------------------------------------------------------------
    // 12. Verify Customer Discovery Can See Approved Provider
    // -------------------------------------------------------------------------
    console.log('\n--- 12. Verifying Customer Provider Discovery Can See Provider ---');
    const discoveryRes = await fetch(`${API_BASE}/providers?limit=100`);
    const discoveryData = await discoveryRes.json();
    const visibleInDiscovery = (discoveryData.providers || []).some((p) => p.id === newProviderId);
    assert(visibleInDiscovery, 'Approved provider is VISIBLE in public customer discovery catalog');

    // -------------------------------------------------------------------------
    // 13. Test Rejection: PENDING/APPROVED -> REJECTED
    // -------------------------------------------------------------------------
    console.log('\n--- 13. Testing Rejection: Status -> REJECTED ---');
    const patchRejectedRes = await fetch(`${API_BASE}/admin/providers/${newProviderId}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'REJECTED' }),
    });
    const patchRejectedData = await patchRejectedRes.json();
    assert(patchRejectedRes.status === 200, 'PATCH status to REJECTED returns 200');
    assert(patchRejectedData.provider?.approvalStatus === 'REJECTED', 'Returned provider has approvalStatus: REJECTED');

    // Verify hidden from customer discovery
    const discoveryRejRes = await fetch(`${API_BASE}/providers?limit=100`);
    const discoveryRejData = await discoveryRejRes.json();
    const visibleWhenRejected = (discoveryRejData.providers || []).some((p) => p.id === newProviderId);
    assert(!visibleWhenRejected, 'Rejected provider is HIDDEN from customer provider discovery');

    // Verify not in pending list
    const rejPendingRes = await fetch(`${API_BASE}/admin/providers?status=PENDING`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const rejPendingData = await rejPendingRes.json();
    const inPendingWhenRejected = rejPendingData.providers?.some((p) => p.id === newProviderId);
    assert(!inPendingWhenRejected, 'Rejected provider is NOT in pending requests list');

    console.log('\n================================================================');
    console.log('   ALL PENDING PROVIDER FLOW & REGRESSION TESTS PASSED!         ');
    console.log('================================================================\n');

  } finally {
    console.log('--- Cleaning up test records ---');
    if (newProviderId) {
      await adminClient.from('provider_profiles').delete().eq('id', newProviderId);
    }
    if (newProviderUserId) {
      await adminClient.from('users').delete().eq('id', newProviderUserId);
      await adminClient.auth.admin.deleteUser(newProviderUserId);
    }
    if (customerUserId) {
      await adminClient.from('users').delete().eq('id', customerUserId);
      await adminClient.auth.admin.deleteUser(customerUserId);
    }
    console.log('[Cleanup Complete] Test provider and customer records purged.');
  }
}

run().catch((err) => {
  console.error('[TEST SUITE ERROR]', err);
  process.exit(1);
});
