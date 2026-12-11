/**
 * Eva-Ai Provider Verification System: Comprehensive Unit & End-to-End Test Suite
 *
 * Tests:
 *  Part A: Deterministic unit & security validation tests (GSTIN, doc types, magic bytes, state machine, DTO privacy)
 *  Part B: Private storage bucket & Live End-to-End HTTP + Supabase PostgreSQL workflow tests (all 13 Phase 6 scenarios)
 */

import http from 'http';
import crypto from 'crypto';
import dotenv from 'dotenv';
import app from './app.js';
import { getSupabaseAdmin, getSupabaseClient } from './config/supabase.js';
import { validateFileMagicBytes, VERIFICATION_BUCKET } from './middlewares/upload.middleware.js';
import {
  validateGSTIN,
  normalizeDocumentType,
  toFrontendDocumentType,
  canTransitionVerificationStatus,
  formatPublicVerificationDTO,
  formatProviderVerificationDTO,
  maskGSTIN,
} from './utils/verification.utils.js';

dotenv.config();

// Minimal valid sample file buffers (matching PDF, PNG, JPEG magic bytes)
const SAMPLE_PDF_BUFFER = Buffer.from(
  '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n',
  'ascii'
);
const SAMPLE_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
]);
const SAMPLE_SPOOFED_BUFFER = Buffer.from('MZ\x90\x00This is not a real PDF executable');

let passed = 0;
let failed = 0;

const check = (name, condition, details = '') => {
  if (condition) {
    passed++;
    console.log(`[PASS] ${name}${details ? ` (${details})` : ''}`);
  } else {
    failed++;
    console.error(`[FAIL] ${name}${details ? ` -> ${details}` : ''}`);
  }
};

