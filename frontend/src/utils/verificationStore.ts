import {
  GSTReviewDetails,
  ProviderVerification,
  PublicProviderVerification,
  VerificationAuditLog,
  VerificationDocument,
  VerificationDocumentType,
  VerificationStatus,
  VerificationType,
} from '../types/verification';

export const CLEARTAX_GST_SEARCH_URL = 'https://cleartax.in/gst-number-search/';

export const VERIFICATION_EVENT_NAME = 'eva_ai_verification_updated';

export const DOCUMENT_TYPE_OPTIONS: {
  value: VerificationDocumentType;
  label: string;
  badge: string;
  helper: string;
  isOptionalSensitive?: boolean;
}[] = [
  {
    value: 'PORTFOLIO_WORK_SAMPLES',
    label: 'Portfolio / Work Samples',
    badge: 'Portfolio',
    helper: 'Event brochures, work showcase PDF, client testimonials, or sample images.',
  },
  {
    value: 'PAN_CARD',
    label: 'PAN Card',
    badge: 'PAN Card',
    helper: 'Individual/proprietor PAN document (for identity review by authorized admins only).',
  },
  {
    value: 'AADHAAR_CARD',
    label: 'Aadhaar Card (Optional)',
    badge: 'Aadhaar (Optional)',
    helper: 'Optional — avoid uploading Aadhaar unless genuinely necessary. Visible only to authorized admins.',
    isOptionalSensitive: true,
  },
  {
    value: 'OTHER_SUPPORTING_DOCUMENTS',
    label: 'Other Supporting Documents',
    badge: 'Supporting Doc',
    helper: 'Studio lease, trade certificate, MSME/Udyam registration, or vendor recommendation.',
  },
];

export const ACCEPTED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
];

export const ACCEPTED_DOCUMENT_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'];

export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Validates standard 15-character Indian GSTIN alphanumeric format.
 */
export function validateGSTIN(rawGstin: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = rawGstin.trim().toUpperCase().replace(/\s+/g, '');
  if (!normalized) {
    return { valid: false, normalized, error: 'GSTIN number is required for GST-registered businesses.' };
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
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Invalid GSTIN format. Expected 15-character GSTIN pattern (e.g. 27AAPFU0939F1ZV).',
    };
  }
  return { valid: true, normalized };
}

export function isAcceptedDocumentFile(file: File): { valid: boolean; error?: string } {
  const nameLower = file.name.toLowerCase();
  const hasValidExt = ACCEPTED_DOCUMENT_EXTENSIONS.some((ext) => nameLower.endsWith(ext));
  const mimeLower = (file.type || '').toLowerCase();
  const hasValidMime = !mimeLower || ACCEPTED_DOCUMENT_MIME_TYPES.includes(mimeLower);

  if (!hasValidExt || !hasValidMime) {
    return {
      valid: false,
      error: `"${file.name}" is not a supported format. Allowed formats: PDF, JPG, JPEG, PNG.`,
    };
  }
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return {
      valid: false,
      error: `"${file.name}" exceeds the 10 MB maximum file size limit.`,
    };
  }
  return { valid: true };
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getDocumentTypeLabel(docType: VerificationDocumentType): string {
  return DOCUMENT_TYPE_OPTIONS.find((opt) => opt.value === docType)?.label || docType;
}

export function getVerificationTypeLabel(type?: VerificationType | null): string {
  if (type === 'GST_REGISTERED') return 'GST Registered';
  if (type === 'FREELANCER') return 'Freelancer / Individual';
  return 'Not Specified';
}

export function getVerificationStatusLabel(status: VerificationStatus): string {
  switch (status) {
    case 'VERIFIED':
      return 'Verified';
    case 'PENDING':
      return 'Pending Review';
    case 'REJECTED':
      return 'Rejected';
    case 'RESUBMISSION_REQUIRED':
      return 'Resubmission Required';
    case 'NOT_SUBMITTED':
    default:
      return 'Not Submitted';
  }
}

export const EMPTY_GST_REVIEW_DETAILS: GSTReviewDetails = {
  legalBusinessName: '',
  tradeName: '',
  gstinStatus: '',
  registrationDate: '',
  taxpayerType: '',
  businessConstitution: '',
  registeredAddress: '',
};

export function emitVerificationUpdate(providerId?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(VERIFICATION_EVENT_NAME, {
        detail: { providerId },
      })
    );
  }
}

