import {
  GSTReviewDetails,
  ProviderVerification,
  PublicProviderVerification,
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
 * Format: 2 digits state code + 5 uppercase letters + 4 digits + 1 letter + 1 alphanumeric + 'Z' + 1 alphanumeric.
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

export function getVerificationTypeLabel(type?: VerificationType): string {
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

/**
 * Isolated in-memory frontend demonstration store.
 * Intentionally does NOT write sensitive documents, PAN, Aadhaar, or GST files to localStorage.
 */
const INITIAL_MOCK_VERIFICATIONS: ProviderVerification[] = [
  {
    id: 'ver-demo-1',
    providerId: 'demo-prov-gst-pending',
    providerName: 'Vikramaditya Nair',
    businessName: 'Malabar Royal Banquets & Catering',
    category: 'Caterer',
    email: 'vikram@malabarroyal.in',
    verificationType: 'GST_REGISTERED',
    status: 'PENDING',
    gstin: '32AABCM4821K1Z5',
    documents: [],
    submittedAt: '2026-12-05T10:30:00.000Z',
  },
  {
    id: 'ver-demo-2',
    providerId: 'demo-prov-freelancer-pending',
    providerName: 'Ananya Krishnan',
    businessName: 'Ananya Bridal Artistry',
    category: 'Makeup Artist',
    email: 'ananya.artistry@example.com',
    verificationType: 'FREELANCER',
    status: 'PENDING',
    documents: [
      {
        id: 'doc-demo-2a',
        documentType: 'PORTFOLIO_WORK_SAMPLES',
        fileName: 'bridal_lookbook_2026.pdf',
        fileType: 'application/pdf',
        fileSize: 2450120,
        description: 'Curated portfolio of 2025–2026 bridal makeovers and editorial styling shoots.',
        uploadedAt: '2026-12-06T14:15:00.000Z',
      },
      {
        id: 'doc-demo-2b',
        documentType: 'OTHER_SUPPORTING_DOCUMENTS',
        fileName: 'studio_certification_kerala.png',
        fileType: 'image/png',
        fileSize: 642800,
        description: 'Makeup academy accreditation certificate.',
        uploadedAt: '2026-12-06T14:16:00.000Z',
      },
    ],
    submittedAt: '2026-12-06T14:16:00.000Z',
  },
  {
    id: 'ver-demo-3',
    providerId: 'demo-prov-gst-verified',
    providerName: 'Rohan Deshmukh',
    businessName: 'Grand Pavilion Convention Centre',
    category: 'Venue / Auditorium',
    email: 'bookings@grandpavilion.co.in',
    verificationType: 'GST_REGISTERED',
    status: 'VERIFIED',
    gstin: '27AAACG9012M1Z2',
    gstReviewDetails: {
      legalBusinessName: 'Grand Pavilion Hospitality Pvt Ltd',
      tradeName: 'Grand Pavilion Convention Centre',
      gstinStatus: 'Active',
      registrationDate: '2021-04-18',
      taxpayerType: 'Regular',
      businessConstitution: 'Private Limited Company',
      registeredAddress: 'Marine Drive Avenue, Ernakulam, Kerala 682031',
    },
    documents: [],
    submittedAt: '2026-11-28T09:00:00.000Z',
    reviewedAt: '2026-11-29T11:45:00.000Z',
    reviewedBy: 'Master Admin',
    adminRemarks: 'Manually checked on ClearTax portal; GSTIN is Active and Legal Business Name matches.',
  },
  {
    id: 'ver-demo-4',
    providerId: 'demo-prov-freelancer-resubmit',
    providerName: 'Karthik Varma',
    businessName: 'Lumiere Candid Films',
    category: 'Photographer',
    email: 'karthik@lumierefilms.in',
    verificationType: 'FREELANCER',
    status: 'RESUBMISSION_REQUIRED',
    documents: [
      {
        id: 'doc-demo-4a',
        documentType: 'PORTFOLIO_WORK_SAMPLES',
        fileName: 'wedding_reel_snapshot.jpg',
        fileType: 'image/jpeg',
        fileSize: 412000,
        description: 'Sample stills from Palakkad heritage wedding.',
        uploadedAt: '2026-12-02T16:20:00.000Z',
      },
    ],
    submittedAt: '2026-12-02T16:20:00.000Z',
    reviewedAt: '2026-12-03T12:10:00.000Z',
    reviewedBy: 'Master Admin',
    rejectionReason: 'Please upload a clearer multi-page portfolio PDF or at least 2 recent event work samples.',
    adminRemarks: 'Requested higher-resolution portfolio evidence.',
  },
  {
    id: 'ver-demo-5',
    providerId: 'demo-prov-gst-rejected',
    providerName: 'Suresh Pillai',
    businessName: 'Aurelia Floral Mandaps',
    category: 'Decorator',
    email: 'contact@aureliaflorals.in',
    verificationType: 'GST_REGISTERED',
    status: 'REJECTED',
    gstin: '32AAACF7741D1Z9',
    gstReviewDetails: {
      legalBusinessName: 'Aurelia Event Services',
      tradeName: 'Aurelia Floral Mandaps',
      gstinStatus: 'Cancelled / Inactive',
      registrationDate: '2019-07-10',
      taxpayerType: 'Regular',
      businessConstitution: 'Proprietorship',
      registeredAddress: 'MG Road, Thrissur, Kerala 680001',
    },
    documents: [],
    submittedAt: '2026-11-24T08:40:00.000Z',
    reviewedAt: '2026-11-25T15:05:00.000Z',
    reviewedBy: 'Master Admin',
    rejectionReason: 'Entered GSTIN shows as Cancelled on manual ClearTax check. Please register as a Freelancer or provide an active GSTIN.',
    adminRemarks: 'GSTIN inactive during manual ClearTax verification.',
  },
  {
    id: 'ver-demo-6',
    providerId: 'demo-prov-freelancer-verified',
    providerName: 'Meera Menon',
    businessName: 'Symphony Acoustic Collective',
    category: 'DJ / Entertainment',
    email: 'meera@symphonycollective.in',
    verificationType: 'FREELANCER',
    status: 'VERIFIED',
    documents: [
      {
        id: 'doc-demo-6a',
        documentType: 'PORTFOLIO_WORK_SAMPLES',
        fileName: 'live_performance_dossier.pdf',
        fileType: 'application/pdf',
        fileSize: 1850400,
        description: 'Stage plots, live event clips summary, and past client references.',
        uploadedAt: '2026-11-30T11:00:00.000Z',
      },
    ],
    submittedAt: '2026-11-30T11:00:00.000Z',
    reviewedAt: '2026-12-01T10:00:00.000Z',
    reviewedBy: 'Master Admin',
    adminRemarks: 'Portfolio work samples and event credentials verified.',
  },
];

let verificationStore: ProviderVerification[] = INITIAL_MOCK_VERIFICATIONS.map((item) => ({
  ...item,
  documents: item.documents.map((doc) => ({ ...doc })),
  gstReviewDetails: item.gstReviewDetails ? { ...item.gstReviewDetails } : undefined,
}));

function emitVerificationUpdate(providerId?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(VERIFICATION_EVENT_NAME, {
        detail: { providerId },
      })
    );
  }
}

