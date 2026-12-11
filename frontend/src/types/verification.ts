export type VerificationType = 'GST_REGISTERED' | 'FREELANCER';

export type VerificationStatus =
  | 'NOT_SUBMITTED'
  | 'PENDING'
  | 'VERIFIED'
  | 'REJECTED'
  | 'RESUBMISSION_REQUIRED';

export type VerificationDocumentType =
  | 'PAN_CARD'
  | 'AADHAAR_CARD'
  | 'PORTFOLIO_WORK_SAMPLES'
  | 'OTHER_SUPPORTING_DOCUMENTS';

export interface VerificationDocument {
  id: string;
  providerId?: string;
  documentType: VerificationDocumentType;
  canonicalDocumentType?: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  description: string;
  previewUrl?: string; // Temporary local object URL or backend signed URL
  signedUrl?: string;
  uploadedAt?: string;
  isActive?: boolean;
  file?: File; // Local File handle prior to FormData upload
}

export interface GSTReviewDetails {
  legalBusinessName: string;
  tradeName: string;
  gstinStatus: string;
  registrationDate: string;
  taxpayerType: string;
  businessConstitution: string;
  registeredAddress: string;
}

export interface VerificationAuditLog {
  id: string;
  adminId?: string | null;
  action: string;
  previousStatus?: VerificationStatus;
  newStatus?: VerificationStatus;
  reviewNotes?: string | null;
  rejectionReason?: string | null;
  resubmissionInstructions?: string | null;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface ProviderVerification {
  id: string | null;
  providerId: string;
  providerName?: string;
  businessName?: string;
  category?: string;
  email?: string;
  verificationType?: VerificationType | null;
  status: VerificationStatus;
  gstin?: string;
  gstReviewDetails?: GSTReviewDetails;
  documents: VerificationDocument[];
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  adminRemarks?: string;
  rejectionReason?: string;
  resubmissionInstructions?: string;
  createdAt?: string;
  updatedAt?: string;
  auditLogs?: VerificationAuditLog[];
}

/**
 * Safe public verification projection exposed on customer-facing Provider Detail pages.
 * Deliberately excludes GSTIN, Aadhaar/PAN numbers, uploaded document files, and admin remarks.
 */
export interface PublicProviderVerification {
  verificationType?: VerificationType | null;
  status: VerificationStatus;
  isVerified: boolean;
}
