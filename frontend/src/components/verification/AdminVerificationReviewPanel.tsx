import React, { useCallback, useEffect, useState } from 'react';
import Icon from '../common/Icon';
import { adminApi, ApiError } from '../../api/api';
import {
  GSTReviewDetails,
  ProviderVerification,
  VerificationDocument,
  VerificationStatus,
} from '../../types/verification';
import {
  CLEARTAX_GST_SEARCH_URL,
  emitVerificationUpdate,
  EMPTY_GST_REVIEW_DETAILS,
  formatFileSize,
  getDocumentTypeLabel,
  normalizeBackendVerification,
  VERIFICATION_EVENT_NAME,
} from '../../utils/verificationStore';
import {
  VerificationStatusBadge,
  VerificationTypeBadge,
} from './VerificationStatusBadge';

interface AdminVerificationReviewPanelProps {
  providerId: string;
  providerName: string;
  businessName: string;
  category: string;
  email: string;
  initialVerification?: any;
}

type ReviewActionStatus = Extract<
  VerificationStatus,
  'VERIFIED' | 'REJECTED' | 'RESUBMISSION_REQUIRED'
>;

export const AdminVerificationReviewPanel: React.FC<AdminVerificationReviewPanelProps> = ({
  providerId,
  providerName,
  businessName,
  initialVerification,
}) => {
  const [verification, setVerification] = useState<ProviderVerification | null>(() =>
    initialVerification ? normalizeBackendVerification(initialVerification) : null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [gstDetails, setGstDetails] = useState<GSTReviewDetails>({ ...EMPTY_GST_REVIEW_DETAILS });
  const [adminRemarks, setAdminRemarks] = useState<string>('');
  const [reasonInput, setReasonInput] = useState<string>('');
  const [copiedGstin, setCopiedGstin] = useState(false);
  const [pendingReviewAction, setPendingReviewAction] = useState<ReviewActionStatus | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<VerificationDocument | null>(null);
  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);

  const fetchVerificationDetails = useCallback(async () => {
    if (!providerId) return;
    setLoading(true);
    setFetchError(null);
    try {
      const res: any = await adminApi.getVerificationByProviderId(providerId);
      const normalized = normalizeBackendVerification(res);
      setVerification(normalized);
      if (normalized?.gstReviewDetails) {
        setGstDetails(normalized.gstReviewDetails);
      } else {
        setGstDetails({ ...EMPTY_GST_REVIEW_DETAILS });
      }
      setAdminRemarks(normalized?.adminRemarks || '');
      setReasonInput(normalized?.resubmissionInstructions || normalized?.rejectionReason || '');
    } catch (err: any) {
      if (err instanceof ApiError) {
        setFetchError(err.message || 'Failed to load verification details from backend.');
      } else {
        setFetchError('Network error while loading verification details.');
      }
    } finally {
      setLoading(false);
    }
  }, [providerId]);

  useEffect(() => {
    fetchVerificationDetails();
  }, [fetchVerificationDetails]);

  useEffect(() => {
    const handleSync = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.providerId || detail.providerId === providerId) {
        fetchVerificationDetails();
      }
    };
    window.addEventListener(VERIFICATION_EVENT_NAME, handleSync);
    return () => window.removeEventListener(VERIFICATION_EVENT_NAME, handleSync);
  }, [providerId, fetchVerificationDetails]);

  const handleCopyGstin = async () => {
    if (!verification?.gstin) return;
    try {
      await navigator.clipboard.writeText(verification.gstin);
      setCopiedGstin(true);
      setTimeout(() => setCopiedGstin(false), 2000);
    } catch {
      setCopiedGstin(false);
    }
  };

  const handleOpenClearTax = () => {
    window.open(CLEARTAX_GST_SEARCH_URL, '_blank', 'noopener,noreferrer');
  };

  const resolveFreshDocumentUrl = async (doc: VerificationDocument): Promise<string | null> => {
    if (!doc.id || !providerId) return doc.signedUrl || doc.previewUrl || null;
    setLoadingDocId(doc.id);
    try {
      const res: any = await adminApi.getVerificationDocumentUrl(providerId, doc.id);
      const freshUrl = res?.signedUrl || res?.data?.signedUrl || doc.signedUrl || doc.previewUrl || null;
      if (freshUrl) {
        setVerification((prev) =>
          prev
            ? {
                ...prev,
                documents: prev.documents.map((d) =>
                  d.id === doc.id ? { ...d, signedUrl: freshUrl, previewUrl: freshUrl } : d
                ),
              }
            : prev
        );
      }
      return freshUrl;
    } catch {
      return doc.signedUrl || doc.previewUrl || null;
    } finally {
      setLoadingDocId(null);
    }
  };

  const handlePreviewDocument = async (doc: VerificationDocument) => {
    const url = await resolveFreshDocumentUrl(doc);
    if (!url) {
      setReviewError('Document preview URL is currently unavailable.');
      return;
    }
    setPreviewDoc({ ...doc, previewUrl: url, signedUrl: url });
  };

  const handleDownloadDocument = async (doc: VerificationDocument) => {
    const url = await resolveFreshDocumentUrl(doc);
    if (!url) {
      setReviewError('Document download URL is currently unavailable.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleInitiateReviewAction = (action: ReviewActionStatus) => {
    setReviewError(null);
    setReviewSuccess(null);

    if (verification?.status !== 'PENDING') {
      setReviewError(
        `Verification decisions can only be recorded while status is PENDING (current status: ${verification?.status || 'NOT_SUBMITTED'}).`
      );
      return;
    }

    if ((action === 'REJECTED' || action === 'RESUBMISSION_REQUIRED') && !reasonInput.trim()) {
      setReviewError(
        action === 'REJECTED'
          ? 'Please enter an admin rejection reason before rejecting.'
          : 'Please enter clear resubmission instructions/reason before requesting resubmission.'
      );
      return;
    }

    setPendingReviewAction(action);
  };

  const handleConfirmReviewAction = async () => {
    if (!pendingReviewAction || !providerId || submittingReview) return;

    setSubmittingReview(true);
    setReviewError(null);
    setReviewSuccess(null);

    try {
      const hasAnyGstField = Object.values(gstDetails).some((v) => v.trim().length > 0);
      const payload: {
        status: ReviewActionStatus;
        rejectionReason?: string;
        resubmissionInstructions?: string;
        adminRemarks?: string;
        gstReviewDetails?: GSTReviewDetails;
      } = {
        status: pendingReviewAction,
        ...(adminRemarks.trim() ? { adminRemarks: adminRemarks.trim() } : {}),
        ...(verification?.verificationType === 'GST_REGISTERED' && hasAnyGstField
          ? { gstReviewDetails: gstDetails }
          : {}),
      };

      if (pendingReviewAction === 'REJECTED') {
        payload.rejectionReason = reasonInput.trim();
      } else if (pendingReviewAction === 'RESUBMISSION_REQUIRED') {
        payload.resubmissionInstructions = reasonInput.trim();
        payload.rejectionReason = reasonInput.trim();
      }

      const res: any = await adminApi.reviewVerification(providerId, payload);
      const updated = normalizeBackendVerification(res);
      if (updated) {
        setVerification(updated);
      } else {
        await fetchVerificationDetails();
      }

      setPendingReviewAction(null);
      setReviewSuccess(
        `Verification status updated to ${pendingReviewAction.replace('_', ' ')}.`
      );
      emitVerificationUpdate(providerId);
    } catch (err: any) {
      setPendingReviewAction(null);
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setReviewError(
            err.message ||
              'This verification submission can no longer be reviewed in its current state. Refreshing latest status.'
          );
          await fetchVerificationDetails();
        } else {
          setReviewError(err.message || 'Failed to record verification review.');
        }
      } else {
        setReviewError('Network error while updating verification review.');
      }
    } finally {
      setSubmittingReview(false);
    }
  };

  const formatDate = (iso?: string) => {
    if (!iso) return 'Not available';
    try {
      return new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const isNotSubmitted =
    !verification ||
    (verification.status === 'NOT_SUBMITTED' && !verification.verificationType && !verification.id);
  const canReview = verification?.status === 'PENDING';
  const safeBusinessName =
    typeof (verification?.businessName || businessName) === 'string'
      ? verification?.businessName || businessName
      : 'Business';
  const safeProviderName =
    typeof (verification?.providerName || providerName) === 'string'
      ? verification?.providerName || providerName
      : 'Not provided';

  return (
    <section className="p-6 sm:p-8 rounded-3xl bg-surface-container-high/60 backdrop-blur-xl border border-surface-container-highest/60 shadow-xl space-y-6">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-surface-container pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Icon name="verified_user" className="text-primary text-[22px]" />
            <h2 className="font-title-lg font-bold text-on-surface">Verification Details</h2>
          </div>
          <p className="text-xs text-on-surface-variant">
            Inspect submitted verification credentials and record the manual admin review outcome.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <VerificationTypeBadge type={verification?.verificationType} />
          <VerificationStatusBadge status={verification?.status || 'NOT_SUBMITTED'} size="md" />
          <button
            type="button"
            onClick={fetchVerificationDetails}
            disabled={loading}
            className="p-2 rounded-xl bg-surface-container hover:bg-surface-container-high border border-surface-container-highest text-on-surface-variant hover:text-on-surface disabled:opacity-50"
            title="Refresh verification details from backend"
          >
            <Icon name="refresh" className={`text-[16px] ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Feedback Alerts */}
      {reviewSuccess && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Icon name="check_circle" className="text-[18px] shrink-0" />
            <span>{reviewSuccess}</span>
          </div>
          <button type="button" onClick={() => setReviewSuccess(null)}>
            <Icon name="close" className="text-[16px]" />
          </button>
        </div>
      )}

      {reviewError && (
        <div className="p-3.5 rounded-2xl bg-error/15 border border-error/35 text-error text-xs font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Icon name="error" className="text-[18px] shrink-0" />
            <span>{reviewError}</span>
          </div>
          <button type="button" onClick={() => setReviewError(null)}>
            <Icon name="close" className="text-[16px]" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-24 rounded-2xl bg-surface-container/60" />
          <div className="h-36 rounded-2xl bg-surface-container/60" />
        </div>
      ) : fetchError ? (
        <div className="p-6 rounded-2xl bg-error/10 border border-error/30 text-error flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Icon name="error" className="text-[24px] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold">Unable to load verification details</p>
              <p className="text-xs opacity-90 mt-0.5">{fetchError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={fetchVerificationDetails}
            className="px-4 py-2 rounded-xl bg-error text-on-error text-xs font-semibold shrink-0"
          >
            Try Again
          </button>
        </div>
      ) : isNotSubmitted ? (
        <div className="p-6 rounded-2xl bg-surface-container/70 border border-surface-container-highest/60 text-center space-y-2">
          <Icon name="pending_actions" className="text-[32px] text-outline mx-auto" />
          <p className="text-sm font-bold text-on-surface">
            No Verification Submission Found
          </p>
          <p className="text-xs text-on-surface-variant max-w-md mx-auto">
            This provider has not submitted GSTIN or freelancer supporting documents yet.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* GST-REGISTERED REVIEW UI */}
          {verification.verificationType === 'GST_REGISTERED' && (
            <div className="space-y-6">
              {/* GSTIN Card & ClearTax External Check */}
              <div className="p-5 rounded-2xl bg-surface-container/80 border border-primary/25 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider font-bold text-outline block">
                      Provider / Business Name
                    </span>
                    <p className="text-sm font-bold text-on-surface mt-1">
                      {safeBusinessName}
                    </p>
                    <p className="text-xs text-on-surface-variant">
                      Rep: {safeProviderName}
                    </p>
                    <p className="text-[11px] text-outline mt-1">
                      Submitted: {formatDate(verification.submittedAt)}
                    </p>
                  </div>

                  <div>
                    <span className="text-[10px] uppercase tracking-wider font-bold text-outline block">
                      Submitted GSTIN
                    </span>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="font-mono text-sm sm:text-base font-bold text-primary tracking-wider bg-surface-container-low px-3 py-1.5 rounded-xl border border-surface-container-highest">
                        {verification.gstin || 'Not provided'}
                      </span>
                      {verification.gstin && (
                        <button
                          type="button"
                          onClick={handleCopyGstin}
                          className="px-3 py-1.5 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface text-xs font-semibold border border-surface-container-highest flex items-center gap-1 transition-colors"
                          title="Copy GSTIN to clipboard"
                        >
                          <Icon name={copiedGstin ? 'check' : 'content_copy'} className="text-[14px] text-primary" />
                          <span>{copiedGstin ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between items-start md:items-end gap-2">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-outline">
                      External Verification Reference
                    </span>
                    <button
                      type="button"
                      onClick={handleOpenClearTax}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-tertiary text-on-primary text-xs font-bold transition-all shadow-[0_0_15px_rgba(242,202,80,0.25)]"
                    >
                      <span>Verify GSTIN on ClearTax</span>
                      <Icon name="open_in_new" className="text-[16px]" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Manual Admin-Entered GST Information Fields */}
              <div className="p-5 rounded-2xl bg-surface-container-low/80 border border-surface-container-highest/60 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-surface-container pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-on-surface flex items-center gap-2">
                      <Icon name="edit_document" className="text-primary text-[18px]" />
                      <span>Manual GST Review Details</span>
                    </h3>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Copy the GSTIN above, verify it manually on ClearTax, and record the observed details below.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wider shrink-0">
                    Admin-Entered (Not Auto-Fetched)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-outline uppercase tracking-wider mb-1">
                      Legal Business Name (Admin-Entered)
                    </label>
                    <input
                      type="text"
                      value={gstDetails.legalBusinessName}
                      onChange={(e) =>
                        setGstDetails({ ...gstDetails, legalBusinessName: e.target.value })
                      }
                      placeholder="e.g. Malabar Royal Hospitality Pvt Ltd"
                      className="w-full h-10 px-3 rounded-xl bg-surface-container text-on-surface border border-surface-container-highest/60 focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-outline uppercase tracking-wider mb-1">
                      Trade Name (Admin-Entered)
                    </label>
                    <input
                      type="text"
                      value={gstDetails.tradeName}
                      onChange={(e) =>
                        setGstDetails({ ...gstDetails, tradeName: e.target.value })
                      }
                      placeholder="e.g. Malabar Royal Banquets"
                      className="w-full h-10 px-3 rounded-xl bg-surface-container text-on-surface border border-surface-container-highest/60 focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-outline uppercase tracking-wider mb-1">
                      GSTIN Status (Admin-Entered)
                    </label>
                    <input
                      type="text"
                      value={gstDetails.gstinStatus}
                      onChange={(e) =>
                        setGstDetails({ ...gstDetails, gstinStatus: e.target.value })
                      }
                      placeholder="e.g. Active / Cancelled / Suspended"
                      className="w-full h-10 px-3 rounded-xl bg-surface-container text-on-surface border border-surface-container-highest/60 focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-outline uppercase tracking-wider mb-1">
                      Registration Date (Admin-Entered)
                    </label>
                    <input
                      type="text"
                      value={gstDetails.registrationDate}
                      onChange={(e) =>
                        setGstDetails({ ...gstDetails, registrationDate: e.target.value })
                      }
                      placeholder="e.g. 2021-04-18"
                      className="w-full h-10 px-3 rounded-xl bg-surface-container text-on-surface border border-surface-container-highest/60 focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-outline uppercase tracking-wider mb-1">
                      Taxpayer Type (Admin-Entered)
                    </label>
                    <input
                      type="text"
                      value={gstDetails.taxpayerType}
                      onChange={(e) =>
                        setGstDetails({ ...gstDetails, taxpayerType: e.target.value })
                      }
                      placeholder="e.g. Regular / Composition"
                      className="w-full h-10 px-3 rounded-xl bg-surface-container text-on-surface border border-surface-container-highest/60 focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-outline uppercase tracking-wider mb-1">
                      Business Constitution (Admin-Entered)
                    </label>
                    <input
                      type="text"
                      value={gstDetails.businessConstitution}
                      onChange={(e) =>
                        setGstDetails({ ...gstDetails, businessConstitution: e.target.value })
                      }
                      placeholder="e.g. Proprietorship / Partnership / Pvt Ltd"
                      className="w-full h-10 px-3 rounded-xl bg-surface-container text-on-surface border border-surface-container-highest/60 focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-outline uppercase tracking-wider mb-1">
                      Registered Address (Admin-Entered)
                    </label>
                    <textarea
                      rows={2}
                      value={gstDetails.registeredAddress}
                      onChange={(e) =>
                        setGstDetails({ ...gstDetails, registeredAddress: e.target.value })
                      }
                      placeholder="Registered business address observed during manual GST check..."
                      className="w-full p-3 rounded-xl bg-surface-container text-on-surface border border-surface-container-highest/60 focus:outline-none focus:border-primary resize-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* FREELANCER DOCUMENT REVIEW UI */}
          {verification.verificationType === 'FREELANCER' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-on-surface flex items-center gap-2">
                  <Icon name="folder_shared" className="text-secondary text-[18px]" />
                  <span>Submitted Verification Documents ({verification.documents.length})</span>
                </h3>
                <span className="text-xs text-on-surface-variant">
                  Submitted: {formatDate(verification.submittedAt)}
                </span>
              </div>

              {verification.documents.length === 0 ? (
                <div className="p-5 rounded-2xl bg-surface-container border border-surface-container-highest/60 text-xs text-on-surface-variant text-center">
                  No documents attached to this submission.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {verification.documents.map((doc) => {
                    const isImage = doc.fileType.startsWith('image/');
                    const isBusy = loadingDocId === doc.id;
                    return (
                      <div
                        key={doc.id}
                        className="p-4 rounded-2xl bg-surface-container/80 border border-surface-container-highest/80 space-y-3 flex flex-col justify-between"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-secondary/15 text-secondary border border-secondary/30">
                              {getDocumentTypeLabel(doc.documentType)}
                            </span>
                            <span className="text-[11px] text-outline">
                              {formatFileSize(doc.fileSize)}
                            </span>
                          </div>

                          <div className="flex items-center gap-3">
                            {isImage && (doc.signedUrl || doc.previewUrl) ? (
                              <img
                                src={doc.signedUrl || doc.previewUrl}
                                alt={doc.fileName}
                                className="w-12 h-12 rounded-xl object-cover border border-surface-container-highest shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-primary/15 text-primary border border-primary/30 flex items-center justify-center shrink-0">
                                <Icon
                                  name={isImage ? 'image' : 'picture_as_pdf'}
                                  className="text-[22px]"
                                />
                              </div>
                            )}

                            <div className="min-w-0">
                              <p className="text-xs sm:text-sm font-bold text-on-surface truncate">
                                {doc.fileName}
                              </p>
                              <p className="text-[11px] text-on-surface-variant">
                                Uploaded: {formatDate(doc.uploadedAt || verification.submittedAt)}
                              </p>
                            </div>
                          </div>

                          {doc.description && (
                            <p className="text-xs text-on-surface-variant bg-surface-container-low p-2.5 rounded-xl border border-surface-container-highest/40">
                              {doc.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-surface-container-highest/40">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handlePreviewDocument(doc)}
                            className="flex-1 py-2 px-3 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface text-xs font-semibold border border-surface-container-highest flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <Icon name="visibility" className="text-[15px]" />
                            <span>{isBusy ? 'Loading...' : 'Preview'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDownloadDocument(doc)}
                            className="flex-1 py-2 px-3 rounded-xl bg-primary/15 hover:bg-primary/25 text-primary text-xs font-bold border border-primary/30 flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <Icon name="download" className="text-[15px]" />
                            <span>Download</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Current Review Summary */}
          {(verification.reviewedAt ||
            verification.rejectionReason ||
            verification.resubmissionInstructions ||
            verification.adminRemarks) && (
            <div className="p-4 rounded-2xl bg-surface-container/60 border border-surface-container-highest/60 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wider text-outline text-[11px]">
                  Recorded Review Summary
                </span>
                {verification.reviewedAt && (
                  <span className="text-on-surface-variant">
                    Reviewed by <strong>{verification.reviewedBy || 'Admin'}</strong> on{' '}
                    {formatDate(verification.reviewedAt)}
                  </span>
                )}
              </div>
              {(verification.rejectionReason || verification.resubmissionInstructions) && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-200">
                  <strong>Reason / Instructions:</strong>{' '}
                  {verification.resubmissionInstructions || verification.rejectionReason}
                </div>
              )}
              {verification.adminRemarks && (
                <p className="text-on-surface-variant">
                  <strong>Admin Remarks:</strong> {verification.adminRemarks}
                </p>
              )}
            </div>
          )}

          {/* Admin Review Decision Panel */}
          <div className="p-5 rounded-2xl bg-surface-container-lowest/70 border border-surface-container-highest/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-on-surface flex items-center gap-2">
                <Icon name="gavel" className="text-primary text-[18px]" />
                <span>Admin Verification Decision</span>
              </h3>
              {!canReview && (
                <span className="px-2.5 py-1 rounded-lg bg-surface-container text-outline border border-surface-container-highest text-[10px] font-bold uppercase tracking-wider">
                  Decision Locked ({verification.status.replace('_', ' ')})
                </span>
              )}
            </div>

            {!canReview ? (
              <div className="p-4 rounded-xl bg-surface-container/70 border border-surface-container-highest/60 text-xs text-on-surface-variant flex items-start gap-2.5">
                <Icon
                  name={
                    verification.status === 'VERIFIED'
                      ? 'verified'
                      : verification.status === 'RESUBMISSION_REQUIRED'
                      ? 'hourglass_top'
                      : 'info'
                  }
                  className="text-primary text-[18px] shrink-0 mt-0.5"
                />
                <p className="leading-relaxed">
                  {verification.status === 'VERIFIED'
                    ? 'This provider verification is already VERIFIED. Approval, rejection, and resubmission actions are disabled.'
                    : verification.status === 'RESUBMISSION_REQUIRED'
                    ? 'Resubmission has been requested. Admin review actions will re-enable automatically once the provider submits updated verification details (status returns to PENDING).'
                    : verification.status === 'REJECTED'
                    ? 'This verification submission is currently REJECTED. Admin review actions are disabled unless the provider submits a new resubmission.'
                    : 'Admin verification decisions can only be performed when verification status is PENDING.'}
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-outline uppercase tracking-wider mb-1.5">
                      Rejection / Resubmission Reason{' '}
                      <span className="text-secondary">(Required for Reject / Resubmission)</span>
                    </label>
                    <textarea
                      rows={3}
                      value={reasonInput}
                      onChange={(e) => {
                        setReasonInput(e.target.value);
                        if (reviewError) setReviewError(null);
                      }}
                      placeholder="Provide clear reason if rejecting, or instructions for what documents to resubmit..."
                      className="w-full p-3 rounded-xl bg-surface-container text-on-surface border border-surface-container-highest/60 focus:outline-none focus:border-primary resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-outline uppercase tracking-wider mb-1.5">
                      Internal Admin Remarks (Optional)
                    </label>
                    <textarea
                      rows={3}
                      value={adminRemarks}
                      onChange={(e) => setAdminRemarks(e.target.value)}
                      placeholder="Internal review notes (not shown publicly to customers)..."
                      className="w-full p-3 rounded-xl bg-surface-container text-on-surface border border-surface-container-highest/60 focus:outline-none focus:border-primary resize-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={submittingReview}
                    onClick={() => handleInitiateReviewAction('VERIFIED')}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-[0_0_12px_rgba(16,185,129,0.25)] transition-all"
                  >
                    <Icon name="verified" className="text-[16px]" />
                    <span>Mark as Verified</span>
                  </button>

                  <button
                    type="button"
                    disabled={submittingReview}
                    onClick={() => handleInitiateReviewAction('RESUBMISSION_REQUIRED')}
                    className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-[0_0_12px_rgba(245,158,11,0.25)] transition-all"
                  >
                    <Icon name="refresh" className="text-[16px]" />
                    <span>Request Resubmission</span>
                  </button>

                  <button
                    type="button"
                    disabled={submittingReview}
                    onClick={() => handleInitiateReviewAction('REJECTED')}
                    className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-[0_0_12px_rgba(244,63,94,0.25)] transition-all"
                  >
                    <Icon name="cancel" className="text-[16px]" />
                    <span>Reject</span>
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Audit Logs */}
          {verification.auditLogs && verification.auditLogs.length > 0 && (
            <div className="p-4 rounded-2xl bg-surface-container/50 border border-surface-container-highest/50 space-y-2.5 text-xs">
              <span className="font-bold uppercase tracking-wider text-outline text-[11px] block">
                Verification Audit Trail
              </span>
              <div className="space-y-2">
                {verification.auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 p-2.5 rounded-xl bg-surface-container-low border border-surface-container-highest/40"
                  >
                    <div>
                      <span className="font-bold text-on-surface">{log.action}</span>
                      {log.previousStatus && log.newStatus && (
                        <span className="text-on-surface-variant ml-2">
                          ({log.previousStatus} → {log.newStatus})
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-outline">{formatDate(log.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Confirmation Dialog */}
      {pendingReviewAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="max-w-md w-full rounded-3xl bg-surface-container-high border border-surface-container-highest p-6 space-y-5 shadow-2xl">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
                  pendingReviewAction === 'VERIFIED'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : pendingReviewAction === 'RESUBMISSION_REQUIRED'
                    ? 'bg-amber-500/20 text-amber-400'
                    : 'bg-rose-500/20 text-rose-400'
                }`}
              >
                <Icon
                  name={
                    pendingReviewAction === 'VERIFIED'
                      ? 'verified'
                      : pendingReviewAction === 'RESUBMISSION_REQUIRED'
                      ? 'refresh'
                      : 'cancel'
                  }
                  className="text-[22px]"
                />
              </div>
              <div>
                <h3 className="font-title-md font-bold text-on-surface">
                  Confirm Verification Review
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Persist admin decision to backend
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs sm:text-sm text-on-surface-variant">
              <p>
                Set verification status for <strong className="text-on-surface">{businessName}</strong> to{' '}
                <strong className="text-primary">{pendingReviewAction.replace('_', ' ')}</strong>?
              </p>
              {(pendingReviewAction === 'REJECTED' || pendingReviewAction === 'RESUBMISSION_REQUIRED') && (
                <div className="p-3 rounded-xl bg-surface-container border border-surface-container-highest text-xs text-on-surface">
                  <strong>Reason:</strong> {reasonInput.trim()}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={submittingReview}
                onClick={() => setPendingReviewAction(null)}
                className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-highest text-on-surface text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingReview}
                onClick={handleConfirmReviewAction}
                className="px-4 py-2 rounded-xl bg-primary hover:bg-tertiary text-on-primary text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {submittingReview ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-on-primary border-t-transparent rounded-full animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Icon name="check" className="text-[15px]" />
                    <span>Confirm &amp; Record</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Document Preview Modal */}
      {previewDoc && previewDoc.previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="max-w-3xl w-full bg-surface-container-high rounded-3xl border border-surface-container-highest shadow-2xl p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-surface-container pb-3">
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-secondary">
                  {getDocumentTypeLabel(previewDoc.documentType)}
                </span>
                <h4 className="text-base font-bold text-on-surface truncate">
                  {previewDoc.fileName}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="p-2 rounded-xl bg-surface-container hover:bg-surface-container-highest text-on-surface"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-auto rounded-2xl bg-surface-container-lowest border border-surface-container flex items-center justify-center p-2">
              {previewDoc.fileType.startsWith('image/') ? (
                <img
                  src={previewDoc.previewUrl}
                  alt={previewDoc.fileName}
                  className="max-h-[64vh] w-auto object-contain rounded-xl"
                />
              ) : (
                <iframe
                  src={previewDoc.previewUrl}
                  title={previewDoc.fileName}
                  className="w-full h-[64vh] rounded-xl bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default AdminVerificationReviewPanel;
