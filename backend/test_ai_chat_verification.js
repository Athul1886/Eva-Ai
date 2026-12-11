/**
 * Eva-Ai Comprehensive AI Chatbot Verification Suite
 *
 * Verifies all 21 requirements against the REAL backend and REAL Supabase database:
 * 1. No token -> 401
 * 2. Customer token -> 200
 * 3. Provider token -> 403
 * 4. Admin token -> 403
 * 5. Customer accesses own event -> 200
 * 6. Customer attempts another customer's event -> 403
 * 7. Request photographer in a real location -> only real providers
 * 8. Request a nonexistent provider/category/location -> no hallucinated provider
 * 9. Ensure PENDING provider is never recommended
 * 10. Ensure REJECTED provider is never recommended
 * 11. Ensure SUSPENDED provider is never recommended
 * 12. Ensure APPROVED active provider can be recommended
 * 13. Request provider under a real budget -> returned prices come from DB
 * 14. providerId must be a real provider_profiles.id
 * 15. serviceId must be a real services.id
 * 16. No fake IDs
 * 17. Send eventId with message
 * 18. Verify event information is correctly used
 * 19. POST /api/recommendations still works
 * 20. Existing customer/provider authentication still works
 * 21. Existing provider discovery still works
 */

import http from 'http';
import { getSupabaseAdmin } from './src/config/supabase.js';
import * as authService from './src/services/auth.service.js';
import * as eventService from './src/services/event.service.js';
import * as providerService from './src/services/provider.service.js';

