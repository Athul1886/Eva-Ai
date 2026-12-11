import crypto from 'crypto';
import { getSupabaseAdmin, getSupabaseClient } from '../config/supabase.js';
import {
  VERIFICATION_BUCKET,
  validateFileMagicBytes,
} from '../middlewares/upload.middleware.js';
import {
  uploadPrivateFileToStorage,
  createSignedUrlForPrivateFile,
} from './storage.service.js';
import {
  VERIFICATION_TYPES,
  validateGSTIN,
  maskGSTIN,
  normalizeDocumentType,
  sanitizeFileName,
  canTransitionVerificationStatus,
  formatVerificationDocumentDTO,
  formatProviderVerificationDTO,
  formatPublicVerificationDTO,
} from '../utils/verification.utils.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIGNED_URL_TTL_SECONDS = 300; // 5 minutes short-lived URL

const getDbClient = () => getSupabaseAdmin() || getSupabaseClient();

/**
 * Resolves a provider_profiles record by either provider_profiles.id or users.id (user_id).
 */
export const resolveProviderProfile = async (dbClient, identifier) => {
  if (!identifier || !UUID_REGEX.test(String(identifier))) {
    return null;
  }

  const { data, error } = await dbClient
    .from('provider_profiles')
    .select(
      'id, user_id, business_name, city, approval_status, primary_category:categories(id, name, slug), user:users!user_id(id, full_name, email, phone)'
    )
    .or(`id.eq.${identifier},user_id.eq.${identifier}`)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (data) {
    return data;
  }

  // Fallback: allow passing provider_verifications.id directly
  const { data: verifRow } = await dbClient
    .from('provider_verifications')
    .select('provider_id')
    .eq('id', identifier)
    .maybeSingle();

  if (verifRow?.provider_id) {
    const { data: byVerif, error: byVerifErr } = await dbClient
      .from('provider_profiles')
      .select(
        'id, user_id, business_name, city, approval_status, primary_category:categories(id, name, slug), user:users!user_id(id, full_name, email, phone)'
      )
      .eq('id', verifRow.provider_id)
      .maybeSingle();

    if (byVerifErr) {
      throw byVerifErr;
    }
    return byVerif;
  }

  return null;
};

const extractProviderMeta = (provider) => {
  if (!provider) return null;
  return {
    providerId: provider.id,
    providerName: provider.user?.full_name || provider.business_name,
    businessName: provider.business_name,
    category: provider.primary_category?.name || undefined,
    email: provider.user?.email || undefined,
  };
};

/**
 * Generates short-lived signed URLs for active documents when authorized.
 */
const buildDocumentDTOs = async (docs = [], includeSignedUrls = false) => {
  const results = [];
  for (const doc of docs) {
    let signedUrl = null;
    if (includeSignedUrls && doc.storage_path) {
      try {
        const signed = await createSignedUrlForPrivateFile(
          VERIFICATION_BUCKET,
          doc.storage_path,
          SIGNED_URL_TTL_SECONDS
        );
        signedUrl = signed.signedUrl;
      } catch (err) {
        console.warn(`[VerificationService] Could not generate signed URL for doc ${doc.id}: ${err.message}`);
      }
    }
    results.push(formatVerificationDocumentDTO(doc, signedUrl));
  }
  return results;
};

/**
 * Records an immutable audit entry in verification_audit_logs.
 */
const recordAuditLog = async (
  dbClient,
  {
    verificationId,
    providerId,
    adminId = null,
    action,
    previousStatus = null,
    newStatus,
    reviewNotes = null,
    rejectionReason = null,
    resubmissionInstructions = null,
    metadata = {},
  }
) => {
  const { error } = await dbClient.from('verification_audit_logs').insert({
    verification_id: verificationId,
    provider_id: providerId,
    admin_id: adminId,
    action,
    previous_status: previousStatus,
    new_status: newStatus,
    review_notes: reviewNotes,
    rejection_reason: rejectionReason,
    resubmission_instructions: resubmissionInstructions,
    metadata,
  });

  if (error) {
    console.warn('[VerificationService] Failed to insert audit log:', error.message);
  }
};

/**
 * Parses per-file documentType & description arrays from multipart body.
 */
