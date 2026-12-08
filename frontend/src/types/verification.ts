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
  documentType: VerificationDocumentType;
  fileName: string;
  fileType: string;
  fileSize: number;
  description: string;
  previewUrl?: string; // Temporary in-memory UI preview URL only
  uploadedAt?: string;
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

export interface ProviderVerification {
  id: string;
  providerId: string;
  providerName?: string;
  businessName?: string;
  category?: string;
  email?: string;
  verificationType: VerificationType;
  status: VerificationStatus;
  gstin?: string;
  gstReviewDetails?: GSTReviewDetails;
  documents: VerificationDocument[];
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  adminRemarks?: string;
  rejectionReason?: string;
}

/**
 * Safe public verification projection exposed on customer-facing Provider Detail pages.
 * Deliberately excludes GSTIN, Aadhaar/PAN numbers, uploaded document files, and admin remarks.
 */
export interface PublicProviderVerification {
  verificationType?: VerificationType;
  status: VerificationStatus;
  isVerified: boolean;
}
