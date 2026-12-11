import path from 'path';

export const VERIFICATION_TYPES = ['GST_REGISTERED', 'FREELANCER'];

export const VERIFICATION_STATUSES = [
  'NOT_SUBMITTED',
  'PENDING',
  'VERIFIED',
  'REJECTED',
  'RESUBMISSION_REQUIRED',
];

export const CANONICAL_DOCUMENT_TYPES = ['PAN', 'AADHAAR', 'PORTFOLIO', 'OTHER'];

const DOC_TYPE_INPUT_MAP = {
  PAN: 'PAN',
  PAN_CARD: 'PAN',
  AADHAAR: 'AADHAAR',
  AADHAAR_CARD: 'AADHAAR',
  PORTFOLIO: 'PORTFOLIO',
  PORTFOLIO_WORK_SAMPLES: 'PORTFOLIO',
  OTHER: 'OTHER',
  OTHER_SUPPORTING_DOCUMENTS: 'OTHER',
};

const DOC_TYPE_FRONTEND_MAP = {
  PAN: 'PAN_CARD',
  AADHAAR: 'AADHAAR_CARD',
  PORTFOLIO: 'PORTFOLIO_WORK_SAMPLES',
  OTHER: 'OTHER_SUPPORTING_DOCUMENTS',
};

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Validates standard 15-character Indian GSTIN format.
 */
export const validateGSTIN = (rawGstin) => {
  if (typeof rawGstin !== 'string') {
    return {
      valid: false,
      normalized: '',
      error: 'GSTIN number is required for GST-registered businesses.',
    };
  }

  const normalized = rawGstin.trim().toUpperCase().replace(/\s+/g, '');
  if (!normalized) {
    return {
      valid: false,
      normalized,
      error: 'GSTIN number is required for GST-registered businesses.',
    };
  }

  if (normalized.length !== 15) {
    return {
      valid: false,
      normalized,
      error: 'GSTIN must be exactly 15 alphanumeric characters (e.g. 32AAACL1234F1Z5).',
    };
  }

  if (!/^[0-9A-Z]{15}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'GSTIN must contain only uppercase letters and digits (no special characters).',
    };
  }

  if (!GSTIN_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Invalid GSTIN format. Expected 15-character GSTIN pattern (e.g. 27AAPFU0939F1ZV).',
    };
  }

  return { valid: true, normalized };
};

/**
 * Masks GSTIN for safe non-sensitive logging.
 */
export const maskGSTIN = (gstin) => {
  if (!gstin || typeof gstin !== 'string' || gstin.length < 6) return '***';
  return `${gstin.slice(0, 2)}***********${gstin.slice(-3)}`;
};

/**
 * Normalizes both DB enum ('PAN', 'AADHAAR', 'PORTFOLIO', 'OTHER') and
 * Frontend enum ('PAN_CARD', 'AADHAAR_CARD', 'PORTFOLIO_WORK_SAMPLES', 'OTHER_SUPPORTING_DOCUMENTS')
 * into canonical DB document_type.
 */
export const normalizeDocumentType = (rawType) => {
  if (!rawType || typeof rawType !== 'string') return null;
  const key = rawType.trim().toUpperCase();
  return DOC_TYPE_INPUT_MAP[key] || null;
};

/**
 * Converts canonical DB document_type to Frontend VerificationDocumentType.
 */
export const toFrontendDocumentType = (canonicalType) => {
  return DOC_TYPE_FRONTEND_MAP[canonicalType] || canonicalType;
};

/**
 * Sanitizes uploaded filename to prevent path traversal or special characters.
 */
export const sanitizeFileName = (originalName = 'document') => {
  const base = path.basename(String(originalName));
  const ext = path.extname(base).toLowerCase();
  const stem = path.basename(base, ext).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'doc';
  return `${stem}${ext}`;
};

/**
 * Strict Verification Workflow State Machine (Phase 3D).
 * Transitions:
 *   NOT_SUBMITTED -> PENDING (provider submit)
 *   RESUBMISSION_REQUIRED -> PENDING (provider submit / resubmit)
 *   REJECTED -> PENDING (ONLY through explicit resubmission process)
 *   PENDING -> VERIFIED | REJECTED | RESUBMISSION_REQUIRED (admin only)
 */