const parseUploadMetadata = (body = {}, filesCount = 0) => {
  let docTypes = [];
  let descriptions = [];

  if (body.documentsMeta) {
    try {
      const parsed =
        typeof body.documentsMeta === 'string' ? JSON.parse(body.documentsMeta) : body.documentsMeta;
      if (Array.isArray(parsed)) {
        docTypes = parsed.map((m) => m?.documentType || m?.document_type);
        descriptions = parsed.map((m) => m?.description || '');
      }
    } catch {
      const err = new Error('Invalid JSON format in documentsMeta field.');
      err.statusCode = 400;
      throw err;
    }
  }

  if (docTypes.length === 0 && body.documentTypes !== undefined) {
    if (typeof body.documentTypes === 'string') {
      const trimmed = body.documentTypes.trim();
      if (trimmed.startsWith('[')) {
        try {
          docTypes = JSON.parse(trimmed);
        } catch {
          const err = new Error('Invalid JSON array in documentTypes field.');
          err.statusCode = 400;
          throw err;
        }
      } else {
        docTypes = [trimmed];
      }
    } else if (Array.isArray(body.documentTypes)) {
      docTypes = body.documentTypes;
    }
  }

  if (descriptions.length === 0 && body.descriptions !== undefined) {
    if (typeof body.descriptions === 'string') {
      const trimmed = body.descriptions.trim();
      if (trimmed.startsWith('[')) {
        try {
          descriptions = JSON.parse(trimmed);
        } catch {
          descriptions = [trimmed];
        }
      } else {
        descriptions = [trimmed];
      }
    } else if (Array.isArray(body.descriptions)) {
      descriptions = body.descriptions;
    }
  }

  const fallbackType = body.documentType || body.document_type || 'PORTFOLIO';
  const fallbackDesc = body.description || '';

  const result = [];
  for (let i = 0; i < filesCount; i++) {
    const rawType = docTypes[i] || fallbackType;
    const canonicalType = normalizeDocumentType(rawType);
    if (!canonicalType) {
      const err = new Error(
        `Invalid documentType '${rawType}'. Allowed types: PAN, AADHAAR, PORTFOLIO, OTHER (or PAN_CARD, AADHAAR_CARD, PORTFOLIO_WORK_SAMPLES, OTHER_SUPPORTING_DOCUMENTS).`
      );
      err.statusCode = 400;
      throw err;
    }
    const desc =
      descriptions[i] !== undefined ? String(descriptions[i] || '').trim() : String(fallbackDesc || '').trim();
    result.push({
      documentType: canonicalType,
      description: desc || null,
    });
  }

  return result;
};

/**
 * Validates magic bytes and uploads files to private Supabase Storage bucket.
 */
const validateAndUploadDocuments = async (providerId, files = [], metadataList = []) => {
  const uploaded = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const meta = metadataList[i];

    if (!validateFileMagicBytes(file.buffer, file.mimetype)) {
      const err = new Error(
        `File "${file.originalname}" content does not match its declared MIME type (${file.mimetype}).`
      );
      err.statusCode = 400;
      throw err;
    }

    const safeName = sanitizeFileName(file.originalname);
    const storagePath = `providers/${providerId}/${crypto.randomUUID()}-${safeName}`;

    await uploadPrivateFileToStorage(VERIFICATION_BUCKET, storagePath, file.buffer, file.mimetype);

    uploaded.push({
      provider_id: providerId,
      document_type: meta.documentType,
      file_name: file.originalname,
      storage_path: storagePath,
      mime_type: file.mimetype,
      file_size: file.size,
      description: meta.description,
      is_active: true,
    });
  }

  return uploaded;
};

/**
 * Ensures providers cannot pass status/approval fields to self-approve or bypass review.
 */
const assertNoSelfStatusTampering = (body = {}) => {
  const forbiddenKeys = [
    'status',
    'verificationStatus',
    'verification_status',
    'verifiedAt',
    'verified_at',
    'reviewedBy',
    'reviewed_by',
    'adminRemarks',
    'adminReviewNotes',
    'admin_review_notes',
  ];
  for (const key of forbiddenKeys) {
    if (body[key] !== undefined && body[key] !== null && body[key] !== '') {
      const err = new Error(
        'Providers are not permitted to modify verification status or review fields.'
      );
      err.statusCode = 403;
      throw err;
    }
  }
};

/**
 * Provider: Get own verification record & active documents (with short-lived signed URLs).
 */
export const getMyVerification = async (userId) => {
  const dbClient = getDbClient();
  const provider = await resolveProviderProfile(dbClient, userId);

  if (!provider) {
    const err = new Error('Provider profile not found for this user account.');
    err.statusCode = 404;
    throw err;
  }

  const { data: verification, error: verErr } = await dbClient
    .from('provider_verifications')
    .select('*')
    .eq('provider_id', provider.id)
    .maybeSingle();

  if (verErr) {
    throw new Error('Failed to retrieve verification details: ' + verErr.message);
  }

  const { data: docs, error: docErr } = await dbClient
    .from('verification_documents')
    .select('*')
    .eq('provider_id', provider.id)
    .eq('is_active', true)
    .order('uploaded_at', { ascending: false });

  if (docErr) {
    throw new Error('Failed to retrieve verification documents: ' + docErr.message);
  }

  const formattedDocs = await buildDocumentDTOs(docs || [], true);

  return formatProviderVerificationDTO(verification, formattedDocs, {
    includeAdminRemarks: false,
    providerMeta: extractProviderMeta(provider),
  });
};

/**
 * Provider: Submit or Resubmit verification (GST_REGISTERED or FREELANCER).
 */