export function getAllVerifications(): ProviderVerification[] {
  return verificationStore.map((item) => ({
    ...item,
    documents: item.documents.map((d) => ({ ...d })),
    gstReviewDetails: item.gstReviewDetails ? { ...item.gstReviewDetails } : undefined,
  }));
}

export function getVerificationByProviderId(
  providerId?: string,
  email?: string
): ProviderVerification | null {
  if (!providerId && !email) return null;
  const cleanId = providerId?.trim().toLowerCase();
  const cleanEmail = email?.trim().toLowerCase();

  const found = verificationStore.find((item) => {
    if (cleanId && item.providerId.toLowerCase() === cleanId) return true;
    if (cleanId && item.id.toLowerCase() === cleanId) return true;
    if (cleanEmail && item.email && item.email.toLowerCase() === cleanEmail) return true;
    return false;
  });

  if (!found) return null;
  return {
    ...found,
    documents: found.documents.map((d) => ({ ...d })),
    gstReviewDetails: found.gstReviewDetails ? { ...found.gstReviewDetails } : undefined,
  };
}

export interface UpsertVerificationInput {
  providerId: string;
  providerName?: string;
  businessName?: string;
  category?: string;
  email?: string;
  verificationType: VerificationType;
  gstin?: string;
  documents?: VerificationDocument[];
}

