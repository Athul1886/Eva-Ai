import React, { useCallback, useEffect, useState } from 'react';
import Icon from '../common/Icon';
import { ApiError, providersApi } from '../../api/api';
import {
  ProviderVerification,
  VerificationDocument,
  VerificationStatus,
  VerificationType,
} from '../../types/verification';
import {
  emitVerificationUpdate,
  formatFileSize,
  getDocumentTypeLabel,
  getVerificationTypeLabel,
  normalizeBackendVerification,
  buildFreelancerVerificationFormData,
  validateGSTIN,
  VERIFICATION_EVENT_NAME,
} from '../../utils/verificationStore';
import { ProviderSession } from '../../types/provider';
import {
  VerificationStatusBadge,
  VerificationTypeBadge,
} from './VerificationStatusBadge';
import VerificationFormFields from './VerificationFormFields';

interface ProviderVerificationCardProps {
  session: ProviderSession | null;
  onSuccessToast?: (message: string) => void;
}

export const ProviderVerificationCard: React.FC<ProviderVerificationCardProps> = ({
  session,
  onSuccessToast,
}) => {
  const [verification, setVerification] = useState<ProviderVerification | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isEditingModalOpen, setIsEditingModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Resubmission / submission form state
  const [formType, setFormType] = useState<VerificationType | ''>('');
  const [formGstin, setFormGstin] = useState<string>('');
  const [formDocuments, setFormDocuments] = useState<VerificationDocument[]>([]);
  const [replaceDocumentIds, setReplaceDocumentIds] = useState<string[]>([]);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const fetchVerification = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res: any = await providersApi.getVerification();
      const normalized = normalizeBackendVerification(res);
      setVerification(normalized);
    } catch (err: any) {
      if (err instanceof ApiError) {
        setFetchError(err.message || 'Unable to load verification status from server.');
      } else {
        setFetchError('Network error while checking verification status.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVerification();
  }, [fetchVerification]);

  useEffect(() => {
    const sync = () => {
      fetchVerification();
    };
    window.addEventListener(VERIFICATION_EVENT_NAME, sync);
    return () => window.removeEventListener(VERIFICATION_EVENT_NAME, sync);
  }, [fetchVerification]);

  const status: VerificationStatus = verification?.status || 'NOT_SUBMITTED';

  const openVerificationModal = () => {
    setFormType(verification?.verificationType || '');
    setFormGstin(verification?.gstin || '');
    setFormDocuments(verification?.documents || []);
    setReplaceDocumentIds([]);
    setFormErrors({});
    setSubmitError(null);
    setIsEditingModalOpen(true);
  };

  const handleOpenDocument = async (doc: VerificationDocument) => {
    try {
      if (doc.id) {
        const res: any = await providersApi.getVerificationDocumentUrl(doc.id);
        const signedUrl = res?.signedUrl || res?.data?.signedUrl || doc.signedUrl || doc.previewUrl;
        if (signedUrl) {
          window.open(signedUrl, '_blank', 'noopener,noreferrer');
          return;
        }
      }
      if (doc.signedUrl || doc.previewUrl) {
        window.open(doc.signedUrl || doc.previewUrl, '_blank', 'noopener,noreferrer');
      }
    } catch {
      if (doc.signedUrl || doc.previewUrl) {
        window.open(doc.signedUrl || doc.previewUrl, '_blank', 'noopener,noreferrer');
      }
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitError(null);

    const errs: Record<string, string> = {};
    const newFiles = formDocuments.filter((doc) => Boolean(doc.file));

    if (!formType) {
      errs.verificationType = 'Please select how you operate your business.';
    } else if (formType === 'GST_REGISTERED') {
      const check = validateGSTIN(formGstin);
      if (!check.valid) {
        errs.gstin = check.error || 'Please enter a valid 15-character GSTIN.';
      }
    } else if (formType === 'FREELANCER') {
      if (formDocuments.length === 0) {
        errs.documents = 'Please attach at least one supporting verification document.';
      } else if (newFiles.length === 0) {
        errs.documents = 'Please upload at least one new or replacement document file to submit.';
      }
    }

    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    setIsSubmitting(true);
    try {
      const isInitialSubmission = status === 'NOT_SUBMITTED';

      let res: any;
      if (formType === 'GST_REGISTERED') {
        const payload = {
          verificationType: 'GST_REGISTERED' as const,
          gstin: formGstin.trim().toUpperCase(),
        };
        res = isInitialSubmission
          ? await providersApi.submitVerification(payload)
          : await providersApi.resubmitVerification(payload);
      } else {
        const formData = buildFreelancerVerificationFormData(
          formDocuments,
          isInitialSubmission ? undefined : replaceDocumentIds
        );
        res = isInitialSubmission
          ? await providersApi.submitVerification(formData)
          : await providersApi.resubmitVerification(formData);
      }

      const updated = normalizeBackendVerification(res);
      if (updated) {
        setVerification(updated);
      } else {
        await fetchVerification();
      }

      setIsEditingModalOpen(false);
      emitVerificationUpdate(session?.providerId);
      onSuccessToast?.('Verification details submitted for admin review.');
    } catch (err: any) {
      if (err instanceof ApiError) {
        setSubmitError(err.message || 'Failed to submit verification details.');
      } else {
        setSubmitError('Network error while submitting verification details.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusBannerStyle = () => {
    switch (status) {
      case 'VERIFIED':
        return {
          container: 'border-emerald-500/35 bg-emerald-500/10',
          iconBg: 'bg-emerald-500/20 text-emerald-300',
          icon: 'verified',
          title: 'Account Verified',
          message: 'Your provider account has been verified.',
        };
      case 'PENDING':
        return {
          container: 'border-amber-500/35 bg-amber-500/10',
          iconBg: 'bg-amber-500/20 text-amber-300',
          icon: 'hourglass_top',
          title: 'Verification Pending Review',
          message: 'Your verification documents are being reviewed.',
        };
      case 'REJECTED':
        return {
          container: 'border-rose-500/35 bg-rose-500/10',
          iconBg: 'bg-rose-500/20 text-rose-300',
          icon: 'cancel',
          title: 'Verification Rejected',
          message: 'Your verification submission was rejected.',
        };
      case 'RESUBMISSION_REQUIRED':
        return {
          container: 'border-orange-500/40 bg-orange-500/10',
          iconBg: 'bg-orange-500/20 text-orange-300',
          icon: 'upload_file',
          title: 'Resubmission Required',
          message: 'Please submit the requested documents again.',
        };
      case 'NOT_SUBMITTED':
      default:
        return {
          container: 'border-surface-container-highest/60 bg-surface-container-high/60',
          iconBg: 'bg-surface-container text-primary',
          icon: 'verified_user',
          title: 'Verification Not Submitted',
          message: 'Submit your GSTIN or supporting freelancer documents so our admin team can review your profile.',
        };
    }
  };

  const banner = getStatusBannerStyle();

  if (loading && !verification) {
    return (
      <div className="p-6 rounded-3xl bg-surface-container-high/60 border border-surface-container-highest/60 animate-pulse space-y-3">
        <div className="h-5 w-48 bg-surface-container-highest/60 rounded" />
        <div className="h-4 w-72 bg-surface-container-highest/40 rounded" />
      </div>
    );
  }

  return (
    <>
      <div
        className={`p-5 sm:p-6 rounded-3xl backdrop-blur-xl border shadow-lg space-y-4 ${
          fetchError ? 'border-error/40 bg-error/10' : banner.container
        }`}
      >
        {fetchError ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-error text-xs">
            <div className="flex items-start gap-2.5">
              <Icon name="error" className="text-[20px] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-sm">Failed to load verification status</p>
                <p className="opacity-90 mt-0.5">{fetchError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={fetchVerification}
              className="px-4 py-2 rounded-xl bg-error text-on-error font-semibold shrink-0"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${banner.iconBg}`}
                >
                  <Icon name={banner.icon} className="text-[22px]" />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold uppercase tracking-wider text-outline">
                      Verification Status
                    </span>
                    <VerificationStatusBadge status={status} />
                    {verification?.verificationType && (
                      <VerificationTypeBadge type={verification.verificationType} />
                    )}
                  </div>
                  <h2 className="text-base sm:text-lg font-bold text-on-surface">
                    {banner.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-on-surface-variant">
                    {banner.message}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={fetchVerification}
                  disabled={loading}
                  className="p-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface border border-surface-container-highest"
                  title="Refresh verification status"
                >
                  <Icon name="refresh" className={`text-[16px] ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={openVerificationModal}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                    status === 'RESUBMISSION_REQUIRED' || status === 'REJECTED' || status === 'NOT_SUBMITTED'
                      ? 'bg-secondary hover:bg-secondary-fixed-dim text-on-secondary-fixed shadow-[0_0_15px_rgba(255,178,190,0.25)]'
                      : 'bg-surface-container hover:bg-surface-container-high text-on-surface border border-surface-container-highest'
                  }`}
                >
                  <Icon
                    name={
                      status === 'NOT_SUBMITTED'
                        ? 'add_circle'
                        : status === 'RESUBMISSION_REQUIRED' || status === 'REJECTED'
                        ? 'upload_file'
                        : 'visibility'
                    }
                    className="text-[16px]"
                  />
                  <span>
                    {status === 'NOT_SUBMITTED'
                      ? 'Submit Verification'
                      : status === 'RESUBMISSION_REQUIRED' || status === 'REJECTED'
                      ? 'Replace / Resubmit Documents'
                      : 'Update Verification'}
                  </span>
                </button>
              </div>
            </div>

            {/* Rejection reason or resubmission instructions */}
            {(status === 'REJECTED' || status === 'RESUBMISSION_REQUIRED') &&
              (verification?.resubmissionInstructions ||
                verification?.rejectionReason ||
                verification?.adminRemarks) && (
                <div className="p-3.5 rounded-2xl bg-surface-container-lowest/70 border border-surface-container-highest/60 text-xs space-y-1">
                  <span className="font-bold uppercase tracking-wider text-[10px] text-secondary block">
                    {status === 'REJECTED' ? 'Admin Rejection Reason' : 'Admin Instructions'}
                  </span>
                  <p className="text-on-surface leading-relaxed">
                    {verification.resubmissionInstructions ||
                      verification.rejectionReason ||
                      verification.adminRemarks}
                  </p>
                </div>
              )}

            {/* Verification Summary Details */}
            {verification && verification.verificationType && (
              <div className="p-4 rounded-2xl bg-surface-container-low/75 border border-surface-container-highest/50 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-outline font-bold block">
                      Verification Type
                    </span>
                    <span className="font-semibold text-on-surface mt-0.5 block">
                      {getVerificationTypeLabel(verification.verificationType)}
                    </span>
                  </div>

                  {verification.verificationType === 'GST_REGISTERED' ? (
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-outline font-bold block">
                        GSTIN
                      </span>
                      <span className="font-mono font-bold text-primary mt-0.5 block">
                        {verification.gstin || '—'}
                      </span>
                    </div>
                  ) : (
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-outline font-bold block">
                        Submitted Documents
                      </span>
                      <span className="font-semibold text-on-surface mt-0.5 block">
                        {verification.documents.length} document
                        {verification.documents.length === 1 ? '' : 's'}
                      </span>
                    </div>
                  )}

                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-outline font-bold block">
                      Submission Status
                    </span>
                    <span className="font-semibold text-on-surface mt-0.5 block">
                      {status === 'PENDING'
                        ? 'Pending Review'
                        : status === 'VERIFIED'
                        ? 'Verified'
                        : status === 'REJECTED'
                        ? 'Rejected'
                        : status === 'RESUBMISSION_REQUIRED'
                        ? 'Resubmission Required'
                        : 'Not Submitted'}
                    </span>
                  </div>
                </div>

                {verification.verificationType === 'FREELANCER' && verification.documents.length > 0 && (
                  <div className="pt-2 border-t border-surface-container space-y-1.5">
                    <span className="text-[10px] uppercase tracking-wider text-outline font-bold block">
                      Submitted Document List
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {verification.documents.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => handleOpenDocument(doc)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-surface-container hover:bg-surface-container-high border border-surface-container-highest/60 text-[11px] text-on-surface transition-colors"
                          title="Open submitted document"
                        >
                          <Icon name="description" className="text-secondary text-[14px]" />
                          <span className="font-semibold">{getDocumentTypeLabel(doc.documentType)}:</span>
                          <span className="truncate max-w-[160px]">{doc.fileName}</span>
                          <span className="text-outline">({formatFileSize(doc.fileSize)})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Verification Submission / Resubmission Modal */}
      {isEditingModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitVerification}
            className="max-w-2xl w-full bg-surface-container-high rounded-3xl border border-surface-container-highest shadow-2xl p-5 sm:p-8 space-y-5 my-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-surface-container pb-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                  Provider Verification Center
                </span>
                <h3 className="text-lg sm:text-xl font-bold text-on-surface mt-0.5">
                  {status === 'NOT_SUBMITTED'
                    ? 'Submit Verification Details'
                    : 'Update / Resubmit Verification'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsEditingModalOpen(false)}
                className="p-2 rounded-xl bg-surface-container hover:bg-surface-container-highest text-outline hover:text-on-surface"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </div>

            {submitError && (
              <div className="p-3 rounded-xl bg-error/15 border border-error/35 text-error text-xs flex items-center gap-2">
                <Icon name="error" className="text-[16px] shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <VerificationFormFields
              verificationType={formType}
              onVerificationTypeChange={(nextType) => {
                setFormType(nextType);
                setFormErrors({});
              }}
              gstin={formGstin}
              onGstinChange={setFormGstin}
              documents={formDocuments}
              onDocumentsChange={setFormDocuments}
              onExistingDocumentReplacedOrRemoved={(docId) => {
                setReplaceDocumentIds((prev) => (prev.includes(docId) ? prev : [...prev, docId]));
              }}
              errors={formErrors}
              onClearError={(key) =>
                setFormErrors((prev) => {
                  const copy = { ...prev };
                  delete copy[key];
                  return copy;
                })
              }
            />

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-surface-container">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setIsEditingModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-highest text-on-surface text-xs font-semibold border border-surface-container-highest"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2.5 rounded-xl bg-secondary hover:bg-secondary-fixed-dim text-on-secondary-fixed text-xs font-bold shadow-[0_0_15px_rgba(255,178,190,0.3)] flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-on-secondary-fixed border-t-transparent rounded-full animate-spin" />
                    <span>Submitting...</span>
                  </>
                ) : (
                  <>
                    <Icon name="check_circle" className="text-[16px]" />
                    <span>Submit for Admin Review</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};

export default ProviderVerificationCard;