export const submitVerification = async (
  userId,
  body = {},
  files = [],
  { isExplicitResubmission = false } = {}
) => {
  assertNoSelfStatusTampering(body);

  const dbClient = getDbClient();
  const provider = await resolveProviderProfile(dbClient, userId);

  if (!provider) {
    const err = new Error('Provider profile not found for this user account.');
    err.statusCode = 404;
    throw err;
  }

  const verificationType = (body.verificationType || body.verification_type || '')
    .toString()
    .trim()
    .toUpperCase();

  if (!VERIFICATION_TYPES.includes(verificationType)) {
    const err = new Error(
      `Invalid verificationType. Must be one of: ${VERIFICATION_TYPES.join(', ')}`
    );
    err.statusCode = 400;
    throw err;
  }

  const { data: existingVerification } = await dbClient
    .from('provider_verifications')
    .select('*')
    .eq('provider_id', provider.id)
    .maybeSingle();

  const currentStatus = existingVerification?.verification_status || 'NOT_SUBMITTED';
  const explicitResubmitFlag =
    isExplicitResubmission ||
    body.isResubmission === true ||
    body.isResubmission === 'true';

  const transition = canTransitionVerificationStatus(currentStatus, 'PENDING', {
    isAdmin: false,
    isExplicitResubmission: explicitResubmitFlag,
  });

  if (!transition.allowed) {
    const err = new Error(transition.reason);
    err.statusCode = currentStatus === 'REJECTED' ? 403 : 409;
    throw err;
  }

  if (isExplicitResubmission && !['RESUBMISSION_REQUIRED', 'REJECTED'].includes(currentStatus)) {
    const err = new Error(
      `Resubmission is only applicable when status is RESUBMISSION_REQUIRED or REJECTED (current: ${currentStatus}).`
    );
    err.statusCode = 409;
    throw err;
  }

  const now = new Date().toISOString();

  if (verificationType === 'GST_REGISTERED') {
    const gstCheck = validateGSTIN(body.gstin || '');
    if (!gstCheck.valid) {
      const err = new Error(gstCheck.error);
      err.statusCode = 400;
      throw err;
    }

    const upsertPayload = {
      provider_id: provider.id,
      verification_type: 'GST_REGISTERED',
      gstin: gstCheck.normalized,
      verification_status: 'PENDING',
      submitted_at: now,
      verified_at: null,
      rejected_at: null,
      reviewed_at: null,
      reviewed_by: null,
      rejection_reason: null,
      resubmission_instructions: null,
    };

    const { data: saved, error: saveErr } = await dbClient
      .from('provider_verifications')
      .upsert(upsertPayload, { onConflict: 'provider_id' })
      .select('*')
      .single();

    if (saveErr) {
      throw new Error('Failed to save GST verification: ' + saveErr.message);
    }

    await recordAuditLog(dbClient, {
      verificationId: saved.id,
      providerId: provider.id,
      action:
        currentStatus === 'RESUBMISSION_REQUIRED' || currentStatus === 'REJECTED'
          ? 'RESUBMITTED'
          : 'SUBMITTED',
      previousStatus: currentStatus,
      newStatus: 'PENDING',
      metadata: {
        verificationType: 'GST_REGISTERED',
        maskedGstin: maskGSTIN(gstCheck.normalized),
      },
    });

    return formatProviderVerificationDTO(saved, [], {
      includeAdminRemarks: false,
      providerMeta: extractProviderMeta(provider),
    });
  }

  // FREELANCER path
  const fileMeta = files.length > 0 ? parseUploadMetadata(body, files.length) : [];

  // Optional replaceDocumentIds during resubmission
  let replaceIds = [];
  if (body.replaceDocumentIds) {
    try {
      replaceIds =
        typeof body.replaceDocumentIds === 'string'
          ? JSON.parse(body.replaceDocumentIds)
          : body.replaceDocumentIds;
      if (!Array.isArray(replaceIds)) replaceIds = [];
    } catch {
      replaceIds = [];
    }
  }

  // Check existing active docs (excluding ones being replaced)
  const { data: existingDocs } = await dbClient
    .from('verification_documents')
    .select('*')
    .eq('provider_id', provider.id)
    .eq('is_active', true);

  const remainingExistingDocs = (existingDocs || []).filter(
    (d) => !replaceIds.includes(d.id)
  );

  if (files.length === 0 && remainingExistingDocs.length === 0) {
    const err = new Error(
      'Please upload at least one supporting verification document (Portfolio, PAN, or Other Supporting Document).'
    );
    err.statusCode = 400;
    throw err;
  }

  // Validate and upload new files BEFORE mutating DB records
  const uploadedRecords =
    files.length > 0 ? await validateAndUploadDocuments(provider.id, files, fileMeta) : [];

  // Deactivate replaced documents (enforcing provider ownership)
  if (replaceIds.length > 0) {
    await dbClient
      .from('verification_documents')
      .update({ is_active: false })
      .eq('provider_id', provider.id)
      .in('id', replaceIds);
  }

  const { data: savedVerification, error: saveErr } = await dbClient
    .from('provider_verifications')
    .upsert(
      {
        provider_id: provider.id,
        verification_type: 'FREELANCER',
        gstin: null,
        verification_status: 'PENDING',
        submitted_at: now,
        verified_at: null,
        rejected_at: null,
        reviewed_at: null,
        reviewed_by: null,
        rejection_reason: null,
        resubmission_instructions: null,
      },
      { onConflict: 'provider_id' }
    )
    .select('*')
    .single();

  if (saveErr) {
    throw new Error('Failed to save freelancer verification: ' + saveErr.message);
  }

  if (uploadedRecords.length > 0) {
    const rowsToInsert = uploadedRecords.map((rec) => ({
      ...rec,
      verification_id: savedVerification.id,
    }));

    const { error: insertDocErr } = await dbClient
      .from('verification_documents')
      .insert(rowsToInsert);

    if (insertDocErr) {
      throw new Error('Failed to record uploaded verification documents: ' + insertDocErr.message);
    }
  } else if (remainingExistingDocs.length > 0) {
    // Link any previously drafted documents to this verification record
    await dbClient
      .from('verification_documents')
      .update({ verification_id: savedVerification.id })
      .eq('provider_id', provider.id)
      .eq('is_active', true)
      .is('verification_id', null);
  }

  await recordAuditLog(dbClient, {
    verificationId: savedVerification.id,
    providerId: provider.id,
    action:
      currentStatus === 'RESUBMISSION_REQUIRED' || currentStatus === 'REJECTED'
        ? 'RESUBMITTED'
        : 'SUBMITTED',
    previousStatus: currentStatus,
    newStatus: 'PENDING',
    metadata: {
      verificationType: 'FREELANCER',
      uploadedCount: uploadedRecords.length,
      replacedCount: replaceIds.length,
    },
  });

  const { data: activeDocs } = await dbClient
    .from('verification_documents')
    .select('*')
    .eq('provider_id', provider.id)
    .eq('is_active', true)
    .order('uploaded_at', { ascending: false });

  const formattedDocs = await buildDocumentDTOs(activeDocs || [], true);

  return formatProviderVerificationDTO(savedVerification, formattedDocs, {
    includeAdminRemarks: false,
    providerMeta: extractProviderMeta(provider),
  });
};