function normalizeDocumentType(rawType: any): VerificationDocumentType {
  const upper = String(rawType || '').trim().toUpperCase();
  switch (upper) {
    case 'PAN':
    case 'PAN_CARD':
      return 'PAN_CARD';
    case 'AADHAAR':
    case 'AADHAAR_CARD':
      return 'AADHAAR_CARD';
    case 'PORTFOLIO':
    case 'PORTFOLIO_WORK_SAMPLES':
      return 'PORTFOLIO_WORK_SAMPLES';
    case 'OTHER':
    case 'OTHER_SUPPORTING_DOCUMENTS':
    default:
      return 'OTHER_SUPPORTING_DOCUMENTS';
  }
}

function normalizeVerificationStatus(rawStatus: any): VerificationStatus {
  const upper = String(rawStatus || '').trim().toUpperCase();
  if (
    upper === 'NOT_SUBMITTED' ||
    upper === 'PENDING' ||
    upper === 'VERIFIED' ||
    upper === 'REJECTED' ||
    upper === 'RESUBMISSION_REQUIRED'
  ) {
    return upper;
  }
  return 'NOT_SUBMITTED';
}

function normalizeVerificationType(rawType: any): VerificationType | null {
  const upper = String(rawType || '').trim().toUpperCase();
  if (upper === 'GST_REGISTERED' || upper === 'GST') return 'GST_REGISTERED';
  if (upper === 'FREELANCER' || upper === 'INDIVIDUAL') return 'FREELANCER';
  return null;
}

export function normalizeBackendVerificationDocument(raw: any): VerificationDocument {
  const signedUrl = raw?.signedUrl || raw?.signed_url || raw?.previewUrl || raw?.preview_url || raw?.url;
  return {
    id: String(raw?.id || raw?._id || raw?.documentId || ''),
    providerId: raw?.providerId || raw?.provider_id,
    documentType: normalizeDocumentType(
      raw?.documentType || raw?.canonicalDocumentType || raw?.document_type
    ),
    canonicalDocumentType: raw?.canonicalDocumentType || raw?.document_type,
    fileName: raw?.fileName || raw?.file_name || raw?.name || 'Verification Document',
    fileType: raw?.fileType || raw?.mimeType || raw?.mime_type || 'application/octet-stream',
    fileSize: Number(raw?.fileSize ?? raw?.file_size ?? 0),
    description: raw?.description || '',
    previewUrl: signedUrl,
    signedUrl,
    uploadedAt: raw?.uploadedAt || raw?.uploaded_at || raw?.createdAt || raw?.created_at,
    isActive: raw?.isActive !== undefined ? Boolean(raw.isActive) : true,
  };
}

export function normalizeGSTReviewDetails(raw: any): GSTReviewDetails | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const details: GSTReviewDetails = {
    legalBusinessName: raw.legalBusinessName || raw.legal_business_name || '',
    tradeName: raw.tradeName || raw.trade_name || '',
    gstinStatus: raw.gstinStatus || raw.gstin_status || '',
    registrationDate: raw.registrationDate || raw.registration_date || '',
    taxpayerType: raw.taxpayerType || raw.taxpayer_type || '',
    businessConstitution: raw.businessConstitution || raw.business_constitution || '',
    registeredAddress: raw.registeredAddress || raw.registered_address || '',
  };
  const hasAnyValue = Object.values(details).some((v) => typeof v === 'string' && v.trim().length > 0);
  return hasAnyValue ? details : undefined;
}