export function submitProviderVerification(input: UpsertVerificationInput): ProviderVerification {
  const now = new Date().toISOString();
  const cleanId = input.providerId.trim();
  const cleanEmail = input.email?.trim().toLowerCase();

  const existingIdx = verificationStore.findIndex(
    (item) =>
      item.providerId === cleanId ||
      (cleanEmail && item.email && item.email.toLowerCase() === cleanEmail)
  );

  const nextRecord: ProviderVerification = {
    id: existingIdx >= 0 ? verificationStore[existingIdx].id : `ver-${Date.now().toString(36)}`,
    providerId: cleanId,
    providerName: input.providerName || (existingIdx >= 0 ? verificationStore[existingIdx].providerName : undefined),
    businessName: input.businessName || (existingIdx >= 0 ? verificationStore[existingIdx].businessName : undefined),
    category: input.category || (existingIdx >= 0 ? verificationStore[existingIdx].category : undefined),
    email: input.email || (existingIdx >= 0 ? verificationStore[existingIdx].email : undefined),
    verificationType: input.verificationType,
    status: 'PENDING',
    gstin: input.verificationType === 'GST_REGISTERED' ? input.gstin?.trim().toUpperCase() : undefined,
    gstReviewDetails:
      existingIdx >= 0 && input.verificationType === 'GST_REGISTERED'
        ? verificationStore[existingIdx].gstReviewDetails
        : undefined,
    documents:
      input.verificationType === 'FREELANCER'
        ? (input.documents || []).map((doc) => ({ ...doc }))
        : [],
    submittedAt: now,
    reviewedAt: undefined,
    reviewedBy: undefined,
    adminRemarks: undefined,
    rejectionReason: undefined,
  };

  if (existingIdx >= 0) {
    verificationStore[existingIdx] = nextRecord;
  } else {
    verificationStore.unshift(nextRecord);
  }

  emitVerificationUpdate(cleanId);
  return nextRecord;
}

export interface AdminReviewInput {
  providerId: string;
  providerMeta?: {
    providerName?: string;
    businessName?: string;
    category?: string;
    email?: string;
    verificationType?: VerificationType;
    gstin?: string;
  };
  status: Extract<VerificationStatus, 'VERIFIED' | 'REJECTED' | 'RESUBMISSION_REQUIRED'>;
  reviewedBy?: string;
  rejectionReason?: string;
  adminRemarks?: string;
  gstReviewDetails?: GSTReviewDetails;
}

export function reviewProviderVerification(input: AdminReviewInput): ProviderVerification {
  const now = new Date().toISOString();
  const cleanId = input.providerId.trim();
  const cleanEmail = input.providerMeta?.email?.trim().toLowerCase();

  const existingIdx = verificationStore.findIndex(
    (item) =>
      item.providerId === cleanId ||
      (cleanEmail && item.email && item.email.toLowerCase() === cleanEmail)
  );

  const base: ProviderVerification =
    existingIdx >= 0
      ? verificationStore[existingIdx]
      : {
          id: `ver-${Date.now().toString(36)}`,
          providerId: cleanId,
          providerName: input.providerMeta?.providerName,
          businessName: input.providerMeta?.businessName,
          category: input.providerMeta?.category,
          email: input.providerMeta?.email,
          verificationType: input.providerMeta?.verificationType || 'FREELANCER',
          status: 'PENDING',
          gstin: input.providerMeta?.gstin,
          documents: [],
          submittedAt: now,
        };

  const updated: ProviderVerification = {
    ...base,
    providerName: input.providerMeta?.providerName || base.providerName,
    businessName: input.providerMeta?.businessName || base.businessName,
    category: input.providerMeta?.category || base.category,
    email: input.providerMeta?.email || base.email,
    status: input.status,
    reviewedAt: now,
    reviewedBy: input.reviewedBy || 'Master Admin',
    rejectionReason:
      input.status === 'REJECTED' || input.status === 'RESUBMISSION_REQUIRED'
        ? input.rejectionReason?.trim() || ''
        : undefined,
    adminRemarks: input.adminRemarks?.trim() || (input.status === 'VERIFIED' ? 'Manually reviewed and verified by admin.' : undefined),
    gstReviewDetails:
      base.verificationType === 'GST_REGISTERED' && input.gstReviewDetails
        ? { ...input.gstReviewDetails }
        : base.gstReviewDetails,
  };

  if (existingIdx >= 0) {
    verificationStore[existingIdx] = updated;
  } else {
    verificationStore.unshift(updated);
  }

  emitVerificationUpdate(cleanId);
  return updated;
}

/**
 * Returns only safe, non-sensitive verification data for public/customer Provider Details pages.
 */
export function getPublicProviderVerification(
  providerId?: string,
  email?: string
): PublicProviderVerification {
  const record = getVerificationByProviderId(providerId, email);
  if (!record) {
    return {
      status: 'NOT_SUBMITTED',
      isVerified: false,
    };
  }
  return {
    verificationType: record.verificationType,
    status: record.status,
    isVerified: record.status === 'VERIFIED',
  };
}