export const canTransitionVerificationStatus = (
  currentStatus,
  targetStatus,
  { isAdmin = false, isExplicitResubmission = false } = {}
) => {
  const from = (currentStatus || 'NOT_SUBMITTED').toUpperCase();
  const to = (targetStatus || '').toUpperCase();

  if (!VERIFICATION_STATUSES.includes(from) || !VERIFICATION_STATUSES.includes(to)) {
    return { allowed: false, reason: `Unsupported verification status transition (${from} -> ${to}).` };
  }

  if (isAdmin) {
    if (from === 'PENDING' && ['VERIFIED', 'REJECTED', 'RESUBMISSION_REQUIRED'].includes(to)) {
      return { allowed: true };
    }
    if (from === 'NOT_SUBMITTED') {
      return {
        allowed: false,
        reason: 'Cannot review verification before the provider submits verification details.',
      };
    }
    return {
      allowed: false,
      reason: `Admin transition from '${from}' to '${to}' is not permitted. Only PENDING submissions can be reviewed.`,
    };
  }

  // Provider transitions (providers can ONLY move to PENDING via submission/resubmission)
  if (to !== 'PENDING') {
    return {
      allowed: false,
      reason: 'Providers are not permitted to set verification status directly.',
    };
  }

  if (from === 'NOT_SUBMITTED' || from === 'RESUBMISSION_REQUIRED') {
    return { allowed: true };
  }

  if (from === 'REJECTED') {
    if (isExplicitResubmission) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: 'Rejected verifications can only return to PENDING through the explicit resubmission endpoint.',
    };
  }

  if (from === 'PENDING') {
    return {
      allowed: false,
      reason: 'Verification is already pending admin review.',
    };
  }

  if (from === 'VERIFIED') {
    return {
      allowed: false,
      reason: 'Provider verification is already verified.',
    };
  }

  return { allowed: false, reason: `Transition from '${from}' to '${to}' is not allowed.` };
};

/**
 * Formats a verification_documents DB row into the frontend-compatible VerificationDocument DTO.
 */
export const formatVerificationDocumentDTO = (doc, signedUrl = null) => {
  if (!doc) return null;
  return {
    id: doc.id,
    providerId: doc.provider_id,
    documentType: toFrontendDocumentType(doc.document_type),
    canonicalDocumentType: doc.document_type,
    document_type: doc.document_type,
    fileName: doc.file_name,
    fileType: doc.mime_type,
    mimeType: doc.mime_type,
    fileSize: Number(doc.file_size),
    description: doc.description || '',
    previewUrl: signedUrl || undefined,
    signedUrl: signedUrl || undefined,
    uploadedAt: doc.uploaded_at,
    isActive: doc.is_active !== false,
  };
};

/**
 * Formats a provider_verifications row into the frontend-compatible ProviderVerification DTO.
 * Never exposes internal adminRemarks to non-admins.
 */
export const formatProviderVerificationDTO = (
  verification,
  documents = [],
  {
    includeAdminRemarks = false,
    providerMeta = null,
    reviewerName = null,
  } = {}
) => {
  const status = verification?.verification_status || 'NOT_SUBMITTED';
  const rejectionReason =
    verification?.rejection_reason ||
    (status === 'RESUBMISSION_REQUIRED' ? verification?.resubmission_instructions : null) ||
    undefined;

  const dto = {
    id: verification?.id || null,
    providerId: verification?.provider_id || providerMeta?.providerId || null,
    providerName: providerMeta?.providerName || undefined,
    businessName: providerMeta?.businessName || undefined,
    category: providerMeta?.category || undefined,
    email: includeAdminRemarks ? providerMeta?.email || undefined : undefined,
    verificationType: verification?.verification_type || undefined,
    status,
    verificationStatus: status,
    gstin: verification?.gstin || undefined,
    gstReviewDetails:
      verification?.gst_review_details && Object.keys(verification.gst_review_details).length > 0
        ? verification.gst_review_details
        : undefined,
    documents: documents || [],
    submittedAt: verification?.submitted_at || undefined,
    reviewedAt: verification?.reviewed_at || undefined,
    verifiedAt: verification?.verified_at || undefined,
    rejectedAt: verification?.rejected_at || undefined,
    reviewedBy: reviewerName || verification?.reviewed_by || undefined,
    resubmissionInstructions: verification?.resubmission_instructions || undefined,
    rejectionReason,
    createdAt: verification?.created_at || undefined,
    updatedAt: verification?.updated_at || undefined,
  };

  if (includeAdminRemarks) {
    dto.adminRemarks = verification?.admin_review_notes || undefined;
    dto.adminReviewNotes = verification?.admin_review_notes || undefined;
  }

  return dto;
};

/**
 * Safe public projection for customer-facing Provider Details pages.
 * Deliberately excludes GSTIN, PAN/Aadhaar, document files, and admin remarks.
 */
export const formatPublicVerificationDTO = (verification) => {
  const status = verification?.verification_status || 'NOT_SUBMITTED';
  return {
    verificationType: verification?.verification_type || undefined,
    status,
    isVerified: status === 'VERIFIED',
  };
};
