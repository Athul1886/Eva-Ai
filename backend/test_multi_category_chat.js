/**
 * Dedicated Test Suite for Multi-Category AI Chat Recommendations
 *
 * Verifies:
 * 1. Multiple service categories parsed independently
 * 2. Location filtering (Palakkad)
 * 3. Total event budget (₹5,00,000) applied correctly
 * 4. Partial category matches (does not fail entire request when 1 category missing)
 * 5. Zero hallucination: All providers and services exist in real Supabase DB
 *
 * Exact Prompts Tested:
 * A: "Suggest me services within my budget"
 * B: "Suggest me photographers, venues, and caterer within my budget"
 * C: "Location Palakkad, budget 500000"
 * D: "Suggest photography, venue and catering for my wedding"
 */

import http from 'http';
import { getSupabaseAdmin } from './src/config/supabase.js';
import * as authService from './src/services/auth.service.js';
import * as eventService from './src/services/event.service.js';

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

const run = async () => {
  console.log('================================================================');
  console.log('   Dedicated Multi-Category AI Chat Recommendation Test Suite   ');
  console.log('================================================================\n');

  const adminClient = getSupabaseAdmin();
  const sfx = Date.now().toString(36);

  let customerUser = null;
  let customerToken = null;
  let testEvent = null;

  try {
    // 1. Create a customer with event in Palakkad, budget 5,00,000
    console.log('[SETUP] Provisioning customer and event in Palakkad...');
    const custEmail = `test_customer_multi_${sfx}@eva-ai.internal`;
    const regRes = await authService.registerCustomer({
      email: custEmail,
      password: 'Password123!',
      fullName: `Test Customer ${sfx}`,
      phone: '+91 99999 99999',
      location: 'Palakkad',
    });
    customerUser = regRes.user;
    customerToken = regRes.session?.access_token;

    testEvent = await eventService.createEvent(
      customerUser.id,
      {
        title: 'Grand Palakkad Wedding',
        eventType: 'wedding',
        eventDate: '2026-12-15',
        location: 'Palakkad',
        budget: 500000,
        guestCount: 300,
        requiredServices: ['Venue', 'Photography', 'Catering'],
        preferences: ['Traditional', 'Grand'],
        additionalNotes: 'Require premium venue, photography, and traditional catering',
      }
    );
    console.log(`[SETUP] Customer ID: ${customerUser.id}`);
    console.log(`[SETUP] Event ID: ${testEvent.id} (Location: ${testEvent.city || testEvent.location}, Budget: ₹${testEvent.budget || testEvent.total_budget})\n`);

    // -------------------------------------------------------------------------
    // TEST 1: Multiple service categories & no hallucinated providers
    // -------------------------------------------------------------------------
    console.log('--- TEST 1: Multiple Service Categories & Real DB Grounding ---');
    const resB = await makeRequest(
      'POST',
      '/api/ai/chat',
      {
        message: 'Suggest me photographers, venues, and caterer within my budget',
        eventId: testEvent.id,
      },
      { Authorization: `Bearer ${customerToken}` }
    );

    console.log('Status:', resB.status);
    console.log('Response Message:', resB.body.message);
    console.log('Recommendations Count:', resB.body.recommendations?.length || 0);

    const recsB = resB.body.recommendations || [];
    const categoriesReturned = Array.from(new Set(recsB.map((r) => r.category)));
    console.log('Returned Categories:', categoriesReturned);

    // Verify all recommendations correspond to real DB providers & services
    let allReal = true;
    for (const rec of recsB) {
      const { data: pCheck } = await adminClient.from('provider_profiles').select('id, business_name, approval_status').eq('id', rec.providerId).maybeSingle();
      const { data: sCheck } = await adminClient.from('services').select('id, provider_id, is_active').eq('id', rec.serviceId).maybeSingle();
      if (!pCheck || pCheck.approval_status !== 'approved' || !sCheck || sCheck.provider_id !== rec.providerId) {
        allReal = false;
        console.error('FAILED REAL CHECK:', rec);
      }
    }
    console.log('All recommendations are REAL approved DB providers & services:', allReal);
    console.log('Grouped by requested categories:', categoriesReturned.length >= 3);
    console.log('Result:', resB.status === 200 && allReal && categoriesReturned.length >= 3 ? '✅ PASS' : '❌ FAIL');
    console.log('');

    // -------------------------------------------------------------------------
    // TEST 2: Location Filtering
    // -------------------------------------------------------------------------
    console.log('--- TEST 2: Location Filtering ---');
    const allPalakkad = recsB.length > 0 && recsB.every((r) => r.location?.toLowerCase().includes('palakkad'));
    console.log(`All returned providers match location 'Palakkad':`, allPalakkad);
    console.log('Locations:', recsB.map((r) => `${r.providerName}: ${r.location}`).join(', '));
    console.log('Result:', allPalakkad ? '✅ PASS' : '❌ FAIL');
    console.log('');

    // -------------------------------------------------------------------------
    // TEST 3: Total Event Budget Application
    // -------------------------------------------------------------------------
    console.log('--- TEST 3: Total Event Budget (₹5,00,000) ---');
    const allWithinTotalBudget = recsB.length > 0 && recsB.every((r) => r.startingPrice <= 500000 && r.startingPrice > 0);
    console.log('All provider starting prices <= ₹5,00,000 total event budget:', allWithinTotalBudget);
    console.log('Prices:', recsB.map((r) => `${r.providerName} (${r.category}): ₹${r.startingPrice}`).join(', '));
    console.log('Result:', allWithinTotalBudget ? '✅ PASS' : '❌ FAIL');
    console.log('');

    // -------------------------------------------------------------------------
    // TEST 4: Partial Category Matches
    // -------------------------------------------------------------------------
    console.log('--- TEST 4: Partial Category Matches ---');
    const resPartial = await makeRequest(
      'POST',
      '/api/ai/chat',
      {
        message: 'Suggest me photographers, venues, and decorators in Palakkad',
        eventId: testEvent.id,
      },
      { Authorization: `Bearer ${customerToken}` }
    );

    console.log('Response Message:', resPartial.body.message);
    const recsPartial = resPartial.body.recommendations || [];
    const partialCats = Array.from(new Set(recsPartial.map((r) => r.category)));
    console.log('Returned Categories:', partialCats);
    const hasPhotoOrVenue = partialCats.includes('Photography') || partialCats.includes('Venue / Auditorium');
    const noDecorator = !partialCats.includes('Decoration');
    const msgExplainsMissing = resPartial.body.message?.toLowerCase().includes("couldn't find") && resPartial.body.message?.toLowerCase().includes("decorat");
    console.log('Found Photography/Venue providers:', hasPhotoOrVenue);
    console.log('Missing Decoration correctly omitted from recs:', noDecorator);
    console.log('Message clearly articulates missing decoration provider:', msgExplainsMissing);
    console.log('Result:', hasPhotoOrVenue && noDecorator && msgExplainsMissing ? '✅ PASS' : '❌ FAIL');
    console.log('');

    // -------------------------------------------------------------------------
    // EXACT PROMPT EVALUATION (A, B, C, D)
    // -------------------------------------------------------------------------
    console.log('================================================================');
    console.log('   Exact Prompt Verification (A, B, C, D)                       ');
    console.log('================================================================\n');

    const prompts = [
      {
        id: 'A',
        text: 'Suggest me services within my budget',
      },
      {
        id: 'B',
        text: 'Suggest me photographers, venues, and caterer within my budget',
      },
      {
        id: 'C',
        text: 'Location Palakkad, budget 500000',
      },
      {
        id: 'D',
        text: 'Suggest photography, venue and catering for my wedding',
      },
    ];

    const promptReports = [];

    for (const p of prompts) {
      console.log(`--- PROMPT ${p.id}: "${p.text}" ---`);
      const res = await makeRequest(
        'POST',
        '/api/ai/chat',
        {
          message: p.text,
          eventId: testEvent.id,
        },
        { Authorization: `Bearer ${customerToken}` }
      );

      const recs = res.body.recommendations || [];
      const foundCats = Array.from(new Set(recs.map((r) => r.category)));
      const requestedCats = ['Photography', 'Venue / Auditorium', 'Catering'];
      const missingCats = requestedCats.filter((c) => !foundCats.includes(c));

      console.log('Status:', res.status);
      console.log('Reply Message:', res.body.message);
      console.log('Total Recommendations:', recs.length);
      console.log('Found Categories:', foundCats);
      console.log('Missing Categories:', missingCats);
      console.log('Recommendations Details:');
      for (const r of recs) {
        console.log(`   - [${r.category}] ${r.providerName} in ${r.location} (Starting Price: ₹${r.startingPrice}) [ProviderID: ${r.providerId}]`);
      }
      console.log('');

      promptReports.push({
        id: p.id,
        prompt: p.text,
        foundCategories: foundCats,
        missingCategories: missingCats,
        count: recs.length,
        message: res.body.message,
      });
    }

    console.log('================================================================');
    console.log('   PROMPT VERIFICATION SUMMARY                                  ');
    console.log('================================================================');
    for (const pr of promptReports) {
      console.log(`Prompt ${pr.id}: "${pr.prompt}"`);
      console.log(`  -> Found (${pr.foundCategories.length}): ${pr.foundCategories.join(', ') || 'None'}`);
      console.log(`  -> Missing (${pr.missingCategories.length}): ${pr.missingCategories.join(', ') || 'None'}`);
      console.log(`  -> Message: ${pr.message}`);
      console.log('');
    }
  } catch (err) {
    console.error('Test Suite Error:', err);
  } finally {
    // Cleanup
    console.log('[CLEANUP] Cleaning up test event and customer...');
    if (testEvent) {
      await adminClient.from('event_requirements').delete().eq('event_id', testEvent.id);
      await adminClient.from('cart_items').delete().eq('event_id', testEvent.id);
      await adminClient.from('events').delete().eq('id', testEvent.id);
    }
    if (customerUser) {
      await adminClient.from('users').delete().eq('id', customerUser.id);
    }
    console.log('[CLEANUP] Complete.\n');
  }
};

run().then(() => process.exit(0));