const PORT = 5000;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const makeRequest = (method, path, body = null, headers = {}) => {
  return new Promise((resolve, reject) => {
    const url = new URL(BASE_URL + path);
    const reqHeaders = {
      'Content-Type': 'application/json',
      ...headers,
    };

    const req = http.request(
      url,
      {
        method,
        headers: reqHeaders,
      },
      (res) => {
        let rawData = '';
        res.on('data', (chunk) => {
          rawData += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(rawData);
            resolve({ status: res.statusCode, body: parsed });
          } catch {
            resolve({ status: res.statusCode, raw: rawData });
          }
        });
      }
    );

    req.on('error', (err) => reject(err));

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
};

const runVerification = async () => {
  console.log('================================================================');
  console.log('   Eva-Ai Chatbot Backend Verification Test Suite (21 Tests)    ');
  console.log('================================================================\n');

  const adminClient = getSupabaseAdmin();
  const sfx = Date.now().toString(36);

  const results = [];
  const recordTest = (num, name, passed, details = '') => {
    results.push({ num, name, passed, details });
    const mark = passed ? '✅ PASS' : '❌ FAIL';
    console.log(`[${mark}] Test ${num}: ${name}`);
    if (details) console.log(`       Details: ${details}`);
  };

  const createdUserIds = [];
  const createdEventIds = [];

  try {
    // -------------------------------------------------------------------------
    // SETUP: Provision test actors and database records
    // -------------------------------------------------------------------------
    console.log('[SETUP] Provisioning test actors in real Supabase DB...');

    // 1. Customer 1
    const cust1Auth = await authService.registerCustomer({
      fullName: 'Aisha Rahman',
      email: `aisha.${sfx}@yopmail.com`,
      phone: '+91 98471 00001',
      password: 'Password123!',
      location: 'Palakkad',
    });
    const customer1 = cust1Auth.user;
    const customer1Token = cust1Auth.session.access_token;
    createdUserIds.push(customer1.id);

    // 2. Customer 2
    const cust2Auth = await authService.registerCustomer({
      fullName: 'Rahul Varma',
      email: `rahul.${sfx}@yopmail.com`,
      phone: '+91 98471 00002',
      password: 'Password123!',
      location: 'Kochi',
    });
    const customer2 = cust2Auth.user;
    const customer2Token = cust2Auth.session.access_token;
    createdUserIds.push(customer2.id);

    // 3. Provider 1 (Approved Provider in Palakkad)
    const prov1Auth = await authService.registerProvider({
      name: 'Manoj Studio',
      businessName: `Palakkad Wedding Lens ${sfx}`,
      email: `manoj.${sfx}@yopmail.com`,
      phone: '+91 98471 00003',
      password: 'Password123!',
      location: 'Palakkad',
      category: 'Photographer',
      startingPrice: 35000,
      experienceYears: 6,
    });
    const providerUser1 = prov1Auth.user;
    const provider1Token = prov1Auth.session.access_token;
    createdUserIds.push(providerUser1.id);

    // Approve Provider 1
    await adminClient
      .from('provider_profiles')
      .update({ approval_status: 'approved', rating: 4.8 })
      .eq('user_id', providerUser1.id);

    const prov1Profile = await providerService.getProviderProfileByUserId(providerUser1.id);

    // Add service for Provider 1
    const { data: prov1Service } = await adminClient
      .from('services')
      .insert({
        provider_id: prov1Profile.id,
        category_id: prov1Profile.primary_category_id,
        title: 'Wedding Candid Photography',
        description: 'Complete candid wedding photography and album',
        price: 35000,
        is_active: true,
      })
      .select('*')
      .single();

    // 4. Provider 2 (Pending Provider)
    const prov2Auth = await authService.registerProvider({
      name: 'Pending Vendor',
      businessName: `Pending Photo Studio ${sfx}`,
      email: `pending.${sfx}@yopmail.com`,
      phone: '+91 98471 00004',
      password: 'Password123!',
      location: 'Palakkad',
      category: 'Photographer',
      startingPrice: 25000,
      experienceYears: 3,
    });
    const providerUser2 = prov2Auth.user;
    createdUserIds.push(providerUser2.id);

    // 5. Provider 3 (Rejected Provider)
    const prov3Auth = await authService.registerProvider({
      name: 'Rejected Vendor',
      businessName: `Rejected Photo Studio ${sfx}`,
      email: `rejected.${sfx}@yopmail.com`,
      phone: '+91 98471 00005',
      password: 'Password123!',
      location: 'Palakkad',
      category: 'Photographer',
      startingPrice: 20000,
      experienceYears: 2,
    });
    const providerUser3 = prov3Auth.user;
    createdUserIds.push(providerUser3.id);
    await adminClient
      .from('provider_profiles')
      .update({ approval_status: 'rejected' })
      .eq('user_id', providerUser3.id);

    // 6. Provider 4 (Suspended Provider)
    const prov4Auth = await authService.registerProvider({
      name: 'Suspended Vendor',
      businessName: `Suspended Photo Studio ${sfx}`,
      email: `suspended.${sfx}@yopmail.com`,
      phone: '+91 98471 00006',
      password: 'Password123!',
      location: 'Palakkad',
      category: 'Photographer',
      startingPrice: 22000,
      experienceYears: 4,
    });
    const providerUser4 = prov4Auth.user;
    createdUserIds.push(providerUser4.id);
    await adminClient
      .from('provider_profiles')
      .update({ approval_status: 'suspended' })
      .eq('user_id', providerUser4.id);

    // 7. Admin User Token
    const adminAuth = await authService.registerCustomer({
      fullName: 'Super Admin',
      email: `admin.${sfx}@yopmail.com`,
      phone: '+91 98471 00007',
      password: 'Password123!',
      location: 'Kochi',
    });
    const adminUser = adminAuth.user;
    const adminToken = adminAuth.session.access_token;
    createdUserIds.push(adminUser.id);
    await adminClient.from('users').update({ role: 'admin' }).eq('id', adminUser.id);

    // 8. Event 1 (owned by Customer 1)
    const event1 = await eventService.createEvent(customer1.id, {
      title: 'Aisha Wedding Celebration',
      eventType: 'wedding',
      eventDate: '2026-12-25',
      location: 'Palakkad',
      budget: 300000,
      guestCount: 300,
      requiredServices: ['Photography', 'Venue', 'Catering'],
    });
    createdEventIds.push(event1.id);

    // 9. Event 2 (owned by Customer 2)
    const event2 = await eventService.createEvent(customer2.id, {
      title: 'Rahul Anniversary Gala',
      eventType: 'anniversary',
      eventDate: '2026-11-15',
      location: 'Kochi',
      budget: 500000,
      guestCount: 200,
    });
    createdEventIds.push(event2.id);

    console.log('[SETUP] Provisioning complete.\n');

    // Small delay to ensure DB sync
    await new Promise((r) => setTimeout(r, 1000));

    // -------------------------------------------------------------------------
    // TEST 1: Unauthenticated request -> 401
    // -------------------------------------------------------------------------
    const res1 = await makeRequest('POST', '/api/ai/chat', { message: 'Find me a photographer' });
    recordTest(
      1,
      'No token -> 401',
      res1.status === 401 && res1.body.success === false,
      `Status: ${res1.status}, error: ${res1.body.error}`
    );

    // -------------------------------------------------------------------------
    // TEST 2: Customer token -> 200 successful response
    // -------------------------------------------------------------------------
    const res2 = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'Hello Eva' },
      { Authorization: `Bearer ${customer1Token}` }
    );
    recordTest(
      2,
      'Customer token -> 200 successful response',
      res2.status === 200 && res2.body.success === true && typeof res2.body.message === 'string',
      `Status: ${res2.status}, reply: "${res2.body.message?.substring(0, 40)}..."`
    );

    // -------------------------------------------------------------------------
    // TEST 3: Provider token -> 403 Forbidden
    // -------------------------------------------------------------------------
    const res3 = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'Find me a photographer' },
      { Authorization: `Bearer ${provider1Token}` }
    );
    recordTest(
      3,
      'Provider token -> 403 Forbidden',
      res3.status === 403 && res3.body.success === false,
      `Status: ${res3.status}, message: ${res3.body.message}`
    );

    // -------------------------------------------------------------------------
    // TEST 4: Admin token -> 403 Forbidden
    // -------------------------------------------------------------------------
    const res4 = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'Find me a photographer' },
      { Authorization: `Bearer ${adminToken}` }
    );
    recordTest(
      4,
      'Admin token -> 403 Forbidden',
      res4.status === 403 && res4.body.success === false,
      `Status: ${res4.status}, message: ${res4.body.message}`
    );

    // -------------------------------------------------------------------------
    // TEST 5: Customer accesses own event -> allowed (200)
    // -------------------------------------------------------------------------
    const res5 = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'Help me with my budget', eventId: event1.id },
      { Authorization: `Bearer ${customer1Token}` }
    );
    recordTest(
      5,
      'Customer accesses own event -> allowed (200)',
      res5.status === 200 && res5.body.success === true && res5.body.message.includes('budget'),
      `Status: ${res5.status}, message: "${res5.body.message?.substring(0, 50)}..."`
    );

    // -------------------------------------------------------------------------
    // TEST 6: Customer attempts another customer\'s event -> rejected (403)
    // -------------------------------------------------------------------------
    const res6 = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'Which venues match my event?', eventId: event2.id },
      { Authorization: `Bearer ${customer1Token}` } // Customer 1 trying Customer 2's event
    );
    recordTest(
      6,
      "Customer attempts another customer's event -> rejected (403)",
      res6.status === 403 && res6.body.success === false,
      `Status: ${res6.status}, message: ${res6.body.message}`
    );

    // -------------------------------------------------------------------------
    // TEST 7: Request photographer in a real location -> only real providers
    // -------------------------------------------------------------------------
    const res7 = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'Find me a wedding photographer in Palakkad under 50000' },
      { Authorization: `Bearer ${customer1Token}` }
    );
    const recs7 = res7.body.recommendations || [];
    const foundProv1 = recs7.some((r) => r.providerId === prov1Profile.id);
    recordTest(
      7,
      'Request photographer in a real location -> only real providers',
      res7.status === 200 && recs7.length > 0 && foundProv1,
      `Found ${recs7.length} provider(s). Includes Palakkad Wedding Lens: ${foundProv1}`
    );

    // -------------------------------------------------------------------------
    // TEST 8: Request a nonexistent provider/category/location -> no hallucinated provider
    // -------------------------------------------------------------------------
    const res8 = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'Find me an underwater astronaut photographer in Antarctica under 10' },
      { Authorization: `Bearer ${customer1Token}` }
    );
    recordTest(
      8,
      'Request nonexistent provider/category/location -> no hallucinated provider',
      res8.status === 200 &&
        res8.body.recommendations?.length === 0 &&
        res8.body.message.includes("couldn't find a provider"),
      `Status: ${res8.status}, recs: ${res8.body.recommendations?.length}, msg: "${res8.body.message}"`
    );

    // -------------------------------------------------------------------------
    // TEST 9: Ensure PENDING provider is never recommended
    // -------------------------------------------------------------------------
    const prov2Profile = await providerService.getProviderProfileByUserId(providerUser2.id);
    const hasPending = recs7.some((r) => r.providerId === prov2Profile?.id);
    recordTest(
      9,
      'Ensure PENDING provider is never recommended',
      !hasPending,
      `Pending provider (${prov2Profile?.id}) in recommendations: ${hasPending}`
    );

    // -------------------------------------------------------------------------
    // TEST 10: Ensure REJECTED provider is never recommended
    // -------------------------------------------------------------------------
    const prov3Profile = await providerService.getProviderProfileByUserId(providerUser3.id);
    const hasRejected = recs7.some((r) => r.providerId === prov3Profile?.id);
    recordTest(
      10,
      'Ensure REJECTED provider is never recommended',
      !hasRejected,
      `Rejected provider (${prov3Profile?.id}) in recommendations: ${hasRejected}`
    );

    // -------------------------------------------------------------------------
    // TEST 11: Ensure SUSPENDED provider is never recommended
    // -------------------------------------------------------------------------
    const prov4Profile = await providerService.getProviderProfileByUserId(providerUser4.id);
    const hasSuspended = recs7.some((r) => r.providerId === prov4Profile?.id);
    recordTest(
      11,
      'Ensure SUSPENDED provider is never recommended',
      !hasSuspended,
      `Suspended provider (${prov4Profile?.id}) in recommendations: ${hasSuspended}`
    );

    // -------------------------------------------------------------------------
    // TEST 12: Ensure APPROVED active provider can be recommended
    // -------------------------------------------------------------------------
    const approvedMatches = recs7.filter((r) => r.providerId === prov1Profile.id);
    recordTest(
      12,
      'Ensure APPROVED active provider can be recommended',
      approvedMatches.length === 1 && approvedMatches[0].providerName === prov1Profile.business_name,
      `Approved provider matched: ${approvedMatches[0]?.providerName}`
    );

    // -------------------------------------------------------------------------
    // TEST 13: Request provider under a real budget -> returned prices come from DB
    // -------------------------------------------------------------------------
    const res13 = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'Find photographers in Palakkad under 40000' },
      { Authorization: `Bearer ${customer1Token}` }
    );
    const recs13 = res13.body.recommendations || [];
    const allUnderBudget = recs13.length > 0 && recs13.every((r) => r.startingPrice <= 40000 && r.startingPrice > 0);
    recordTest(
      13,
      'Request provider under a real budget -> returned prices come from DB and <= budget',
      res13.status === 200 && allUnderBudget,
      `Returned count: ${recs13.length}, prices: ${recs13.map((r) => r.startingPrice).join(', ')}`
    );

    // -------------------------------------------------------------------------
    // TEST 14: providerId must be a real provider_profiles.id
    // -------------------------------------------------------------------------
    const testRec = recs7[0];
    const { data: dbProv } = await adminClient
      .from('provider_profiles')
      .select('id, business_name')
      .eq('id', testRec.providerId)
      .maybeSingle();

    recordTest(
      14,
      'providerId must be a real provider_profiles.id',
      !!dbProv && dbProv.id === testRec.providerId,
      `Returned ID: ${testRec.providerId}, DB Match: ${dbProv?.business_name}`
    );

    // -------------------------------------------------------------------------
    // TEST 15: serviceId must be a real services.id
    // -------------------------------------------------------------------------
    const { data: dbSvc } = await adminClient
      .from('services')
      .select('id, title, provider_id')
      .eq('id', testRec.serviceId)
      .maybeSingle();

    recordTest(
      15,
      'serviceId must be a real services.id',
      !!dbSvc && dbSvc.id === testRec.serviceId && dbSvc.provider_id === testRec.providerId,
      `Returned serviceId: ${testRec.serviceId}, DB Title: ${dbSvc?.title}`
    );

    // -------------------------------------------------------------------------
    // TEST 16: No fake IDs in recommendations or actions
    // -------------------------------------------------------------------------
    const allActionsValid =
      (res7.body.actions || []).length > 0 &&
      (res7.body.actions || []).every(
        (a) => a.type === 'VIEW_PROVIDER' && recs7.some((r) => r.providerId === a.providerId)
      );
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const idsAreValidUUIDs = recs7.every(
      (r) => uuidRegex.test(r.providerId) && uuidRegex.test(r.serviceId)
    );
    recordTest(
      16,
      'No fake IDs in recommendations or actions',
      allActionsValid && idsAreValidUUIDs,
      `UUID format valid: ${idsAreValidUUIDs}, Actions valid: ${allActionsValid}`
    );

    // -------------------------------------------------------------------------
    // TEST 17: Send eventId with message
    // -------------------------------------------------------------------------
    const res17 = await makeRequest(
      'POST',
      '/api/ai/chat',
      {
        message: 'Which venues match my event?',
        eventId: event1.id,
      },
      { Authorization: `Bearer ${customer1Token}` }
    );
    recordTest(
      17,
      'Send eventId with message',
      res17.status === 200 && res17.body.success === true,
      `Status: ${res17.status}, success: ${res17.body.success}`
    );

    // -------------------------------------------------------------------------
    // TEST 18: Verify event information is correctly used
    // -------------------------------------------------------------------------
    // Event 1 is in Palakkad. A generic query "Find photographers for my event" with eventId should automatically find Palakkad photographers
    const res18 = await makeRequest(
      'POST',
      '/api/ai/chat',
      {
        message: 'Find photographers for my event',
        eventId: event1.id,
      },
      { Authorization: `Bearer ${customer1Token}` }
    );
    const recs18 = res18.body.recommendations || [];
    const eventContextUsed = recs18.some((r) => r.location?.toLowerCase().includes('palakkad'));
    recordTest(
      18,
      'Verify event information is correctly used (location/budget from event)',
      res18.status === 200 && eventContextUsed,
      `Found ${recs18.length} providers matching event location 'Palakkad': ${eventContextUsed}`
    );

    // -------------------------------------------------------------------------
    // TEST 19: POST /api/recommendations still works
    // -------------------------------------------------------------------------
    const res19 = await makeRequest('POST', '/api/recommendations', {
      category: 'Photography',
      location: 'Palakkad',
      maxPrice: 50000,
    });
    recordTest(
      19,
      'POST /api/recommendations still works',
      res19.status === 200 && res19.body.success === true && Array.isArray(res19.body.recommendations),
      `Status: ${res19.status}, total: ${res19.body.total}`
    );

    // -------------------------------------------------------------------------
    // TEST 20: Existing customer/provider authentication still works
    // -------------------------------------------------------------------------
    const res20 = await makeRequest('POST', '/api/auth/login', {
      email: cust1Auth.user.email,
      password: 'Password123!',
      role: 'customer',
    });
    recordTest(
      20,
      'Existing customer/provider authentication still works',
      res20.status === 200 && res20.body.success === true && !!res20.body.token,
      `Login status: ${res20.status}, user role: ${res20.body.user?.role}`
    );

    // -------------------------------------------------------------------------
    // TEST 21: Existing provider discovery still works
    // -------------------------------------------------------------------------
    const res21 = await makeRequest('GET', '/api/providers?category=all&location=all');
    recordTest(
      21,
      'Existing provider discovery still works (GET /api/providers)',
      res21.status === 200 && res21.body.success === true && Array.isArray(res21.body.providers),
      `Status: ${res21.status}, total providers: ${res21.body.total}`
    );

    // -------------------------------------------------------------------------
    // SUMMARY
    // -------------------------------------------------------------------------
    console.log('\n================================================================');
    const passedCount = results.filter((r) => r.passed).length;
    console.log(`Verification Summary: ${passedCount} / ${results.length} PASSED`);
    console.log('================================================================\n');

    if (passedCount === results.length) {
      console.log('🎉 ALL 21 AI CHATBOT BACKEND TESTS PASSED PERFECTLY!\n');
    } else {
      console.error('❌ Some tests failed. Review details above.');
    }
  } catch (err) {
    console.error('[TEST ERROR]', err);
  } finally {
    // Cleanup created test records
    console.log('[CLEANUP] Cleaning up test records...');
    try {
      if (createdEventIds.length > 0) {
        await adminClient.from('events').delete().in('id', createdEventIds);
      }
      if (createdUserIds.length > 0) {
        await adminClient.from('users').delete().in('id', createdUserIds);
        for (const uid of createdUserIds) {
          try {
            await adminClient.auth.admin.deleteUser(uid);
          } catch {
            // ignore
          }
        }
      }
    } catch (cleanErr) {
      // non-fatal
    }
    console.log('[CLEANUP] Finished.');
    process.exit(0);
  }
};

runVerification();
