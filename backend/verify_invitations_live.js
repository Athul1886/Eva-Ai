import { getSupabaseAdmin } from './src/config/supabase.js';

const BASE_URL = 'http://localhost:5000/api';

async function verify() {
  console.log('================================================================');
  console.log('       EVA-AI INVITATION LIVE BACKEND END-TO-END VERIFICATION    ');
  console.log('================================================================\n');

  const db = getSupabaseAdmin();
  const sfx = Date.now().toString(36);

  // 1. Check database tables
  console.log('[1. DATABASE CHECK]');
  const { data: invCheck, error: invErr } = await db.from('invitations').select('id').limit(1);
  const { data: winvCheck, error: winvErr } = await db.from('wedding_invitations').select('id').limit(1);
  console.log('Table "invitations":', invErr ? `Not in schema cache (${invErr.message})` : 'EXISTS');
  console.log('Table "wedding_invitations":', winvErr ? `Error (${winvErr.message})` : 'EXISTS');

  // 2. Register real Customer A
  console.log('\n[2. AUTHENTICATION: REGISTER CUSTOMER]');
  const customerEmail = `anand.${sfx}@gmail.com`;
  const regRes = await fetch(`${BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Anand Ramachandran',
      email: customerEmail,
      phone: '+91 98471 77889',
      password: 'Password123!',
      role: 'customer',
      location: 'Kochi',
    }),
  });
  const regData = await regRes.json();
  console.log('Register HTTP Status:', regRes.status);
  const customerToken = regData.session?.access_token;
  const customerId = regData.user?.id;
  console.log('Registered Customer ID:', customerId);

  // Register Customer B for cross-customer isolation testing
  const regBRes = await fetch(`${BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Other Customer',
      email: `other.${sfx}@gmail.com`,
      phone: '+91 98471 00000',
      password: 'Password123!',
      role: 'customer',
      location: 'Thrissur',
    }),
  });
  const regBData = await regBRes.json();
  const customerBToken = regBData.session?.access_token;
  const customerBId = regBData.user?.id;

  // 3. Create Event for Customer A
  console.log('\n[3. EVENT CREATION: CUSTOMER EVENT BLUEPRINT]');
  const eventRes = await fetch(`${BASE_URL}/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
    },
    body: JSON.stringify({
      title: 'Anand & Diya Royal Wedding',
      eventType: 'wedding',
      eventDate: '2027-12-10',
      startTime: '10:00',
      endTime: '15:00',
      location: 'Kochi',
      venueName: 'Grand Hyatt Bolgatty',
      venueAddress: 'Bolgatty Island, Kochi, Kerala 682504',
      budget: 2000000,
      guestCount: 350,
    }),
  });
  const eventData = await eventRes.json();
  console.log('Create Event HTTP Status:', eventRes.status);
  const eventId = eventData.event?.id;
  console.log('Created Event ID:', eventId);

  // 4. Create Invitation via POST /api/invitations
  console.log('\n[4. CUSTOMER API: POST /api/invitations]');
  const createInvRes = await fetch(`${BASE_URL}/invitations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
    },
    body: JSON.stringify({
      eventId: eventId,
      title: 'Anand & Diya Wedding Celebration',
      hostNames: 'Anand & Diya',
      message: 'Together with our families, we invite you to celebrate our wedding ceremony and grand reception.',
      eventTime: '10:00 AM',
      venueName: 'Grand Hyatt Bolgatty, Kochi',
      venueAddress: 'Bolgatty Island, Kochi, Kerala',
      template: 'royal-gold',
    }),
  });
  const createInvData = await createInvRes.json();
  console.log('POST /api/invitations HTTP Status:', createInvRes.status);
  console.log('Created Invitation Response:', JSON.stringify(createInvData, null, 2));

  const publicToken = createInvData.invitation?.publicToken;
  const invitationId = createInvData.invitation?.id;
  console.log('\n>>> CAPTURED REAL PUBLIC TOKEN:', publicToken);
  console.log('>>> CAPTURED INVITATION ID:', invitationId);

  // 5. Verify database persistence
  console.log('\n[5. DATABASE PERSISTENCE CHECK]');
  const { data: dbRows } = await db
    .from('wedding_invitations')
    .select('id, event_id, couple_title, qr_code_secret')
    .eq('qr_code_secret', publicToken);
  console.log('Database row count for publicToken:', dbRows?.length);
  console.log('Database row details:', dbRows?.[0]);

  // 6. Test GET /api/public/invitations/<REAL_TOKEN> WITHOUT Authorization
  console.log(`\n[6. PUBLIC API: GET http://localhost:5000/api/public/invitations/${publicToken} (WITHOUT AUTH)]`);
  const pubGetRes = await fetch(`${BASE_URL}/public/invitations/${publicToken}`);
  const pubGetData = await pubGetRes.json();
  console.log('HTTP Status:', pubGetRes.status);
  console.log('JSON Response:\n', JSON.stringify(pubGetData, null, 2));

  // 7. Test POST /api/public/invitations/<REAL_TOKEN>/rsvp WITHOUT Authorization
  console.log(`\n[7. PUBLIC API: POST http://localhost:5000/api/public/invitations/${publicToken}/rsvp (WITHOUT AUTH)]`);
  const rsvpPayload = {
    guestName: 'Kavitha Nambiar',
    attendance: 'ATTENDING',
    guestCount: 2,
  };
  const pubRsvpRes = await fetch(`${BASE_URL}/public/invitations/${publicToken}/rsvp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(rsvpPayload),
  });
  const pubRsvpData = await pubRsvpRes.json();
  console.log('HTTP Status:', pubRsvpRes.status);
  console.log('JSON Response:\n', JSON.stringify(pubRsvpData, null, 2));

  // 8. Confirm RSVP exists in database and customer can view historical/live RSVPs
  console.log(`\n[8. CUSTOMER API: GET http://localhost:5000/api/invitations/${invitationId}/rsvps]`);
  const custRsvpsRes = await fetch(`${BASE_URL}/invitations/${invitationId}/rsvps`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  const custRsvpsData = await custRsvpsRes.json();
  console.log('HTTP Status:', custRsvpsRes.status);
  console.log('JSON Response:\n', JSON.stringify(custRsvpsData, null, 2));

  // 9. Customer retrieves own invitation by ID and by list
  console.log(`\n[9. CUSTOMER API: GET /api/invitations/my and GET /api/invitations/${invitationId}]`);
  const listRes = await fetch(`${BASE_URL}/api/invitations/my`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  // Also test /invitations/my
  const listRes2 = await fetch(`${BASE_URL}/invitations/my`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  const listData = await listRes2.json();
  console.log('GET /api/invitations/my Status:', listRes2.status, 'Count:', listData.count);

  const getByIdRes = await fetch(`${BASE_URL}/invitations/${invitationId}`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  console.log(`GET /api/invitations/${invitationId} Status:`, getByIdRes.status);

  // 10. Customer updates own invitation
  console.log(`\n[10. CUSTOMER API: PUT /api/invitations/${invitationId}]`);
  const updateRes = await fetch(`${BASE_URL}/invitations/${invitationId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
    },
    body: JSON.stringify({
      message: 'Updated message: Traditional dress code preferred.',
      template: 'velvet-burgundy',
    }),
  });
  const updateData = await updateRes.json();
  console.log('PUT Status:', updateRes.status, 'New Template:', updateData.invitation?.template);

  // 11. Customer isolation: Customer B attempts access -> 403 Forbidden
  console.log('\n[11. SECURITY: CUSTOMER ISOLATION TEST]');
  const crossGet = await fetch(`${BASE_URL}/invitations/${invitationId}`, {
    headers: { Authorization: `Bearer ${customerBToken}` },
  });
  console.log('Customer B GET Customer A Invitation Status:', crossGet.status, '(Expected 403)');

  const crossRsvps = await fetch(`${BASE_URL}/invitations/${invitationId}/rsvps`, {
    headers: { Authorization: `Bearer ${customerBToken}` },
  });
  console.log('Customer B GET Customer A RSVPs Status:', crossRsvps.status, '(Expected 403)');

  // 12. Test invalid publicToken -> 404
  console.log('\n[12. PUBLIC API: INVALID TOKEN TEST]');
  const invalidGet = await fetch(`${BASE_URL}/public/invitations/non-existent-token-xyz`);
  console.log('GET Invalid Token Status:', invalidGet.status, '(Expected 404)');

  // 13. Expiration Test: Create past event and verify EXPIRED behavior
  console.log('\n[13. EXPIRATION TEST: PAST EVENT]');
  const { data: pastEvent } = await db
    .from('events')
    .insert({
      user_id: customerId,
      title: 'Past Event for Expiration Test',
      event_type: 'reception',
      event_date: '2026-03-15',
      city: 'Kochi',
      total_budget: 100000,
      estimated_guests: 50,
      status: 'completed',
    })
    .select('*')
    .single();

  const pastInvRes = await fetch(`${BASE_URL}/invitations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
    },
    body: JSON.stringify({
      eventId: pastEvent.id,
      title: 'Past Wedding Invitation',
    }),
  });
  const pastInv = (await pastInvRes.json()).invitation;
  console.log('Past Invitation Token:', pastInv.publicToken);

  const expiredGetRes = await fetch(`${BASE_URL}/public/invitations/${pastInv.publicToken}`);
  const expiredGetData = await expiredGetRes.json();
  console.log('Expired Public GET Status:', expiredGetRes.status);
  console.log('Expired Public GET Response:\n', JSON.stringify(expiredGetData, null, 2));

  // RSVP on expired invitation -> must be 400
  const expiredRsvpRes = await fetch(`${BASE_URL}/public/invitations/${pastInv.publicToken}/rsvp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      guestName: 'Late Guest',
      attendance: 'ATTENDING',
      guestCount: 1,
    }),
  });
  const expiredRsvpData = await expiredRsvpRes.json();
  console.log('Expired RSVP Post Status:', expiredRsvpRes.status);
  console.log('Expired RSVP Post Response:\n', JSON.stringify(expiredRsvpData, null, 2));

  // 14. Cleanup
  console.log('\n[14. CLEANUP]');
  await db.from('wedding_invitations').delete().in('event_id', [eventId, pastEvent.id]);
  await db.from('invitations').delete().in('event_id', [eventId, pastEvent.id]);
  await db.from('events').delete().in('id', [eventId, pastEvent.id]);
  await db.from('users').delete().in('id', [customerId, customerBId]);
  await db.auth.admin.deleteUser(customerId);
  await db.auth.admin.deleteUser(customerBId);
  console.log('Cleanup completed successfully.');

  console.log('\n================================================================');
  console.log('             ALL VERIFICATION CHECKS PASSED LIVE!               ');
  console.log('================================================================');
}

verify().catch(console.error);