/**
 * Provider: Upload additional supporting documents.
 */
export const uploadVerificationDocuments = async (userId, files = [], body = {}) => {
  assertNoSelfStatusTampering(body);

  if (!files || files.length === 0) {
    const err = new Error('Please attach at least one document file (PDF, JPG, JPEG, or PNG).');
    err.statusCode = 400;
    throw err;
  }

  const dbClient = getDbClient();
  const provider = await resolveProviderProfile(dbClient, userId);
  if (!provider) {
    const err = new Error('Provider profile not found for this user account.');
    err.statusCode = 404;
    throw err;
  }

  let { data: verification } = await dbClient
    .from('provider_verifications')
    .select('*')
    .eq('provider_id', provider.id)
    .maybeSingle();

  if (verification?.verification_status === 'VERIFIED') {
    const err = new Error('Cannot upload documents after verification has already been approved.');
    err.statusCode = 409;
    throw err;
  }

  if (verification?.verification_status === 'REJECTED') {
    const err = new Error(
      'Verification is rejected. Use the resubmission endpoint to upload updated documents.'
    );
    err.statusCode = 403;
    throw err;
  }

  if (verification && verification.verification_type === 'GST_REGISTERED') {
    const err = new Error(
      'Supporting documents are only applicable for Freelancer verification.'
    );
    err.statusCode = 400;
    throw err;
  }

  if (!verification) {
    const { data: draft, error: draftErr } = await dbClient
      .from('provider_verifications')
      .insert({
        provider_id: provider.id,
        verification_type: 'FREELANCER',
        verification_status: 'NOT_SUBMITTED',
      })
      .select('*')
      .single();

    if (draftErr) {
      throw new Error('Failed to initialize verification draft: ' + draftErr.message);
    }
    verification = draft;
  }

  const fileMeta = parseUploadMetadata(body, files.length);
  const uploadedRecords = await validateAndUploadDocuments(provider.id, files, fileMeta);
  const rowsToInsert = uploadedRecords.map((rec) => ({
    ...rec,
    verification_id: verification.id,
  }));

  const { data: insertedDocs, error: insertErr } = await dbClient
    .from('verification_documents')
    .insert(rowsToInsert)
    .select('*');

  if (insertErr) {
    throw new Error('Failed to save uploaded documents: ' + insertErr.message);
  }

  await recordAuditLog(dbClient, {
    verificationId: verification.id,
    providerId: provider.id,
    action: 'DOCUMENT_UPLOADED',
    previousStatus: verification.verification_status,
    newStatus: verification.verification_status,
    metadata: { count: insertedDocs.length },
  });

  return buildDocumentDTOs(insertedDocs || [], true);
};

/**
 * Provider: Replace an existing document (e.g. when resubmission is required).
 */
