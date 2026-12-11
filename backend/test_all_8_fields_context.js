/**
 * Test to verify that ALL 8 Event Fields are accurately fetched and incorporated into the AI Layer:
 * 1. eventType
 * 2. eventDate
 * 3. location
 * 4. guestCount
 * 5. budget
 * 6. requiredServices
 * 7. preferences
 * 8. additionalNotes
 */

import http from 'http';
import { getSupabaseAdmin } from './src/config/supabase.js';
import * as authService from './src/services/auth.service.js';
import * as eventService from './src/services/event.service.js';
import * as aiService from './src/services/ai.service.js';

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

const runAuditTest = async () => {
  console.log('================================================================');
  console.log('   Eva-Ai 8-Field Event Context Audit & Verification Test       ');
  console.log('================================================================\n');

  const adminClient = getSupabaseAdmin();
  const sfx = Date.now().toString(36);

  let customer = null;
  let token = null;
  let event = null;

  try {
    // 1. Provision Customer
    const custAuth = await authService.registerCustomer({
      fullName: 'Ananya Nambiar',
      email: `ananya.${sfx}@yopmail.com`,
      phone: '+91 98471 11224',
      password: 'Password123!',
      location: 'Palakkad',
    });
    customer = custAuth.user;
    token = custAuth.session.access_token;

    // 2. Create Event containing ALL 8 FIELDS
    console.log('[1/4] Creating event with ALL 8 fields in Supabase...');
    const eventPayload = {
      title: 'Ananya Grand Heritage Wedding',
      eventType: 'wedding',
      eventDate: '2026-12-25',
      location: 'Palakkad',
      guestCount: 300,
      budget: 300000,
      requiredServices: ['Photography', 'Venue', 'Catering'],
      preferences: ['Traditional', 'Premium'],
      additionalNotes: 'Lawn ceremony and grand banquet preferred',
    };

    event = await eventService.createEvent(customer.id, eventPayload);

    // 3. Inspect fetched event from database
    console.log('[2/4] Fetching event via eventService.getEventById...');
    const fetchedEvent = await eventService.getEventById(event.id, customer);

    console.log('\n--- FETCHED EVENT DTO ---');
    console.log({
      eventType: fetchedEvent.eventType,
      eventDate: fetchedEvent.eventDate,
      location: fetchedEvent.location,
      guestCount: fetchedEvent.guestCount,
      budget: fetchedEvent.budget,
      requiredServices: fetchedEvent.requiredServices,
      preferences: fetchedEvent.preferences,
      additionalNotes: fetchedEvent.additionalNotes,
    });
    console.log('-------------------------\n');

    // 4. Inspect AI context object
    console.log('[3/4] Building AI event context via aiService.buildAiEventContext...');
    const aiContext = aiService.buildAiEventContext(fetchedEvent);
    console.log('AI Context Object:', aiContext);

    // 5. Inspect constructed system prompt
    const prompt = aiService.buildAiPromptContext(aiContext, []);
    console.log('\n--- CONSTRUCTED AI SYSTEM PROMPT ---');
    console.log(prompt);
    console.log('------------------------------------\n');

    // Verification asserts for all 8 fields in prompt
    const auditResults = {
      eventType: prompt.includes('- Event Type: wedding') || prompt.includes('- Event Type: Wedding'),
      eventDate: prompt.includes('- Event Date: 2026-12-25'),
      location: prompt.includes('- Location: Palakkad'),
      guestCount: prompt.includes('- Guest Count: 300 guests'),
      budget: prompt.includes('3,00,000') || prompt.includes('300,000'),
      requiredServices: prompt.includes('Photography') && prompt.includes('Venue') && prompt.includes('Catering'),
      preferences: prompt.includes('Traditional') && prompt.includes('Premium'),
      additionalNotes: prompt.includes('Lawn ceremony and grand banquet preferred'),
    };

    console.log('=== AUDIT RESULTS (ALL 8 FIELDS IN AI PROMPT CONTEXT) ===');
    for (const [field, present] of Object.entries(auditResults)) {
      console.log(`${field.padEnd(20)} → ${present ? 'PRESENT ✅' : 'MISSING ❌'}`);
    }
    console.log('=========================================================\n');

    // 6. Test actual HTTP requests to POST /api/ai/chat
    console.log('[4/4] Testing POST /api/ai/chat with live queries...');

    // Test A: Date inquiry
    const resDate = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'When is my event date?', eventId: event.id },
      { Authorization: `Bearer ${token}` }
    );
    console.log('[Query: Date] Response message:', resDate.body.message);
    const dateUsed = resDate.body.message.includes('2026-12-25');

    // Test B: Preferences inquiry
    const resPref = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'What are my event preferences and notes?', eventId: event.id },
      { Authorization: `Bearer ${token}` }
    );
    console.log('[Query: Preferences] Response message:', resPref.body.message);
    const prefUsed = resPref.body.message.includes('Traditional') && resPref.body.message.includes('Lawn ceremony');

    // Test C: Services inquiry
    const resServ = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'What services do I need for my event?', eventId: event.id },
      { Authorization: `Bearer ${token}` }
    );
    console.log('[Query: Services] Response message:', resServ.body.message);
    const servUsed = resServ.body.message.includes('Photography') || resServ.body.message.includes('Venue');

    // Test D: Provider recommendations matching event
    const resRec = await makeRequest(
      'POST',
      '/api/ai/chat',
      { message: 'Which venues match my event?', eventId: event.id },
      { Authorization: `Bearer ${token}` }
    );
    console.log('[Query: Recommendations] Recommendations count:', resRec.body.recommendations?.length);
    console.log('[Query: Recommendations] Providers:', resRec.body.recommendations?.map(r => `${r.providerName} (${r.location}, ₹${r.startingPrice})`));
    const recUsed = resRec.status === 200 && resRec.body.recommendations?.length > 0;

    console.log('\n================================================================');
    const allPassed = Object.values(auditResults).every(Boolean) && dateUsed && prefUsed && servUsed && recUsed;
    if (allPassed) {
      console.log('🎉 ALL 8 EVENT CONTEXT FIELDS ARE VERIFIED AND FUNCTIONAL IN AI LAYER!');
    } else {
      console.error('❌ Some audit checks failed.');
    }
    console.log('================================================================\n');

  } catch (err) {
    console.error('Error during audit test:', err);
  } finally {
    // Cleanup
    if (event) {
      await adminClient.from('events').delete().eq('id', event.id);
    }
    if (customer) {
      await adminClient.from('users').delete().eq('id', customer.id);
      try {
        await adminClient.auth.admin.deleteUser(customer.id);
      } catch {}
    }
    process.exit(0);
  }
};

runAuditTest();