const runUnitTests = () => {
  console.log('\n=== PART A: Unit, Validation & State Machine Tests ===');

  // 1. GSTIN validation
  check('Valid GSTIN accepted & normalized', validateGSTIN(' 32aabcm4821k1z5 ').valid && validateGSTIN(' 32aabcm4821k1z5 ').normalized === '32AABCM4821K1Z5');
  check('Invalid GSTIN length rejected', !validateGSTIN('32AABCM4821').valid);
  check('Invalid GSTIN pattern rejected', !validateGSTIN('3212345678901Z5').valid);
  check('GSTIN masking hides middle chars', maskGSTIN('32AABCM4821K1Z5') === '32***********1Z5');

  // 2. Document type normalization
  check('Normalize PAN_CARD -> PAN', normalizeDocumentType('PAN_CARD') === 'PAN');
  check('Normalize AADHAAR -> AADHAAR', normalizeDocumentType('AADHAAR') === 'AADHAAR');
  check('Normalize PORTFOLIO_WORK_SAMPLES -> PORTFOLIO', normalizeDocumentType('PORTFOLIO_WORK_SAMPLES') === 'PORTFOLIO');
  check('Normalize OTHER_SUPPORTING_DOCUMENTS -> OTHER', normalizeDocumentType('OTHER_SUPPORTING_DOCUMENTS') === 'OTHER');
  check('Reject invalid document type', normalizeDocumentType('PASSPORT') === null);
  check('Map PAN -> PAN_CARD for frontend', toFrontendDocumentType('PAN') === 'PAN_CARD');

  // 3. Magic-byte validation
  check('Valid PDF magic bytes accepted', validateFileMagicBytes(SAMPLE_PDF_BUFFER, 'application/pdf'));
  check('Valid PNG magic bytes accepted', validateFileMagicBytes(SAMPLE_PNG_BUFFER, 'image/png'));
  check('Spoofed PDF executable rejected', !validateFileMagicBytes(SAMPLE_SPOOFED_BUFFER, 'application/pdf'));

  // 4. State machine transitions (Phase 3D)
  check('NOT_SUBMITTED -> PENDING allowed for provider', canTransitionVerificationStatus('NOT_SUBMITTED', 'PENDING').allowed);
  check('RESUBMISSION_REQUIRED -> PENDING allowed for provider', canTransitionVerificationStatus('RESUBMISSION_REQUIRED', 'PENDING').allowed);
  check('REJECTED -> PENDING blocked without explicit resubmission', !canTransitionVerificationStatus('REJECTED', 'PENDING', { isExplicitResubmission: false }).allowed);
  check('REJECTED -> PENDING allowed with explicit resubmission', canTransitionVerificationStatus('REJECTED', 'PENDING', { isExplicitResubmission: true }).allowed);
  check('Provider cannot self-verify (NOT_SUBMITTED -> VERIFIED)', !canTransitionVerificationStatus('NOT_SUBMITTED', 'VERIFIED', { isAdmin: false }).allowed);
  check('Provider cannot self-verify (PENDING -> VERIFIED)', !canTransitionVerificationStatus('PENDING', 'VERIFIED', { isAdmin: false }).allowed);
  check('Admin PENDING -> VERIFIED allowed', canTransitionVerificationStatus('PENDING', 'VERIFIED', { isAdmin: true }).allowed);
  check('Admin PENDING -> REJECTED allowed', canTransitionVerificationStatus('PENDING', 'REJECTED', { isAdmin: true }).allowed);
  check('Admin PENDING -> RESUBMISSION_REQUIRED allowed', canTransitionVerificationStatus('PENDING', 'RESUBMISSION_REQUIRED', { isAdmin: true }).allowed);
  check('Admin NOT_SUBMITTED -> VERIFIED blocked', !canTransitionVerificationStatus('NOT_SUBMITTED', 'VERIFIED', { isAdmin: true }).allowed);

  // 5. Privacy DTO checks
  const publicDto = formatPublicVerificationDTO({
    verification_type: 'GST_REGISTERED',
    verification_status: 'VERIFIED',
    gstin: '32AABCM4821K1Z5',
    admin_review_notes: 'Internal secret note',
  });
  check('Public DTO excludes gstin and admin notes', !('gstin' in publicDto) && !('adminRemarks' in publicDto) && publicDto.isVerified === true);

  const providerDto = formatProviderVerificationDTO(
    {
      id: 'v1',
      provider_id: 'p1',
      verification_type: 'GST_REGISTERED',
      verification_status: 'REJECTED',
      gstin: '32AABCM4821K1Z5',
      admin_review_notes: 'Internal note only',
      rejection_reason: 'Inactive GSTIN',
    },
    [],
    { includeAdminRemarks: false }
  );
  check('Provider DTO hides internal adminRemarks', providerDto.adminRemarks === undefined && providerDto.rejectionReason === 'Inactive GSTIN');
};

const apiJson = async (baseUrl, path, { method = 'GET', token = null, body = null } = {}) => {
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
};

const apiMultipart = async (baseUrl, path, { method = 'POST', token = null, fields = {}, files = [] } = {}) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    form.append(k, typeof v === 'string' ? v : JSON.stringify(v));
  }
  for (const f of files) {
    const blob = new Blob([f.buffer], { type: f.mimeType });
    form.append(f.fieldName || 'documents', blob, f.fileName);
  }
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
};