export const replaceVerificationDocument = async (userId, docId, file, body = {}) => {
  assertNoSelfStatusTampering(body);

  if (!UUID_REGEX.test(String(docId))) {
    const err = new Error('Invalid document ID format.');
    err.statusCode = 400;
    throw err;
  }

  if (!file) {
    const err = new Error('A replacement file is required.');
    err.statusCode = 400;
    throw err;
  }

  const dbClient = getDbClient();
  const provider = await resolveProviderProfile(dbClient, userId);
  if (!provider) {
    const err = new Error('Provider profile not found for this user account.');
    err.statusCode = 404;
    throw err;
  }

  const { data: existingDoc, error: docErr } = await dbClient
    .from('verification_documents')
    .select('*')
    .eq('id', docId)
    .maybeSingle();

  if (docErr || !existingDoc) {
    const err = new Error('Verification document not found.');
    err.statusCode = 404;
    throw err;
  }

  if (existingDoc.provider_id !== provider.id) {
    const err = new Error('Forbidden: You do not have permission to replace this document.');
    err.statusCode = 403;
    throw err;
  }

  const { data: verification } = await dbClient
    .from('provider_verifications')
    .select('*')
    .eq('provider_id', provider.id)
    .maybeSingle();

  if (verification?.verification_status === 'VERIFIED') {
    const err = new Error('Cannot replace documents after verification is already approved.');
    err.statusCode = 409;
    throw err;
  }

  const rawDocType = body.documentType || body.document_type || existingDoc.document_type;
  const canonicalType = normalizeDocumentType(rawDocType);
  if (!canonicalType) {
    const err = new Error(`Invalid documentType '${rawDocType}'.`);
    err.statusCode = 400;
    throw err;
  }

  const description =
    body.description !== undefined
      ? String(body.description || '').trim() || null
      : existingDoc.description;

  const [uploadedRecord] = await validateAndUploadDocuments(provider.id, [file], [
    { documentType: canonicalType, description },
  ]);

  // Deactivate old document record and insert replacement
  await dbClient
    .from('verification_documents')
    .update({ is_active: false })
    .eq('id', existingDoc.id);

  const { data: newDoc, error: insertErr } = await dbClient
    .from('verification_documents')
    .insert({
      ...uploadedRecord,
      verification_id: existingDoc.verification_id || verification?.id || null,
    })
    .select('*')
    .single();

  if (insertErr) {
    throw new Error('Failed to save replacement document: ' + insertErr.message);
  }

  if (verification) {
    await recordAuditLog(dbClient, {
      verificationId: verification.id,
      providerId: provider.id,
      action: 'DOCUMENT_REPLACED',
      previousStatus: verification.verification_status,
      newStatus: verification.verification_status,
      metadata: {
        replacedDocumentId: existingDoc.id,
        newDocumentId: newDoc.id,
      },
    });
  }

  const [formatted] = await buildDocumentDTOs([newDoc], true);
  return formatted;
};

/**
 * Provider: Deactivate/remove an uploaded document before verification is finalized.
 */
export const deleteVerificationDocument = async (userId, docId) => {
  if (!UUID_REGEX.test(String(docId))) {
    const err = new Error('Invalid document ID format.');
    err.statusCode = 400;
    throw err;
  }

  const dbClient = getDbClient();
  const provider = await resolveProviderProfile(dbClient, userId);
  if (!provider) {
    const err = new Error('Provider profile not found for this user account.');
    err.statusCode = 404;
    throw err;
  }

  const { data: existingDoc } = await dbClient
    .from('verification_documents')
    .select('*')
    .eq('id', docId)
    .maybeSingle();

  if (!existingDoc || !existingDoc.is_active) {
    const err = new Error('Verification document not found.');
    err.statusCode = 404;
    throw err;
  }

  if (existingDoc.provider_id !== provider.id) {
    const err = new Error('Forbidden: You do not have permission to delete this document.');
    err.statusCode = 403;
    throw err;
  }

  const { data: verification } = await dbClient
    .from('provider_verifications')
    .select('*')
    .eq('provider_id', provider.id)
    .maybeSingle();

  if (verification?.verification_status === 'VERIFIED') {
    const err = new Error('Cannot remove documents after verification is already approved.');
    err.statusCode = 409;
    throw err;
  }

  await dbClient
    .from('verification_documents')
    .update({ is_active: false })
    .eq('id', existingDoc.id);

  if (verification) {
    await recordAuditLog(dbClient, {
      verificationId: verification.id,
      providerId: provider.id,
      action: 'DOCUMENT_REMOVED',
      previousStatus: verification.verification_status,
      newStatus: verification.verification_status,
      metadata: { removedDocumentId: existingDoc.id },
    });
  }

  return { success: true, message: 'Verification document removed successfully.' };
};

/**
 * Provider: Generate short-lived signed URL for own document.
 */
