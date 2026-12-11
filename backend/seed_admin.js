import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config({ path: 'd:/eva.ai/Eva-Ai/backend/.env' });

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const API_BASE = 'http://localhost:5000/api';

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing Supabase configuration in .env');
  process.exit(1);
}

const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const ADMIN_EMAIL = 'admin@eva.ai';
const ADMIN_PASSWORD = 'AdminEva2026!';
const ADMIN_NAME = 'Eva Admin';

async function main() {
  console.log('================================================================');
  console.log('    Creating Permanent Development Admin Account (Eva-Ai)       ');
  console.log('================================================================\n');

  // 1. Check if auth user already exists
  const { data: { users: existingAuthUsers }, error: listErr } = await adminClient.auth.admin.listUsers();
  if (listErr) {
    console.error('Failed to list auth users:', listErr);
    process.exit(1);
  }

  let authUser = existingAuthUsers.find(u => u.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase());

  if (!authUser) {
    console.log(`Creating auth user: ${ADMIN_EMAIL}...`);
    const { data: newAuth, error: createErr } = await adminClient.auth.admin.createUser({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      email_confirm: true,
      user_metadata: {
        full_name: ADMIN_NAME,
        role: 'admin',
      },
    });

    if (createErr) {
      console.error('Failed to create auth user:', createErr);
      process.exit(1);
    }
    authUser = newAuth.user;
    console.log(`[OK] Created auth.users record: ID=${authUser.id}`);
  } else {
    console.log(`Auth user already exists: ID=${authUser.id}. Updating password & email_confirm...`);
    const { data: updatedAuth, error: updateErr } = await adminClient.auth.admin.updateUserById(authUser.id, {
      password: ADMIN_PASSWORD,
      email_confirm: true,
      user_metadata: {
        full_name: ADMIN_NAME,
        role: 'admin',
      },
    });

    if (updateErr) {
      console.error('Failed to update auth user:', updateErr);
      process.exit(1);
    }
    authUser = updatedAuth.user;
    console.log(`[OK] Updated auth.users record: ID=${authUser.id}`);
  }

  // 2. Upsert into public.users
  console.log('Upserting public.users record with role=admin...');
  const { data: dbUser, error: dbErr } = await adminClient
    .from('users')
    .upsert({
      id: authUser.id,
      email: ADMIN_EMAIL,
      full_name: ADMIN_NAME,
      role: 'admin',
      is_active: true,
    }, { onConflict: 'id' })
    .select('*')
    .single();

  if (dbErr) {
    console.error('Failed to upsert public.users record:', dbErr);
    process.exit(1);
  }
  console.log(`[OK] public.users record confirmed: ID=${dbUser.id}, role=${dbUser.role}, is_active=${dbUser.is_active}\n`);

  // 3. Verification 1: Verify auth.users
  const { data: verifyAuth, error: vAuthErr } = await adminClient.auth.admin.getUserById(authUser.id);
  if (vAuthErr || !verifyAuth.user) {
    console.error('Verification 1 failed: user not found in auth.users');
    process.exit(1);
  }
  console.log('--- Verification 1: auth.users ---');
  console.log(`ID: ${verifyAuth.user.id}`);
  console.log(`Email: ${verifyAuth.user.email}`);
  console.log(`Email Confirmed: ${Boolean(verifyAuth.user.email_confirmed_at)}`);
  console.log(`Metadata Role: ${verifyAuth.user.user_metadata?.role}\n`);

  // 4. Verification 2: Verify public.users
  const { data: verifyDb, error: vDbErr } = await adminClient
    .from('users')
    .select('id, email, full_name, role, is_active, created_at')
    .eq('id', authUser.id)
    .single();
  if (vDbErr || !verifyDb) {
    console.error('Verification 2 failed: user not found in public.users');
    process.exit(1);
  }
  console.log('--- Verification 2: public.users ---');
  console.log(`ID: ${verifyDb.id}`);
  console.log(`Email: ${verifyDb.email}`);
  console.log(`Full Name: ${verifyDb.full_name}`);
  console.log(`Role: ${verifyDb.role}`);
  console.log(`Is Active: ${verifyDb.is_active}`);
  console.log(`IDs Match: ${verifyDb.id === verifyAuth.user.id}\n`);

  // 5. Verification 3: Test POST /api/auth/login
  console.log('--- Verification 3: POST /api/auth/login ---');
  const loginRes = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const loginBody = await loginRes.json();
  console.log(`Status Code: ${loginRes.status}`);
  console.log(`Login Success: ${loginBody.success}`);
  console.log(`Authenticated Role: ${loginBody.user?.role}`);

  const token = loginBody.token || loginBody.session?.access_token;
  if (!token) {
    console.error('No JWT token returned from login');
    process.exit(1);
  }
  console.log(`JWT Token Acquired: ${token ? 'YES (Length: ' + token.length + ')' : 'NO'}\n`);

  // 6. Verification 4A: Test GET /api/admin/users
  console.log('--- Verification 4A: GET /api/admin/users ---');
  const usersRes = await fetch(`${API_BASE}/admin/users`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const usersBody = await usersRes.json();
  console.log(`Status Code: ${usersRes.status}`);
  console.log(`Total Customers Returned: ${usersBody.customers?.length}`);
  if (usersBody.customers?.length > 0) {
    console.log(`Sample Customer:`, usersBody.customers[0]);
  }
  const leakedAdmin = usersBody.customers?.find(c => c.id === authUser.id);
  console.log(`Admin Excluded From Customer List: ${!leakedAdmin}\n`);

  // 7. Verification 4B: Test GET /api/admin/dashboard/stats
  console.log('--- Verification 4B: GET /api/admin/dashboard/stats ---');
  const statsRes = await fetch(`${API_BASE}/admin/dashboard/stats`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const statsBody = await statsRes.json();
  console.log(`Status Code: ${statsRes.status}`);
  console.log(`Dashboard Stats:`, statsBody);
  console.log('');

  // 8. Verification 5: Verify customer & provider accounts still work
  console.log('--- Verification 5: Customer & Provider Accounts Regression ---');
  
  // 5A. Check public provider discovery
  const provDiscRes = await fetch(`${API_BASE}/providers?limit=5`);
  const provDiscBody = await provDiscRes.json();
  console.log(`Provider Discovery Status: ${provDiscRes.status}`);
  console.log(`Approved Providers Found: ${provDiscBody.providers?.length || 0}`);

  // 5B. Check categories endpoint
  const catRes = await fetch(`${API_BASE}/providers/categories`);
  const catBody = await catRes.json();
  console.log(`Categories Status: ${catRes.status}`);
  console.log(`Categories Count: ${catBody.categories?.length || 0}`);

  // 5C. Check an existing customer account in public.users
  const { data: sampleCustomer } = await adminClient
    .from('users')
    .select('id, email, role, is_active')
    .eq('role', 'customer')
    .limit(1)
    .single();
  console.log(`Existing Customer intact in DB: ${sampleCustomer?.email} (role=${sampleCustomer?.role}, active=${sampleCustomer?.is_active})`);

  // 5D. Check an existing provider account in public.users and provider_profiles
  const { data: sampleProvider } = await adminClient
    .from('provider_profiles')
    .select('id, user_id, business_name, approval_status, user:users!user_id(email, role)')
    .limit(1)
    .single();
  console.log(`Existing Provider intact in DB: ${sampleProvider?.business_name} (approval_status=${sampleProvider?.approval_status}, user_role=${sampleProvider?.user?.role})`);

  console.log('\n================================================================');
  console.log('   PERMANENT ADMIN ACCOUNT SETUP & VERIFICATION COMPLETED!      ');
  console.log('================================================================');
}

main().catch(err => {
  console.error('[Error in seed_admin]:', err);
  process.exit(1);
});