const runLiveE2ETests = async () => {
  console.log('\n=== PART B: Live Supabase Storage & Verification Workflow E2E Tests ===');

  const adminClient = getSupabaseAdmin();
  const anonClient = getSupabaseClient();

  // Check private storage bucket
  const { data: buckets } = await adminClient.storage.listBuckets();
  const privBucket = (buckets || []).find((b) => b.name === VERIFICATION_BUCKET);
  check('Private storage bucket provider-verification-docs exists & is non-public', Boolean(privBucket && privBucket.public === false));

  // Check if DB migration tables exist
  const { error: verifTableErr } = await adminClient.from('provider_verifications').select('id').limit(1);
  const { error: docTableErr } = await adminClient.from('verification_documents').select('id').limit(1);
  const { error: logTableErr } = await adminClient.from('verification_audit_logs').select('id').limit(1);
  const migrationMissing = Boolean(verifTableErr || docTableErr || logTableErr);

  // Start ephemeral HTTP server (runs HTTP auth/RBAC/input-guard checks regardless, plus full DB E2E if migrated)
  let server;
  let baseUrl;
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://localhost:${server.address().port}/api`;
      resolve();
    });
  });

  const sfx = `${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  const password = 'Password123!';
  const createdUserIds = [];
  const createdProviderIds = [];
  const uploadedStoragePaths = [];

  try {
    // Always run HTTP Auth, RBAC, Multer & Signup Validation checks
    const unauthProv = await apiJson(baseUrl, '/providers/verification');
    check('HTTP Auth: Unauthenticated GET /providers/verification -> 401', unauthProv.status === 401);

    const unauthAdmin = await apiJson(baseUrl, '/admin/verifications');
    check('HTTP Auth: Unauthenticated GET /admin/verifications -> 401', unauthAdmin.status === 401);

    const badGstSignupPre = await apiJson(baseUrl, '/auth/register/provider', {
      method: 'POST',
      body: {
        fullName: 'Bad GST Owner',
        businessName: 'Bad GST Hall',
        email: `bad.gst.pre.${sfx}@eva.ai`,
        password,
        phone: '+91 98470 00099',
        location: 'Kochi',
        category: 'Venue',
        verificationType: 'GST_REGISTERED',
        gstin: 'INVALID123',
      },
    });
    check('HTTP Validation: Invalid GSTIN rejected on provider signup -> 400', badGstSignupPre.status === 400);

    const custEmailPre = `verif.cust.pre.${sfx}@eva.ai`;
    const custRegPre = await apiJson(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Precheck Customer',
        email: custEmailPre,
        password,
        phone: '+91 98470 00098',
        location: 'Kochi',
        role: 'customer',
      },
    });
    const custTokenPre = custRegPre.data?.token;
    if (custRegPre.data?.user?.id) createdUserIds.push(custRegPre.data.user.id);
    check('HTTP Auth: Customer registration preserved -> 201', custRegPre.status === 201 && Boolean(custTokenPre));

    const custOnProvPre = await apiJson(baseUrl, '/providers/verification', { token: custTokenPre });
    check('HTTP RBAC: Customer token on GET /providers/verification -> 403', custOnProvPre.status === 403);

    const custOnAdminPre = await apiJson(baseUrl, '/admin/verifications', { token: custTokenPre });
    check('HTTP RBAC: Customer token on GET /admin/verifications -> 403', custOnAdminPre.status === 403);

    const provEmailPre = `verif.prov.pre.${sfx}@eva.ai`;
    const provRegPre = await apiJson(baseUrl, '/auth/register/provider', {
      method: 'POST',
      body: {
        fullName: 'Precheck Provider',
        businessName: 'Precheck Studio',
        email: provEmailPre,
        password,
        phone: '+91 98470 00097',
        location: 'Kochi',
        category: 'Photographer',
      },
    });
    const provTokenPre = provRegPre.data?.token;
    if (provRegPre.data?.user?.id) createdUserIds.push(provRegPre.data.user.id);
    if (provRegPre.data?.user?.providerProfile?.id) createdProviderIds.push(provRegPre.data.user.providerProfile.id);
    check('HTTP Auth: Provider registration without verificationType preserved -> 201', provRegPre.status === 201 && Boolean(provTokenPre));

    const provOnAdminPre = await apiJson(baseUrl, '/admin/verifications', { token: provTokenPre });
    check('HTTP RBAC: Provider token on GET /admin/verifications -> 403', provOnAdminPre.status === 403);

    const badExtPre = await apiMultipart(baseUrl, '/providers/verification/submit', {
      token: provTokenPre,
      fields: { verificationType: 'FREELANCER' },
      files: [
        {
          fieldName: 'documents',
          fileName: 'script.exe',
          mimeType: 'application/octet-stream',
          buffer: SAMPLE_SPOOFED_BUFFER,
        },
      ],
    });
    check('HTTP Multer: Unsupported .exe file rejected -> 400', badExtPre.status === 400);

    const selfApprovePre = await apiJson(baseUrl, '/providers/verification/submit', {
      method: 'POST',
      token: provTokenPre,
      body: { verificationType: 'FREELANCER', status: 'VERIFIED' },
    });
    check('HTTP Security: Provider self-approval attempt blocked -> 403', selfApprovePre.status === 403);

    const pubCatalogPre = await apiJson(baseUrl, '/providers?limit=5');
    check('HTTP Regression: GET /api/providers public catalog -> 200', pubCatalogPre.status === 200);

    if (migrationMissing) {
      const noSilentGstDrop = await apiJson(baseUrl, '/auth/register/provider', {
        method: 'POST',
        body: {
          fullName: 'Rollback GST Owner',
          businessName: 'Rollback GST Hall',
          email: `rollback.gst.pre.${sfx}@eva.ai`,
          password,
          phone: '+91 98470 00096',
          location: 'Kochi',
          category: 'Venue',
          verificationType: 'GST_REGISTERED',
          gstin: '32AABCR1234F1Z5',
        },
      });
      check(
        'HTTP Integrity: GST signup fails loudly (500) & rolls back when verification table missing',
        noSilentGstDrop.status === 500
      );

      console.log('\n[SKIPPED - MIGRATION REQUIRED]');
      console.log('The SQL migration backend/src/db/migrations/20261210_provider_verification.sql has not yet been applied in Supabase.');
      console.log('Details:', verifTableErr?.message || docTableErr?.message || logTableErr?.message);
      return { skippedLiveDb: true };
    }
    // Provision Admin & Customer
    const adminEmail = `verif.admin.${sfx}@eva.ai`;
    const { data: aUser } = await adminClient.auth.admin.createUser({
      email: adminEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'Verification Admin', role: 'admin' },
    });
    createdUserIds.push(aUser.user.id);
    await adminClient.from('users').upsert({
      id: aUser.user.id,
      email: adminEmail,
      full_name: 'Verification Admin',
      role: 'admin',
      is_active: true,
    });
    const adminLogin = await apiJson(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: adminEmail, password },
    });
    const adminToken = adminLogin.data?.token;
    check('Admin logged in', Boolean(adminToken));

    const custEmail = `verif.cust.${sfx}@eva.ai`;
    const custReg = await apiJson(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Test Customer',
        email: custEmail,
        password,
        phone: '+91 98470 00011',
        location: 'Kochi',
        role: 'customer',
      },
    });
    const customerToken = custReg.data?.token;
    if (custReg.data?.user?.id) createdUserIds.push(custReg.data.user.id);
    check('Existing customer signup preserved', custReg.status === 201 && Boolean(customerToken));

    // Scenario 1: GST Provider registration (via signup + invalid GSTIN guard)
    const badGstSignup = await apiJson(baseUrl, '/auth/register/provider', {
      method: 'POST',
      body: {
        fullName: 'Bad GST Owner',
        businessName: 'Bad GST Hall',
        email: `bad.gst.${sfx}@eva.ai`,
        password,
        phone: '+91 98470 00012',
        location: 'Kochi',
        category: 'Venue',
        verificationType: 'GST_REGISTERED',
        gstin: 'INVALID123',
      },
    });
    check('Scenario 1a: Invalid GSTIN rejected on provider signup (400)', badGstSignup.status === 400);

    const gstEmail = `gst.prov.${sfx}@eva.ai`;
    const gstSignup = await apiJson(baseUrl, '/auth/register/provider', {
      method: 'POST',
      body: {
        fullName: 'GST Auditorium Owner',
        businessName: 'Royal Grand Convention',
        email: gstEmail,
        password,
        phone: '+91 98470 00013',
        location: 'Kochi',
        category: 'Venue',
        experienceYears: 8,
        startingPrice: 120000,
        verificationType: 'GST_REGISTERED',
        gstin: '32aabcr1234f1z5',
      },
    });
    const gstToken = gstSignup.data?.token;
    const gstUserId = gstSignup.data?.user?.id;
    const gstProviderId = gstSignup.data?.user?.providerProfile?.id;
    if (gstUserId) createdUserIds.push(gstUserId);
    if (gstProviderId) createdProviderIds.push(gstProviderId);
    check(
      'Scenario 1b: GST provider registered with normalized GSTIN & PENDING status',
      gstSignup.status === 201 &&
        gstSignup.data?.user?.providerProfile?.verification?.status === 'PENDING' &&
        gstSignup.data?.user?.providerProfile?.verification?.gstin === '32AABCR1234F1Z5'
    );

    // Scenario 2 & 3: Freelancer registration (standard signup without verificationType, then multi-file upload)
    const freeEmail = `free.prov.${sfx}@eva.ai`;
    const freeSignup = await apiJson(baseUrl, '/auth/register/provider', {
      method: 'POST',
      body: {
        fullName: 'Freelancer Artist',
        businessName: 'Ananya Studio',
        email: freeEmail,
        password,
        phone: '+91 98470 00014',
        location: 'Thrissur',
        category: 'Photographer',
        experienceYears: 4,
        startingPrice: 35000,
      },
    });
    const freeToken = freeSignup.data?.token;
    const freeUserId = freeSignup.data?.user?.id;
    const freeProviderId = freeSignup.data?.user?.providerProfile?.id;
    if (freeUserId) createdUserIds.push(freeUserId);
    if (freeProviderId) createdProviderIds.push(freeProviderId);
    check('Scenario 2a: Existing provider signup without verificationType preserved', freeSignup.status === 201 && Boolean(freeToken));

    // Spoofed file rejection
    const spoofRes = await apiMultipart(baseUrl, '/providers/verification/submit', {
      token: freeToken,
      fields: {
        verificationType: 'FREELANCER',
        documentTypes: ['PORTFOLIO_WORK_SAMPLES'],
      },
      files: [
        {
          fieldName: 'documents',
          fileName: 'evil.pdf',
          mimeType: 'application/pdf',
          buffer: SAMPLE_SPOOFED_BUFFER,
        },
      ],
    });
    check('Scenario 2b: Spoofed MIME/magic-byte file rejected (400)', spoofRes.status === 400);

    // Valid multiple document upload + submit
    const freeSubmit = await apiMultipart(baseUrl, '/providers/verification/submit', {
      token: freeToken,
      fields: {
        verificationType: 'FREELANCER',
        documentTypes: ['PORTFOLIO_WORK_SAMPLES', 'PAN_CARD'],
        descriptions: ['2026 Wedding Portfolio PDF', 'Proprietor PAN'],
      },
      files: [
        {
          fieldName: 'documents',
          fileName: 'portfolio_2026.pdf',
          mimeType: 'application/pdf',
          buffer: SAMPLE_PDF_BUFFER,
        },
        {
          fieldName: 'documents',
          fileName: 'pan_scan.png',
          mimeType: 'image/png',
          buffer: SAMPLE_PNG_BUFFER,
        },
      ],
    });
    check(
      'Scenario 2c & 3: Freelancer multi-document verification submitted (PENDING)',
      freeSubmit.status === 200 &&
        freeSubmit.data?.verification?.status === 'PENDING' &&
        freeSubmit.data?.verification?.documents?.length === 2
    );

    const { data: freeDbDocs } = await adminClient
      .from('verification_documents')
      .select('id, storage_path')
      .eq('provider_id', freeProviderId);
    (freeDbDocs || []).forEach((d) => uploadedStoragePaths.push(d.storage_path));

    // Scenario 4: Provider dashboard status retrieval
    const freeDash = await apiJson(baseUrl, '/providers/verification', { token: freeToken });
    check(
      'Scenario 4: Provider dashboard retrieves verification status & signed URLs',
      freeDash.status === 200 &&
        freeDash.data?.verification?.status === 'PENDING' &&
        freeDash.data?.verification?.documents?.every((d) => Boolean(d.signedUrl)) &&
        freeDash.data?.verification?.adminRemarks === undefined
    );

    // Verify private bucket blocks unauthenticated public URL access
    if (uploadedStoragePaths[0]) {
      const { data: pubObj } = adminClient.storage.from(VERIFICATION_BUCKET).getPublicUrl(uploadedStoragePaths[0]);
      const pubFetch = await fetch(pubObj.publicUrl);
      check('Security: Public URL on private bucket is blocked (non-200)', pubFetch.status !== 200, `status=${pubFetch.status}`);
    }

    // Scenario 5: Admin viewing pending requests & filtering
    const adminList = await apiJson(baseUrl, '/admin/verifications?status=PENDING&type=FREELANCER', {
      token: adminToken,
    });
    check(
      'Scenario 5: Admin lists filtered PENDING FREELANCER requests',
      adminList.status === 200 &&
        (adminList.data?.verifications || []).some((v) => v.providerId === freeProviderId)
    );

    // Scenario 6: Admin viewing private documents via signed URL
    const adminDetail = await apiJson(baseUrl, `/admin/verifications/${freeProviderId}`, {
      token: adminToken,
    });
    const firstDocId = adminDetail.data?.verification?.documents?.[0]?.id;
    const adminSignedRes = await apiJson(
      baseUrl,
      `/admin/verifications/${freeProviderId}/documents/${firstDocId}/url`,
      { token: adminToken }
    );
    const signedDocFetch = await fetch(adminSignedRes.data?.signedUrl);
    check(
      'Scenario 6: Admin retrieves & downloads private document via short-lived signed URL',
      adminDetail.status === 200 && adminSignedRes.status === 200 && signedDocFetch.status === 200
    );

    // Scenario 11: Unauthorized provider access attempts
    const noAuthProv = await apiJson(baseUrl, '/providers/verification');
    check('Scenario 11a: Unauthenticated /providers/verification -> 401', noAuthProv.status === 401);

    const custOnProv = await apiJson(baseUrl, '/providers/verification', { token: customerToken });
    check('Scenario 11b: Customer on /providers/verification -> 403', custOnProv.status === 403);

    const crossProviderDocUrl = await apiJson(
      baseUrl,
      `/providers/verification/documents/${firstDocId}/url`,
      { token: gstToken }
    );
    check('Scenario 11c: Provider B accessing Provider A document URL -> 403', crossProviderDocUrl.status === 403);

    const selfApprove = await apiJson(baseUrl, '/providers/verification/submit', {
      method: 'POST',
      token: freeToken,
      body: { verificationType: 'FREELANCER', status: 'VERIFIED' },
    });
    check('Scenario 11d: Provider self-approval attempt blocked -> 403', selfApprove.status === 403);

    // Scenario 12: Unauthorized admin access attempts
    const noAuthAdmin = await apiJson(baseUrl, '/admin/verifications');
    check('Scenario 12a: Unauthenticated /admin/verifications -> 401', noAuthAdmin.status === 401);

    const custOnAdmin = await apiJson(baseUrl, '/admin/verifications', { token: customerToken });
    check('Scenario 12b: Customer on /admin/verifications -> 403', custOnAdmin.status === 403);

    const provOnAdmin = await apiJson(baseUrl, `/admin/verifications/${freeProviderId}/approve`, {
      method: 'POST',
      token: freeToken,
    });
    check('Scenario 12c: Provider on admin approve endpoint -> 403', provOnAdmin.status === 403);

    // Scenario 7: Admin approving GST provider with manual ClearTax notes
    const gstApprove = await apiJson(baseUrl, `/admin/verifications/${gstProviderId}/approve`, {
      method: 'POST',
      token: adminToken,
      body: {
        adminRemarks: 'Checked manually on ClearTax; GSTIN Active.',
        gstReviewDetails: {
          legalBusinessName: 'Royal Grand Hospitality Pvt Ltd',
          tradeName: 'Royal Grand Convention',
          gstinStatus: 'Active',
        },
      },
    });
    check(
      'Scenario 7a: Admin approves GST provider verification (VERIFIED)',
      gstApprove.status === 200 &&
        gstApprove.data?.verification?.status === 'VERIFIED' &&
        Boolean(gstApprove.data?.verification?.verifiedAt)
    );

    // Public projection check (approve provider_profiles first so public endpoint returns provider)
    await apiJson(baseUrl, `/admin/providers/${gstProviderId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'APPROVED' },
    });
    const publicProviderRes = await apiJson(baseUrl, `/providers/${gstProviderId}`);
    const publicVerifRes = await apiJson(baseUrl, `/providers/${gstProviderId}/verification-status`);
    check(
      'Scenario 7b: Public provider API shows safe verification badge without GSTIN/notes',
      publicProviderRes.status === 200 &&
        publicProviderRes.data?.provider?.verification?.isVerified === true &&
        !('gstin' in (publicProviderRes.data?.provider?.verification || {})) &&
        publicVerifRes.data?.verification?.status === 'VERIFIED'
    );

    // Scenario 9 & 10: Admin requests resubmission -> Provider replaces doc & resubmits
    const missingInstrRes = await apiJson(
      baseUrl,
      `/admin/verifications/${freeProviderId}/request-resubmission`,
      { method: 'POST', token: adminToken, body: {} }
    );
    check('Scenario 9a: Request resubmission without instructions rejected (400)', missingInstrRes.status === 400);

    const reqResub = await apiJson(
      baseUrl,
      `/admin/verifications/${freeProviderId}/request-resubmission`,
      {
        method: 'POST',
        token: adminToken,
        body: {
          resubmissionInstructions: 'Please upload a clearer portfolio PDF.',
          adminRemarks: 'Low resolution scan.',
        },
      }
    );
    check(
      'Scenario 9b: Admin requests resubmission (RESUBMISSION_REQUIRED)',
      reqResub.status === 200 &&
        reqResub.data?.verification?.status === 'RESUBMISSION_REQUIRED' &&
        reqResub.data?.verification?.resubmissionInstructions === 'Please upload a clearer portfolio PDF.'
    );

    const replaceDocRes = await apiMultipart(
      baseUrl,
      `/providers/verification/documents/${firstDocId}`,
      {
        method: 'PUT',
        token: freeToken,
        fields: { documentType: 'PORTFOLIO_WORK_SAMPLES', description: 'Updated HD Portfolio' },
        files: [
          {
            fieldName: 'file',
            fileName: 'portfolio_hd_v2.pdf',
            mimeType: 'application/pdf',
            buffer: SAMPLE_PDF_BUFFER,
          },
        ],
      }
    );
    if (replaceDocRes.status === 200) {
      const { data: newDocs } = await adminClient
        .from('verification_documents')
        .select('storage_path')
        .eq('provider_id', freeProviderId);
      (newDocs || []).forEach((d) => {
        if (!uploadedStoragePaths.includes(d.storage_path)) uploadedStoragePaths.push(d.storage_path);
      });
    }
    check('Scenario 10a: Provider replaces document during RESUBMISSION_REQUIRED', replaceDocRes.status === 200);

    const resubRes = await apiMultipart(baseUrl, '/providers/verification/resubmit', {
      token: freeToken,
      fields: { verificationType: 'FREELANCER' },
    });
    check(
      'Scenario 10b: Provider resubmits (RESUBMISSION_REQUIRED -> PENDING)',
      resubRes.status === 200 && resubRes.data?.verification?.status === 'PENDING'
    );

    // Scenario 8: Admin rejects verification -> Rejected requires explicit resubmit
    const missingReasonReject = await apiJson(
      baseUrl,
      `/admin/verifications/${freeProviderId}/reject`,
      { method: 'POST', token: adminToken, body: {} }
    );
    check('Scenario 8a: Reject without reason returns 400', missingReasonReject.status === 400);

    const rejectRes = await apiJson(baseUrl, `/admin/verifications/${freeProviderId}/reject`, {
      method: 'POST',
      token: adminToken,
      body: { rejectionReason: 'Insufficient portfolio samples.' },
    });
    check(
      'Scenario 8b: Admin rejects verification (REJECTED)',
      rejectRes.status === 200 &&
        rejectRes.data?.verification?.status === 'REJECTED' &&
        Boolean(rejectRes.data?.verification?.rejectedAt)
    );

    const nonExplicitSubmit = await apiMultipart(baseUrl, '/providers/verification/submit', {
      token: freeToken,
      fields: { verificationType: 'FREELANCER' },
    });
    check('Scenario 10c: Regular /submit blocked when REJECTED (403)', nonExplicitSubmit.status === 403);

    const explicitRejectResubmit = await apiMultipart(baseUrl, '/providers/verification/resubmit', {
      token: freeToken,
      fields: { verificationType: 'FREELANCER' },
    });
    check(
      'Scenario 10d: Explicit /resubmit transitions REJECTED -> PENDING',
      explicitRejectResubmit.status === 200 && explicitRejectResubmit.data?.verification?.status === 'PENDING'
    );

    // Verify audit logs recorded
    const finalAuditDetail = await apiJson(baseUrl, `/admin/verifications/${freeProviderId}`, {
      token: adminToken,
    });
    check(
      'Audit trail recorded all actions for provider',
      (finalAuditDetail.data?.verification?.auditLogs?.length || 0) >= 5
    );

    // Scenario 13: Existing auth & admin stats regression
    const statsRes = await apiJson(baseUrl, '/admin/dashboard/stats', { token: adminToken });
    const meRes = await apiJson(baseUrl, '/auth/me', { token: gstToken });
    check(
      'Scenario 13: Existing admin stats & auth/me endpoints preserved',
      statsRes.status === 200 &&
        typeof statsRes.data?.totalProviders === 'number' &&
        meRes.status === 200 &&
        meRes.data?.user?.role === 'provider'
    );

    return { skippedLiveDb: false };
  } finally {
    // Cleanup test records & uploaded private files
    if (uploadedStoragePaths.length > 0) {
      await adminClient.storage.from(VERIFICATION_BUCKET).remove(uploadedStoragePaths);
    }
    for (const pId of createdProviderIds) {
      await adminClient.from('provider_profiles').delete().eq('id', pId);
    }
    for (const uId of createdUserIds) {
      await adminClient.from('users').delete().eq('id', uId);
      await adminClient.auth.admin.deleteUser(uId).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  }
};

const main = async () => {
  runUnitTests();
  const liveResult = await runLiveE2ETests();

  console.log('\n================================================================');
  console.log(`Verification Tests Summary: ${passed} passed, ${failed} failed${liveResult?.skippedLiveDb ? ' (Live DB tests skipped: SQL migration pending)' : ''}`);
  console.log('================================================================\n');

  process.exit(failed > 0 ? 1 : 0);
};

main().catch((err) => {
  console.error('[Test Runner Fatal Error]', err);
  process.exit(1);
});