export const getProviderDocumentSignedUrl = async (userId, docId) => {
  if (!UUID_REGEX.test(String(docId))) {
    const err = new Error('Invalid document ID format.');
    err.statusCode = 400;
    throw err;
  }

  const dbClient = getDbClient();
  const provider = await resolveProviderProfile(dbClient, userId);
  if (!provider) {
    const err = new Error('Provider profile not found for this user account.');
    err.statusCode = 404;
    throw err;
  }

  const { data: doc } = await dbClient
    .from('verification_documents')
    .select('*')
    .eq('id', docId)
    .maybeSingle();

  if (!doc || !doc.is_active) {
    const err = new Error('Verification document not found.');
    err.statusCode = 404;
    throw err;
  }

  if (doc.provider_id !== provider.id) {
    const err = new Error('Forbidden: You are not authorized to access another provider’s document.');
    err.statusCode = 403;
    throw err;
  }

  const signed = await createSignedUrlForPrivateFile(
    VERIFICATION_BUCKET,
    doc.storage_path,
    SIGNED_URL_TTL_SECONDS
  );

  return {
    documentId: doc.id,
    fileName: doc.file_name,
    mimeType: doc.mime_type,
    signedUrl: signed.signedUrl,
    expiresIn: signed.expiresIn,
  };
};

/**
 * Public: Safe verification status projection (no GSTIN, no documents, no admin notes).
 */
export const getPublicVerificationStatus = async (providerIdOrUserId) => {
  const dbClient = getDbClient();
  const provider = await resolveProviderProfile(dbClient, providerIdOrUserId);
  if (!provider) {
    const err = new Error('Provider not found.');
    err.statusCode = 404;
    throw err;
  }

  const { data: verification } = await dbClient
    .from('provider_verifications')
    .select('verification_type, verification_status')
    .eq('provider_id', provider.id)
    .maybeSingle();

  return formatPublicVerificationDTO(verification);
};

// ==============================================================================
// ADMIN VERIFICATION SERVICES
// ==============================================================================

/**
 * Admin: List all verification requests with filters and counts.
 */
export const adminListVerifications = async ({
  status = 'ALL',
  type = 'ALL',
  verificationType,
  search = '',
  page = 1,
  limit = 100,
} = {}) => {
  const dbClient = getDbClient();

  const { data: verifications, error } = await dbClient
    .from('provider_verifications')
    .select(
      '*, provider:provider_profiles!provider_id(id, user_id, business_name, city, approval_status, primary_category:categories(id, name, slug), user:users!user_id(id, full_name, email))'
    )
    .order('submitted_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error('Failed to retrieve verification requests: ' + error.message);
  }

  const rows = verifications || [];
  const providerIds = rows.map((r) => r.provider_id);

  // Batch fetch active document metadata (no signed URLs in bulk list)
  const docsMap = new Map();
  if (providerIds.length > 0) {
    const { data: allDocs } = await dbClient
      .from('verification_documents')
      .select('*')
      .in('provider_id', providerIds)
      .eq('is_active', true)
      .order('uploaded_at', { ascending: false });

    (allDocs || []).forEach((doc) => {
      if (!docsMap.has(doc.provider_id)) docsMap.set(doc.provider_id, []);
      docsMap.get(doc.provider_id).push(formatVerificationDocumentDTO(doc, null));
    });
  }

  // Batch fetch reviewer names
  const reviewerIds = [...new Set(rows.map((r) => r.reviewed_by).filter(Boolean))];
  const reviewerMap = new Map();
  if (reviewerIds.length > 0) {
    const { data: reviewers } = await dbClient
      .from('users')
      .select('id, full_name')
      .in('id', reviewerIds);
    (reviewers || []).forEach((u) => reviewerMap.set(u.id, u.full_name));
  }

  const allDTOs = rows.map((row) =>
    formatProviderVerificationDTO(row, docsMap.get(row.provider_id) || [], {
      includeAdminRemarks: true,
      providerMeta: extractProviderMeta(row.provider),
      reviewerName: row.reviewed_by ? reviewerMap.get(row.reviewed_by) || row.reviewed_by : null,
    })
  );

  const counts = {
    ALL: allDTOs.length,
    GST_REGISTERED: allDTOs.filter((r) => r.verificationType === 'GST_REGISTERED').length,
    FREELANCER: allDTOs.filter((r) => r.verificationType === 'FREELANCER').length,
    PENDING: allDTOs.filter((r) => r.status === 'PENDING').length,
    VERIFIED: allDTOs.filter((r) => r.status === 'VERIFIED').length,
    REJECTED: allDTOs.filter((r) => r.status === 'REJECTED').length,
    RESUBMISSION_REQUIRED: allDTOs.filter((r) => r.status === 'RESUBMISSION_REQUIRED').length,
    NOT_SUBMITTED: allDTOs.filter((r) => r.status === 'NOT_SUBMITTED').length,
  };

  const normalizedStatus = (status || 'ALL').toString().trim().toUpperCase();
  const normalizedType = (verificationType || type || 'ALL').toString().trim().toUpperCase();
  const q = (search || '').toString().trim().toLowerCase();

  const filtered = allDTOs.filter((item) => {
    if (normalizedStatus !== 'ALL' && item.status !== normalizedStatus) {
      return false;
    }
    if (normalizedType !== 'ALL' && item.verificationType !== normalizedType) {
      return false;
    }
    if (q) {
      const matchName = (item.providerName || '').toLowerCase().includes(q);
      const matchBiz = (item.businessName || '').toLowerCase().includes(q);
      const matchEmail = (item.email || '').toLowerCase().includes(q);
      const matchGstin = (item.gstin || '').toLowerCase().includes(q);
      if (!matchName && !matchBiz && !matchEmail && !matchGstin) {
        return false;
      }
    }
    return true;
  });

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(500, Math.max(1, parseInt(limit, 10) || 100));
  const offset = (pageNum - 1) * limitNum;
  const paginated = filtered.slice(offset, offset + limitNum);

  return {
    total: filtered.length,
    page: pageNum,
    limit: limitNum,
    totalPages: Math.ceil(filtered.length / limitNum),
    counts,
    verifications: paginated,
  };
};

