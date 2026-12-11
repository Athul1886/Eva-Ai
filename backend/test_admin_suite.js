import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: 'd:/eva.ai/Eva-Ai/backend/.env' });

const API_BASE = 'http://localhost:5000/api';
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
  console.log('       Eva-Ai Admin Backend Comprehensive Test Suite            ');
  console.log('================================================================\n');

  const suffix = Date.now().toString().slice(-6);
  const password = 'TestPassword123!';

  const adminEmail = `admin_test_${suffix}@eva.ai`;
  const customerEmail = `customer_test_${suffix}@eva.ai`;
  const providerEmail = `provider_test_${suffix}@eva.ai`;

  let adminAuth = null;
  let customerAuth = null;
  let providerAuth = null;
  let testProviderProfile = null;

  let adminToken = null;
  let customerToken = null;
  let providerToken = null;

  try {
    console.log('--- 1. Setting up temporary test accounts ---');
    
    // 1A. Create Admin User
    const { data: aUser, error: aErr } = await adminClient.auth.admin.createUser({
      email: adminEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: `Admin Test ${suffix}`, role: 'admin' },
    });
    if (aErr) throw aErr;
    adminAuth = aUser.user;

    await adminClient.from('users').upsert({
      id: adminAuth.id,
      email: adminEmail,
      full_name: `Admin Test ${suffix}`,
      role: 'admin',
      is_active: true,
    }, { onConflict: 'id' });

    const { data: aLogin } = await anonClient.auth.signInWithPassword({ email: adminEmail, password });
    adminToken = aLogin?.session?.access_token;
    assert(adminToken, 'Admin signed in and received JWT token');

    // 1B. Create Customer User
    const { data: cUser, error: cErr } = await adminClient.auth.admin.createUser({
      email: customerEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: `Customer Test ${suffix}`, role: 'customer', phone: '9847000001', location: 'Kochi' },
    });
    if (cErr) throw cErr;
    customerAuth = cUser.user;

    await adminClient.from('users').upsert({
      id: customerAuth.id,
      email: customerEmail,
      full_name: `Customer Test ${suffix}`,
      phone: '9847000001',
      role: 'customer',
      is_active: true,
    }, { onConflict: 'id' });

    const { data: cLogin } = await anonClient.auth.signInWithPassword({ email: customerEmail, password });
    customerToken = cLogin?.session?.access_token;
    assert(customerToken, 'Customer signed in and received JWT token');

    // 1C. Create Provider User & Provider Profile
    const { data: pUser, error: pErr } = await adminClient.auth.admin.createUser({
      email: providerEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: `Provider Test ${suffix}`, role: 'provider', phone: '9847000002', location: 'Ernakulam' },
    });
    if (pErr) throw pErr;
    providerAuth = pUser.user;

    await adminClient.from('users').upsert({
      id: providerAuth.id,
      email: providerEmail,
      full_name: `Provider Test ${suffix}`,
      phone: '9847000002',
      role: 'provider',
      is_active: true,
    }, { onConflict: 'id' });

    const { data: cat } = await adminClient.from('categories').select('id').limit(1).single();
    const catId = cat.id;

    const { data: pProfile, error: profErr } = await adminClient.from('provider_profiles').insert({
      user_id: providerAuth.id,
      primary_category_id: catId,
      business_name: `Test Business ${suffix}`,
      city: 'Ernakulam',
      address: 'Test Address 123',
      experience_years: 5,
      starting_price: 25000,
      approval_status: 'pending',
    }).select().single();
    if (profErr) throw profErr;
    testProviderProfile = pProfile;

    const { data: pLogin } = await anonClient.auth.signInWithPassword({ email: providerEmail, password });
    providerToken = pLogin?.session?.access_token;
    assert(providerToken, 'Provider signed in and received JWT token');

    console.log('\n--- 2. Testing Authorization (401, 403, 200) ---');

    // 2A. No Token -> 401
    const resNoTokenUsers = await fetch(`${API_BASE}/admin/users`);
    assert(resNoTokenUsers.status === 401, 'GET /api/admin/users without token returns 401');

    const resNoTokenStats = await fetch(`${API_BASE}/admin/dashboard/stats`);
    assert(resNoTokenStats.status === 401, 'GET /api/admin/dashboard/stats without token returns 401');

    const resNoTokenStatus = await fetch(`${API_BASE}/admin/providers/${testProviderProfile.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert(resNoTokenStatus.status === 401, 'PATCH /api/admin/providers/:id/status without token returns 401');

    // 2B. Customer Token -> 403
    const resCustUsers = await fetch(`${API_BASE}/admin/users`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert(resCustUsers.status === 403, 'GET /api/admin/users with customer token returns 403');

    const resCustStats = await fetch(`${API_BASE}/admin/dashboard/stats`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert(resCustStats.status === 403, 'GET /api/admin/dashboard/stats with customer token returns 403');

    const resCustStatus = await fetch(`${API_BASE}/admin/providers/${testProviderProfile.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${customerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert(resCustStatus.status === 403, 'PATCH /api/admin/providers/:id/status with customer token returns 403');

    // 2C. Provider Token -> 403
    const resProvUsers = await fetch(`${API_BASE}/admin/users`, {
      headers: { Authorization: `Bearer ${providerToken}` },
    });
    assert(resProvUsers.status === 403, 'GET /api/admin/users with provider token returns 403');

    const resProvStats = await fetch(`${API_BASE}/admin/dashboard/stats`, {
      headers: { Authorization: `Bearer ${providerToken}` },
    });
    assert(resProvStats.status === 403, 'GET /api/admin/dashboard/stats with provider token returns 403');

    const resProvStatus = await fetch(`${API_BASE}/admin/providers/${testProviderProfile.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${providerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert(resProvStatus.status === 403, 'PATCH /api/admin/providers/:id/status with provider token returns 403');

    // 2D. Admin Token -> 200
    const resAdminUsers = await fetch(`${API_BASE}/admin/users`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(resAdminUsers.status === 200, 'GET /api/admin/users with admin token returns 200');

    const resAdminStats = await fetch(`${API_BASE}/admin/dashboard/stats`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(resAdminStats.status === 200, 'GET /api/admin/dashboard/stats with admin token returns 200');

    console.log('\n--- 3. Testing Feature 1: Customer List (GET /api/admin/users) ---');
    const usersBody = await resAdminUsers.json();
    assert(Array.isArray(usersBody.customers), 'Response contains customers array');
    assert(usersBody.customers.length > 0, `Customers array is non-empty (count: ${usersBody.customers.length})`);

    const targetCustomer = usersBody.customers.find((c) => c.id === customerAuth.id);
    assert(targetCustomer !== undefined, 'Target test customer is present in customer list');
    assert(targetCustomer.fullName === `Customer Test ${suffix}`, 'Customer fullName is properly mapped');
    assert(targetCustomer.email === customerEmail, 'Customer email is correct');
    assert(targetCustomer.phone === '9847000001', 'Customer phone is correct');
    assert(targetCustomer.location === 'Kochi', 'Customer location is properly mapped from user_metadata');
    assert(targetCustomer.isActive === true, 'Customer isActive is true');
    assert(typeof targetCustomer.createdAt === 'string', 'Customer createdAt is present');

    // Ensure NO provider or admin is in customers list
    const foundAdmin = usersBody.customers.find((c) => c.id === adminAuth.id);
    assert(!foundAdmin, 'Admin user is NOT included in customers list');
    const foundProvider = usersBody.customers.find((c) => c.id === providerAuth.id);
    assert(!foundProvider, 'Provider user is NOT included in customers list');

    // Ensure NO sensitive data leaked
    const hasPassword = usersBody.customers.some((c) => c.password || c.password_hash || c.encrypted_password || c.token);
    assert(!hasPassword, 'No passwords, hashes, or tokens exposed in response');

    console.log('\n--- 4. Testing Feature 3: Admin Dashboard Stats (GET /api/admin/dashboard/stats) ---');
    const statsBody = await resAdminStats.json();
    console.log('Dashboard Stats Body:', statsBody);
    assert(typeof statsBody.totalCustomers === 'number', 'totalCustomers is a number');
    assert(typeof statsBody.totalProviders === 'number', 'totalProviders is a number');
    assert(typeof statsBody.pendingProviders === 'number', 'pendingProviders is a number');
    assert(typeof statsBody.approvedProviders === 'number', 'approvedProviders is a number');
    assert(typeof statsBody.rejectedProviders === 'number', 'rejectedProviders is a number');
    assert(statsBody.totalCustomers >= 1, `totalCustomers >= 1 (actual: ${statsBody.totalCustomers})`);
    assert(statsBody.totalProviders >= 1, `totalProviders >= 1 (actual: ${statsBody.totalProviders})`);

    console.log('\n--- 5. Testing Feature 2: Provider Status Update (PATCH /api/admin/providers/:id/status) ---');
    
    // 5A. Update to APPROVED
    const patchApproved = await fetch(`${API_BASE}/admin/providers/${testProviderProfile.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    const approvedJson = await patchApproved.json();
    assert(patchApproved.status === 200, 'Update status to APPROVED returns 200');
    assert(approvedJson.provider?.approvalStatus === 'APPROVED' || approvedJson.provider?.status === 'APPROVED', 'Provider status is APPROVED');

    // Verify DB directly
    const { data: dbAfterApproved } = await adminClient
      .from('provider_profiles')
      .select('*')
      .eq('id', testProviderProfile.id)
      .single();
    assert(dbAfterApproved.approval_status === 'approved', 'DB approval_status is approved');
    assert(dbAfterApproved.business_name === `Test Business ${suffix}`, 'Business name was NOT modified');
    assert(dbAfterApproved.city === 'Ernakulam', 'City was NOT modified');
    assert(Number(dbAfterApproved.starting_price) === 25000, 'Starting price was NOT modified');
    assert(dbAfterApproved.experience_years === 5, 'Experience years was NOT modified');

    // Regression check: Customer Discovery includes APPROVED provider
    const discoveryApproved = await fetch(`${API_BASE}/providers?limit=100`);
    const discAppJson = await discoveryApproved.json();
    const foundInDiscovery = (discAppJson.providers || []).some((p) => p.id === testProviderProfile.id);
    assert(foundInDiscovery, 'Approved provider is VISIBLE in public provider discovery');

    // 5B. Update to REJECTED
    const patchRejected = await fetch(`${API_BASE}/admin/providers/${testProviderProfile.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'REJECTED' }),
    });
    const rejectedJson = await patchRejected.json();
    assert(patchRejected.status === 200, 'Update status to REJECTED returns 200');
    assert(rejectedJson.provider?.status === 'REJECTED' || rejectedJson.provider?.approvalStatus === 'REJECTED', 'Provider status is REJECTED');

    // Regression check: Customer Discovery EXCLUDES REJECTED provider
    const discoveryRejected = await fetch(`${API_BASE}/providers?limit=100`);
    const discRejJson = await discoveryRejected.json();
    const foundInDiscoveryRej = (discRejJson.providers || []).some((p) => p.id === testProviderProfile.id);
    assert(!foundInDiscoveryRej, 'Rejected provider is HIDDEN from public provider discovery');

    // 5C. Update to SUSPENDED
    const patchSuspended = await fetch(`${API_BASE}/admin/providers/${testProviderProfile.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'SUSPENDED' }),
    });
    const suspendedJson = await patchSuspended.json();
    assert(patchSuspended.status === 200, 'Update status to SUSPENDED returns 200');
    assert(suspendedJson.provider?.status === 'SUSPENDED' || suspendedJson.provider?.approvalStatus === 'SUSPENDED', 'Provider status is SUSPENDED');

    // 5D. Update to PENDING
    const patchPending = await fetch(`${API_BASE}/admin/providers/${testProviderProfile.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'PENDING' }),
    });
    const pendingJson = await patchPending.json();
    assert(patchPending.status === 200, 'Update status to PENDING returns 200');
    assert(pendingJson.provider?.status === 'PENDING' || pendingJson.provider?.approvalStatus === 'PENDING', 'Provider status is PENDING');

    // 5E. Validation: Invalid status -> 400
    const patchInvalid = await fetch(`${API_BASE}/admin/providers/${testProviderProfile.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'BOGUS_STATUS' }),
    });
    assert(patchInvalid.status === 400, 'Invalid status returns 400 Bad Request');

    // 5F. Validation: Missing status -> 400
    const patchMissing = await fetch(`${API_BASE}/admin/providers/${testProviderProfile.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert(patchMissing.status === 400, 'Missing status returns 400 Bad Request');

    // 5G. Validation: Provider not found -> 404
    const fakeId = '00000000-0000-4000-8000-000000000000';
    const patchNotFound = await fetch(`${API_BASE}/admin/providers/${fakeId}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert(patchNotFound.status === 404, 'Non-existent provider returns 404 Not Found');

    // 5H. Validation: Invalid UUID -> 404
    const patchInvalidId = await fetch(`${API_BASE}/admin/providers/not-a-valid-uuid/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert(patchInvalidId.status === 404, 'Invalid UUID provider id returns 404 Not Found');

    console.log('\n--- 6. Testing Existing Auth APIs Regression ---');
    // GET /api/auth/me with admin token
    const meRes = await fetch(`${API_BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(meRes.status === 200, 'GET /api/auth/me returns 200 for admin user');
    const meBody = await meRes.json();
    assert(meBody.user?.role === 'admin', 'GET /api/auth/me correctly reflects admin role');

    // POST /api/auth/login for admin user
    const loginRes = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password }),
    });
    assert(loginRes.status === 200, 'POST /api/auth/login works for admin user');

    // POST /api/auth/logout
    const logoutRes = await fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert(logoutRes.status === 200, 'POST /api/auth/logout works');

    console.log('\n================================================================');
    console.log('       ALL ADMIN BACKEND TESTS COMPLETED SUCCESSFULLY!          ');
    console.log('================================================================\n');
  } finally {
    console.log('--- Cleaning up temporary test accounts ---');
    if (testProviderProfile?.id) {
      await adminClient.from('provider_profiles').delete().eq('id', testProviderProfile.id);
    }
    if (providerAuth?.id) {
      await adminClient.from('users').delete().eq('id', providerAuth.id);
      await adminClient.auth.admin.deleteUser(providerAuth.id);
    }
    if (customerAuth?.id) {
      await adminClient.from('users').delete().eq('id', customerAuth.id);
      await adminClient.auth.admin.deleteUser(customerAuth.id);
    }
    if (adminAuth?.id) {
      await adminClient.from('users').delete().eq('id', adminAuth.id);
      await adminClient.auth.admin.deleteUser(adminAuth.id);
    }
    console.log('[Cleanup Complete] All temporary test records removed.');
  }
}

run().catch((err) => {
  console.error('[TEST SUITE ERROR]', err);
  process.exit(1);
});