export function normalizeBackendVerification(rawInput: any): ProviderVerification | null {
  if (!rawInput || typeof rawInput !== 'object') return null;

  const raw =
    rawInput.verification && typeof rawInput.verification === 'object'
      ? rawInput.verification
      : rawInput.data?.verification && typeof rawInput.data.verification === 'object'
      ? rawInput.data.verification
      : rawInput.data &&
        typeof rawInput.data === 'object' &&
        ('status' in rawInput.data ||
          'verificationStatus' in rawInput.data ||
          'verificationType' in rawInput.data)
      ? rawInput.data
      : rawInput;

  if (!raw || typeof raw !== 'object') return null;

  const status = normalizeVerificationStatus(
    raw.status ?? raw.verificationStatus ?? raw.verification_status
  );
  const verificationType = normalizeVerificationType(
    raw.verificationType ?? raw.verification_type
  );

  const rawDocs = Array.isArray(raw.documents)
    ? raw.documents
    : Array.isArray(raw.verificationDocuments)
    ? raw.verificationDocuments
    : Array.isArray(raw.verification_documents)
    ? raw.verification_documents
    : [];

  const rawAuditLogs = Array.isArray(raw.auditLogs)
    ? raw.auditLogs
    : Array.isArray(raw.audit_logs)
    ? raw.audit_logs
    : undefined;

  const auditLogs: VerificationAuditLog[] | undefined = rawAuditLogs?.map((log: any) => ({
    id: String(log?.id || ''),
    adminId: log?.adminId ?? log?.admin_id ?? null,
    action: String(log?.action || ''),
    previousStatus: log?.previousStatus ? normalizeVerificationStatus(log.previousStatus) : undefined,
    newStatus: log?.newStatus ? normalizeVerificationStatus(log.newStatus) : undefined,
    reviewNotes: log?.reviewNotes ?? log?.review_notes ?? null,
    rejectionReason: log?.rejectionReason ?? log?.rejection_reason ?? null,
    resubmissionInstructions: log?.resubmissionInstructions ?? log?.resubmission_instructions ?? null,
    metadata: log?.metadata,
    createdAt: log?.createdAt || log?.created_at || '',
  }));

  const gstinRaw = raw.gstin || raw.gstNumber || raw.gst_number || undefined;

  return {
    id: raw.id !== undefined ? raw.id : null,
    providerId: String(raw.providerId || raw.provider_id || ''),
    providerName: raw.providerName || raw.provider_name,
    businessName: raw.businessName || raw.business_name,
    category: raw.category,
    email: raw.email,
    verificationType,
    status,
    gstin: typeof gstinRaw === 'string' && gstinRaw.trim() ? gstinRaw.trim().toUpperCase() : undefined,
    gstReviewDetails: normalizeGSTReviewDetails(
      raw.gstReviewDetails || raw.gst_review_details
    ),
    documents: rawDocs.map(normalizeBackendVerificationDocument),
    submittedAt: raw.submittedAt || raw.submitted_at || raw.createdAt || raw.created_at,
    reviewedAt: raw.reviewedAt || raw.reviewed_at,
    reviewedBy: raw.reviewedBy || raw.reviewed_by,
    adminRemarks: raw.adminRemarks || raw.admin_remarks || raw.reviewNotes || raw.review_notes,
    rejectionReason: raw.rejectionReason || raw.rejection_reason,
    resubmissionInstructions:
      raw.resubmissionInstructions ||
      raw.resubmission_instructions ||
      raw.rejectionReason ||
      raw.rejection_reason,
    createdAt: raw.createdAt || raw.created_at,
    updatedAt: raw.updatedAt || raw.updated_at,
    auditLogs,
  };
}

export function normalizePublicVerification(rawInput: any): PublicProviderVerification {
  const raw =
    rawInput?.verification && typeof rawInput.verification === 'object'
      ? rawInput.verification
      : rawInput?.data?.verification && typeof rawInput.data.verification === 'object'
      ? rawInput.data.verification
      : rawInput;

  const status = normalizeVerificationStatus(
    raw?.status ?? raw?.verificationStatus ?? raw?.verification_status
  );
  const verificationType = normalizeVerificationType(
    raw?.verificationType ?? raw?.verification_type
  );

  return {
    verificationType,
    status,
    isVerified: Boolean(raw?.isVerified) || status === 'VERIFIED',
  };
}

export function buildFreelancerVerificationFormData(
  documents: VerificationDocument[],
  replaceDocumentIds?: string[]
): FormData {
  const formData = new FormData();
  formData.append('verificationType', 'FREELANCER');

  const filesToUpload = documents.filter((doc): doc is VerificationDocument & { file: File } => Boolean(doc.file));
  for (const doc of filesToUpload) {
    formData.append('documents', doc.file);
  }
  formData.append(
    'documentTypes',
    JSON.stringify(filesToUpload.map((doc) => doc.documentType))
  );
  formData.append(
    'descriptions',
    JSON.stringify(filesToUpload.map((doc) => doc.description || ''))
  );

  if (replaceDocumentIds && replaceDocumentIds.length > 0) {
    formData.append('replaceDocumentIds', JSON.stringify(replaceDocumentIds));
  }

  return formData;
}