/**
 * Admin: Get detailed verification record for a provider, including signed URLs and audit trail.
 */
export const adminGetVerificationDetails = async (providerIdOrUserId) => {
  const dbClient = getDbClient();
  const provider = await resolveProviderProfile(dbClient, providerIdOrUserId);

  if (!provider) {
    const err = new Error('Provider not found.');
    err.statusCode = 404;
    throw err;
  }

  const { data: verification, error: verErr } = await dbClient
    .from('provider_verifications')
    .select('*')
    .eq('provider_id', provider.id)
    .maybeSingle();

  if (verErr) {
    throw new Error('Failed to retrieve verification details: ' + verErr.message);
  }

  const { data: docs } = await dbClient
    .from('verification_documents')
    .select('*')
    .eq('provider_id', provider.id)
    .eq('is_active', true)
    .order('uploaded_at', { ascending: false });

  const formattedDocs = await buildDocumentDTOs(docs || [], true);

  let reviewerName = null;
  if (verification?.reviewed_by) {
    const { data: reviewer } = await dbClient
      .from('users')
      .select('full_name')
      .eq('id', verification.reviewed_by)
      .maybeSingle();
    reviewerName = reviewer?.full_name || verification.reviewed_by;
  }

  const { data: auditLogs } = await dbClient
    .from('verification_audit_logs')
    .select('id, admin_id, action, previous_status, new_status, review_notes, rejection_reason, resubmission_instructions, metadata, created_at')
    .eq('provider_id', provider.id)
    .order('created_at', { ascending: false });

  const dto = formatProviderVerificationDTO(verification, formattedDocs, {
    includeAdminRemarks: true,
    providerMeta: extractProviderMeta(provider),
    reviewerName,
  });

  return {
    ...dto,
    auditLogs: (auditLogs || []).map((log) => ({
      id: log.id,
      adminId: log.admin_id,
      action: log.action,
      previousStatus: log.previous_status,
      newStatus: log.new_status,
      reviewNotes: log.review_notes,
      rejectionReason: log.rejection_reason,
      resubmissionInstructions: log.resubmission_instructions,
      metadata: log.metadata,
      createdAt: log.created_at,
    })),
  };
};

/**
 * Admin: Generate a short-lived signed URL for viewing a provider's private verification document.
 */
export const adminGetDocumentSignedUrl = async (providerIdOrUserId, docId) => {
  if (!UUID_REGEX.test(String(docId))) {
    const err = new Error('Invalid document ID format.');
    err.statusCode = 400;
    throw err;
  }

  const dbClient = getDbClient();
  const provider = await resolveProviderProfile(dbClient, providerIdOrUserId);
  if (!provider) {
    const err = new Error('Provider not found.');
    err.statusCode = 404;
    throw err;
  }

  const { data: doc } = await dbClient
    .from('verification_documents')
    .select('*')
    .eq('id', docId)
    .eq('provider_id', provider.id)
    .maybeSingle();

  if (!doc) {
    const err = new Error('Verification document not found for this provider.');
    err.statusCode = 404;
    throw err;
  }

  const signed = await createSignedUrlForPrivateFile(
    VERIFICATION_BUCKET,
    doc.storage_path,
    SIGNED_URL_TTL_SECONDS
  );

  return {
    documentId: doc.id,
    providerId: provider.id,
    fileName: doc.file_name,
    mimeType: doc.mime_type,
    signedUrl: signed.signedUrl,
    expiresIn: signed.expiresIn,
  };
};

/**
 * Admin: Perform verification review (VERIFIED, REJECTED, RESUBMISSION_REQUIRED).
 * Records Admin ID, action, review notes, rejection reason/instructions, and timestamp.
 */
