import React, { useEffect, useState } from 'react';
import Icon from '../common/Icon';
import {
  ProviderVerification,
  VerificationDocument,
  VerificationStatus,
  VerificationType,
} from '../../types/verification';
import {
  formatFileSize,
  getDocumentTypeLabel,
  getVerificationByProviderId,
  getVerificationTypeLabel,
  submitProviderVerification,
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
  const [verification, setVerification] = useState<ProviderVerification | null>(() =>
    getVerificationByProviderId(session?.providerId, session?.email)
  );
  const [isEditingModalOpen, setIsEditingModalOpen] = useState(false);

  // Resubmission / submission form state
  const [formType, setFormType] = useState<VerificationType | ''>(
    verification?.verificationType || ''
  );
  const [formGstin, setFormGstin] = useState<string>(verification?.gstin || '');
  const [formDocuments, setFormDocuments] = useState<VerificationDocument[]>(
    verification?.documents || []
  );
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const sync = () => {
      const latest = getVerificationByProviderId(session?.providerId, session?.email);
      setVerification(latest);
    };
    sync();
    window.addEventListener(VERIFICATION_EVENT_NAME, sync);
    return () => window.removeEventListener(VERIFICATION_EVENT_NAME, sync);
  }, [session?.providerId, session?.email]);

  const status: VerificationStatus = verification?.status || 'NOT_SUBMITTED';

  const openVerificationModal = () => {
    setFormType(verification?.verificationType || '');
    setFormGstin(verification?.gstin || '');
    setFormDocuments(verification?.documents || []);
    setFormErrors({});
    setIsEditingModalOpen(true);
  };

  const handleSubmitVerification = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};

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
      }
    }

    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    const updated = submitProviderVerification({
      providerId: session?.providerId || `provider-${Date.now().toString(36)}`,
      providerName: session?.fullName,
      businessName: session?.businessName,
      category: session?.category,
      email: session?.email,
      verificationType: formType as VerificationType,
      gstin: formType === 'GST_REGISTERED' ? formGstin : undefined,
      documents: formType === 'FREELANCER' ? formDocuments : [],
    });

    setVerification(updated);
    setIsEditingModalOpen(false);
    onSuccessToast?.('Verification details submitted for admin review (frontend preview).');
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

  return (
    <>
      <div
        className={`p-5 sm:p-6 rounded-3xl backdrop-blur-xl border shadow-lg space-y-4 ${banner.container}`}
      >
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
          (verification?.rejectionReason || verification?.adminRemarks) && (
            <div className="p-3.5 rounded-2xl bg-surface-container-lowest/70 border border-surface-container-highest/60 text-xs space-y-1">
              <span className="font-bold uppercase tracking-wider text-[10px] text-secondary block">
                {status === 'REJECTED' ? 'Admin Rejection Reason' : 'Admin Instructions'}
              </span>
              <p className="text-on-surface leading-relaxed">
                {verification.rejectionReason || verification.adminRemarks}
              </p>
            </div>
          )}

        {/* Verification Summary Details */}
        {verification && (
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
                    <span
                      key={doc.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-surface-container border border-surface-container-highest/60 text-[11px] text-on-surface"
                    >
                      <Icon name="description" className="text-secondary text-[14px]" />
                      <span className="font-semibold">{getDocumentTypeLabel(doc.documentType)}:</span>
                      <span className="truncate max-w-[160px]">{doc.fileName}</span>
                      <span className="text-outline">({formatFileSize(doc.fileSize)})</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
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
                onClick={() => setIsEditingModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-highest text-on-surface text-xs font-semibold border border-surface-container-highest"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-secondary hover:bg-secondary-fixed-dim text-on-secondary-fixed text-xs font-bold shadow-[0_0_15px_rgba(255,178,190,0.3)] flex items-center gap-1.5"
              >
                <Icon name="check_circle" className="text-[16px]" />
                <span>Submit for Admin Review</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};

export default ProviderVerificationCard;