export const adminReviewVerification = async (providerIdOrUserId, adminUserId, input = {}) => {
  const dbClient = getDbClient();
  const provider = await resolveProviderProfile(dbClient, providerIdOrUserId);

  if (!provider) {
    const err = new Error('Provider not found.');
    err.statusCode = 404;
    throw err;
  }

  const { data: verification, error: verErr } = await dbClient
    .from('provider_verifications')
    .select('*')
    .eq('provider_id', provider.id)
    .maybeSingle();

  if (verErr) {
    throw new Error('Failed to load verification record: ' + verErr.message);
  }

  if (!verification) {
    const err = new Error('Provider has not submitted verification details yet.');
    err.statusCode = 400;
    throw err;
  }

  const targetStatus = (input.status || input.action || '').toString().trim().toUpperCase();
  const transition = canTransitionVerificationStatus(
    verification.verification_status,
    targetStatus,
    { isAdmin: true }
  );

  if (!transition.allowed) {
    const err = new Error(transition.reason);
    err.statusCode = verification.verification_status === 'NOT_SUBMITTED' ? 400 : 409;
    throw err;
  }

  const reviewNotes =
    (input.adminRemarks ?? input.adminReviewNotes ?? input.reviewNotes ?? '').toString().trim() ||
    null;
  const rawRejectionReason = (input.rejectionReason ?? input.reason ?? '').toString().trim();
  const rawResubmissionInstructions = (
    input.resubmissionInstructions ??
    input.instructions ??
    rawRejectionReason
  )
    .toString()
    .trim();

  if (targetStatus === 'REJECTED' && !rawRejectionReason) {
    const err = new Error('A rejection reason is required when rejecting provider verification.');
    err.statusCode = 400;
    throw err;
  }

  if (targetStatus === 'RESUBMISSION_REQUIRED' && !rawResubmissionInstructions) {
    const err = new Error(
      'Resubmission instructions are required when requesting document resubmission.'
    );
    err.statusCode = 400;
    throw err;
  }

  const now = new Date().toISOString();
  const updatePayload = {
    verification_status: targetStatus,
    reviewed_by: adminUserId,
    reviewed_at: now,
    admin_review_notes:
      reviewNotes ||
      (targetStatus === 'VERIFIED' ? 'Manually reviewed and verified by admin.' : null),
  };

  if (targetStatus === 'VERIFIED') {
    updatePayload.verified_at = now;
    updatePayload.rejected_at = null;
    updatePayload.rejection_reason = null;
    updatePayload.resubmission_instructions = null;
  } else if (targetStatus === 'REJECTED') {
    updatePayload.rejected_at = now;
    updatePayload.verified_at = null;
    updatePayload.rejection_reason = rawRejectionReason;
    updatePayload.resubmission_instructions = null;
  } else if (targetStatus === 'RESUBMISSION_REQUIRED') {
    updatePayload.verified_at = null;
    updatePayload.rejected_at = null;
    updatePayload.rejection_reason = null;
    updatePayload.resubmission_instructions = rawResubmissionInstructions;
  }

  // Persist manual ClearTax GST review details if provided for GST_REGISTERED providers
  if (verification.verification_type === 'GST_REGISTERED' && input.gstReviewDetails) {
    const g = input.gstReviewDetails;
    updatePayload.gst_review_details = {
      legalBusinessName: String(g.legalBusinessName || '').trim(),
      tradeName: String(g.tradeName || '').trim(),
      gstinStatus: String(g.gstinStatus || '').trim(),
      registrationDate: String(g.registrationDate || '').trim(),
      taxpayerType: String(g.taxpayerType || '').trim(),
      businessConstitution: String(g.businessConstitution || '').trim(),
      registeredAddress: String(g.registeredAddress || '').trim(),
    };
  }

  const { data: updated, error: updateErr } = await dbClient
    .from('provider_verifications')
    .update(updatePayload)
    .eq('id', verification.id)
    .select('*')
    .single();

  if (updateErr) {
    throw new Error('Failed to update verification review status: ' + updateErr.message);
  }

  await recordAuditLog(dbClient, {
    verificationId: updated.id,
    providerId: provider.id,
    adminId: adminUserId,
    action: targetStatus,
    previousStatus: verification.verification_status,
    newStatus: targetStatus,
    reviewNotes: updatePayload.admin_review_notes,
    rejectionReason: updatePayload.rejection_reason,
    resubmissionInstructions: updatePayload.resubmission_instructions,
    metadata: {
      verificationType: updated.verification_type,
      hasGstReviewDetails: Boolean(
        updated.gst_review_details && Object.keys(updated.gst_review_details).length > 0
      ),
    },
  });

  const { data: docs } = await dbClient
    .from('verification_documents')
    .select('*')
    .eq('provider_id', provider.id)
    .eq('is_active', true)
    .order('uploaded_at', { ascending: false });

  const formattedDocs = await buildDocumentDTOs(docs || [], true);

  let reviewerName = null;
  if (adminUserId) {
    const { data: reviewer } = await dbClient
      .from('users')
      .select('full_name')
      .eq('id', adminUserId)
      .maybeSingle();
    reviewerName = reviewer?.full_name || adminUserId;
  }

  return formatProviderVerificationDTO(updated, formattedDocs, {
    includeAdminRemarks: true,
    providerMeta: extractProviderMeta(provider),
    reviewerName,
  });
};
