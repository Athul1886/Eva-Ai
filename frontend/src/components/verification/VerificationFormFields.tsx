import React, { useRef, useState } from 'react';
import Icon from '../common/Icon';
import {
  VerificationDocument,
  VerificationDocumentType,
  VerificationType,
} from '../../types/verification';
import {
  CLEARTAX_GST_SEARCH_URL,
  DOCUMENT_TYPE_OPTIONS,
  formatFileSize,
  getDocumentTypeLabel,
  isAcceptedDocumentFile,
  validateGSTIN,
} from '../../utils/verificationStore';

interface VerificationFormFieldsProps {
  verificationType: VerificationType | '';
  onVerificationTypeChange: (type: VerificationType) => void;
  gstin: string;
  onGstinChange: (value: string) => void;
  documents: VerificationDocument[];
  onDocumentsChange: (docs: VerificationDocument[]) => void;
  onExistingDocumentReplacedOrRemoved?: (docId: string) => void;
  errors?: Record<string, string>;
  onClearError?: (key: string) => void;
}

export const VerificationFormFields: React.FC<VerificationFormFieldsProps> = ({
  verificationType,
  onVerificationTypeChange,
  gstin,
  onGstinChange,
  documents,
  onDocumentsChange,
  onExistingDocumentReplacedOrRemoved,
  errors = {},
  onClearError,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [selectedDocType, setSelectedDocType] = useState<VerificationDocumentType>('PORTFOLIO_WORK_SAMPLES');
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [replacingDocId, setReplacingDocId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<VerificationDocument | null>(null);

  const gstinValidation = gstin.trim() ? validateGSTIN(gstin) : null;

  const createDocumentEntry = (file: File, docType: VerificationDocumentType): VerificationDocument => {
    const previewUrl = URL.createObjectURL(file);
    return {
      id: `doc-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      documentType: docType,
      fileName: file.name,
      fileType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
      fileSize: file.size,
      description: '',
      previewUrl,
      uploadedAt: new Date().toISOString(),
      file,
    };
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);

    const newDocs: VerificationDocument[] = [];
    for (const file of Array.from(files)) {
      const check = isAcceptedDocumentFile(file);
      if (!check.valid) {
        setUploadError(check.error || 'Unsupported file.');
        continue;
      }
      newDocs.push(createDocumentEntry(file, selectedDocType));
    }

    if (newDocs.length > 0) {
      onDocumentsChange([...documents, ...newDocs]);
      onClearError?.('documents');
    }
  };

  const handleReplaceFile = (files: FileList | null) => {
    if (!files || files.length === 0 || !replacingDocId) return;
    const file = files[0];
    setUploadError(null);

    const check = isAcceptedDocumentFile(file);
    if (!check.valid) {
      setUploadError(check.error || 'Unsupported file.');
      setReplacingDocId(null);
      return;
    }

    const existingDoc = documents.find((d) => d.id === replacingDocId);
    if (existingDoc && !existingDoc.file && existingDoc.id) {
      onExistingDocumentReplacedOrRemoved?.(existingDoc.id);
    }

    const updated = documents.map((doc) => {
      if (doc.id !== replacingDocId) return doc;
      if (doc.previewUrl && doc.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(doc.previewUrl);
      }
      const replacement = createDocumentEntry(file, doc.documentType);
      return {
        ...replacement,
        id: doc.id,
        description: doc.description,
      };
    });

    onDocumentsChange(updated);
    setReplacingDocId(null);
    if (replaceInputRef.current) {
      replaceInputRef.current.value = '';
    }
  };

  const handleRemoveDocument = (docId: string) => {
    const target = documents.find((d) => d.id === docId);
    if (target && !target.file && target.id) {
      onExistingDocumentReplacedOrRemoved?.(target.id);
    }
    if (target?.previewUrl && target.previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(target.previewUrl);
    }
    onDocumentsChange(documents.filter((d) => d.id !== docId));
  };

  const handleDocumentDescriptionChange = (docId: string, description: string) => {
    onDocumentsChange(
      documents.map((doc) => (doc.id === docId ? { ...doc, description } : doc))
    );
  };

  const handleDocumentTypeChange = (docId: string, docType: VerificationDocumentType) => {
    onDocumentsChange(
      documents.map((doc) => (doc.id === docId ? { ...doc, documentType: docType } : doc))
    );
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    handleFilesSelected(e.dataTransfer.files);
  };

  return (
    <div className="space-y-6">
      {/* Question Header */}
      <div className="space-y-2">
        <label className="block text-sm font-bold text-on-surface">
          How do you operate your business? <span className="text-secondary">*</span>
        </label>
        <p className="text-xs text-on-surface-variant">
          Select the verification path that matches how you run your services. Only safe status indicators are displayed publicly.
        </p>

        {/* Option Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => {
              onVerificationTypeChange('GST_REGISTERED');
              onClearError?.('verificationType');
            }}
            className={`p-4 rounded-2xl border text-left transition-all flex items-start gap-3.5 ${
              verificationType === 'GST_REGISTERED'
                ? 'bg-primary/15 border-primary text-on-surface shadow-[0_0_18px_rgba(242,202,80,0.2)]'
                : 'bg-surface-container border-surface-container-highest/60 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                verificationType === 'GST_REGISTERED'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container-high text-outline'
              }`}
            >
              <Icon name="domain" className="text-[22px]" />
            </div>
            <div className="flex-1 min-w-0">
              <span className="font-bold text-sm text-on-surface block">
                GST-Registered Business
              </span>
              <span className="text-xs text-on-surface-variant mt-0.5 block">
                Verify your registered business with a valid 15-character GSTIN.
              </span>
            </div>
            {verificationType === 'GST_REGISTERED' && (
              <Icon name="check_circle" className="text-primary text-[20px] shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onVerificationTypeChange('FREELANCER');
              onClearError?.('verificationType');
            }}
            className={`p-4 rounded-2xl border text-left transition-all flex items-start gap-3.5 ${
              verificationType === 'FREELANCER'
                ? 'bg-secondary/15 border-secondary text-on-surface shadow-[0_0_18px_rgba(255,178,190,0.2)]'
                : 'bg-surface-container border-surface-container-highest/60 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                verificationType === 'FREELANCER'
                  ? 'bg-secondary text-on-secondary-fixed'
                  : 'bg-surface-container-high text-outline'
              }`}
            >
              <Icon name="person" className="text-[22px]" />
            </div>
            <div className="flex-1 min-w-0">
              <span className="font-bold text-sm text-on-surface block">
                Freelancer / Individual Provider
              </span>
              <span className="text-xs text-on-surface-variant mt-0.5 block">
                Submit portfolio work samples or supporting verification documents.
              </span>
            </div>
            {verificationType === 'FREELANCER' && (
              <Icon name="check_circle" className="text-secondary text-[20px] shrink-0" />
            )}
          </button>
        </div>

        {errors.verificationType && (
          <span className="text-error text-xs mt-1 block">{errors.verificationType}</span>
        )}
      </div>

      {/* OPTION A: GST-Registered Business */}
      {verificationType === 'GST_REGISTERED' && (
        <div className="p-5 rounded-2xl bg-surface-container-low/90 border border-primary/30 space-y-4 animate-in fade-in duration-200">
          <div className="flex items-start justify-between gap-3 border-b border-surface-container pb-3">
            <div>
              <h3 className="text-sm font-bold text-on-surface flex items-center gap-2">
                <Icon name="receipt_long" className="text-primary text-[18px]" />
                <span>GST Business Verification</span>
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Enter your 15-character alphanumeric GST Identification Number (GSTIN).
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-primary/15 text-primary text-[10px] font-bold uppercase tracking-wider border border-primary/30 shrink-0">
              Option A
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-outline uppercase tracking-wider mb-1.5">
              GSTIN Number <span className="text-secondary">*</span>
            </label>
            <div className="relative">
              <input
                type="text"
                maxLength={15}
                value={gstin}
                onChange={(e) => {
                  const next = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '');
                  onGstinChange(next);
                  onClearError?.('gstin');
                }}
                placeholder="e.g. 32AAACL1234F1Z5"
                className="w-full h-12 px-4 pr-24 rounded-xl bg-surface-container text-on-surface font-mono text-sm tracking-wider uppercase focus:outline-none focus:ring-1 focus:ring-primary border border-surface-container-highest/60"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-outline">
                {gstin.length}/15
              </span>
            </div>

            {errors.gstin ? (
              <span className="text-error text-xs mt-1.5 flex items-center gap-1">
                <Icon name="error" className="text-[14px]" />
                <span>{errors.gstin}</span>
              </span>
            ) : gstinValidation && gstinValidation.valid ? (
              <span className="text-emerald-400 text-xs mt-1.5 flex items-center gap-1">
                <Icon name="check_circle" className="text-[14px]" />
                <span>Valid 15-character GSTIN format (pending admin review).</span>
              </span>
            ) : gstinValidation && !gstinValidation.valid ? (
              <span className="text-amber-300 text-xs mt-1.5 flex items-center gap-1">
                <Icon name="info" className="text-[14px]" />
                <span>{gstinValidation.error}</span>
              </span>
            ) : null}
          </div>

          <div className="p-3.5 rounded-xl bg-surface-container border border-surface-container-highest/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-on-surface-variant space-y-0.5">
              <p className="font-semibold text-on-surface flex items-center gap-1.5">
                <Icon name="info" className="text-primary text-[16px]" />
                <span>Your GST details will be reviewed by our admin team.</span>
              </p>
              <p className="text-[11px] text-on-surface-variant/80">
                Need to double-check your GSTIN registration details before submitting?
              </p>
            </div>
            <a
              href={CLEARTAX_GST_SEARCH_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary/15 hover:bg-primary/25 text-primary text-xs font-bold border border-primary/30 transition-colors shrink-0"
            >
              <span>ClearTax GST Lookup</span>
              <Icon name="open_in_new" className="text-[14px]" />
            </a>
          </div>
        </div>
      )}

      {/* OPTION B: Freelancer / Individual Provider */}
      {verificationType === 'FREELANCER' && (
        <div className="p-5 rounded-2xl bg-surface-container-low/90 border border-secondary/30 space-y-5 animate-in fade-in duration-200">
          <div className="flex items-start justify-between gap-3 border-b border-surface-container pb-3">
            <div>
              <h3 className="text-sm font-bold text-on-surface flex items-center gap-2">
                <Icon name="upload_file" className="text-secondary text-[18px]" />
                <span>Freelancer / Individual Supporting Documents</span>
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Upload one or more supporting documents. You can submit portfolio evidence without providing PAN or Aadhaar.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-secondary/15 text-secondary text-[10px] font-bold uppercase tracking-wider border border-secondary/30 shrink-0">
              Option B
            </span>
          </div>

          {/* Document Type Selection */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-outline uppercase tracking-wider">
              Select Document Type to Upload
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {DOCUMENT_TYPE_OPTIONS.map((opt) => {
                const active = selectedDocType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSelectedDocType(opt.value)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      active
                        ? 'bg-secondary/15 border-secondary text-on-surface'
                        : 'bg-surface-container border-surface-container-highest/60 text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-on-surface">{opt.label}</span>
                      {active && <Icon name="check_circle" className="text-secondary text-[16px]" />}
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-1 leading-snug">
                      {opt.helper}
                    </p>
                  </button>
                );
              })}
            </div>

            {selectedDocType === 'AADHAAR_CARD' && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2">
                <Icon name="privacy_tip" className="text-amber-300 text-[16px] shrink-0 mt-0.5" />
                <span>
                  <strong>Aadhaar is strictly optional.</strong> We recommend submitting Portfolio / Work Samples or Other Supporting Documents unless identity documentation is specifically requested.
                </span>
              </div>
            )}
          </div>

          {/* Drag-and-Drop File Upload Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setIsDragging(false);
            }}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`p-6 rounded-2xl border-2 border-dashed transition-all cursor-pointer text-center space-y-2 ${
              isDragging
                ? 'border-secondary bg-secondary/10'
                : 'border-surface-container-highest bg-surface-container/60 hover:border-secondary/60 hover:bg-surface-container'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <div className="w-11 h-11 rounded-2xl bg-secondary/15 text-secondary mx-auto flex items-center justify-center">
              <Icon name="cloud_upload" className="text-[24px]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-on-surface">
                Drag &amp; drop files here, or <span className="text-secondary underline">browse</span>
              </p>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Uploading as: <strong className="text-on-surface">{getDocumentTypeLabel(selectedDocType)}</strong>
              </p>
            </div>
            <p className="text-[11px] text-outline">
              Accepted formats: PDF, JPG, JPEG, PNG &bull; Max size: 10 MB per file
            </p>
          </div>

          {/* Hidden replace file input */}
          <input
            ref={replaceInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={(e) => handleReplaceFile(e.target.files)}
            className="hidden"
          />

          {(uploadError || errors.documents) && (
            <div className="p-3 rounded-xl bg-error/15 border border-error/30 text-error text-xs flex items-center gap-2">
              <Icon name="error" className="text-[16px] shrink-0" />
              <span>{uploadError || errors.documents}</span>
            </div>
          )}

          {/* Selected Documents List */}
          {documents.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-outline">
                  Selected Verification Documents ({documents.length})
                </span>
              </div>

              <div className="space-y-3">
                {documents.map((doc) => {
                  const isImage = doc.fileType.startsWith('image/');
                  return (
                    <div
                      key={doc.id}
                      className="p-4 rounded-2xl bg-surface-container border border-surface-container-highest/80 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {isImage && doc.previewUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(doc)}
                              className="w-12 h-12 rounded-xl overflow-hidden border border-surface-container-highest shrink-0 hover:opacity-90 transition-opacity"
                              title="Preview image"
                            >
                              <img
                                src={doc.previewUrl}
                                alt={doc.fileName}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-primary/15 text-primary border border-primary/30 flex items-center justify-center shrink-0">
                              <Icon name="picture_as_pdf" className="text-[22px]" />
                            </div>
                          )}

                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-on-surface truncate">
                              {doc.fileName}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-on-surface-variant mt-0.5">
                              <span>{formatFileSize(doc.fileSize)}</span>
                              <span>&bull;</span>
                              <span className="uppercase">{doc.fileType.split('/')[1] || 'FILE'}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            value={doc.documentType}
                            onChange={(e) =>
                              handleDocumentTypeChange(doc.id, e.target.value as VerificationDocumentType)
                            }
                            aria-label="Document type"
                            className="px-2.5 py-1.5 rounded-lg bg-surface-container-high border border-surface-container-highest text-xs text-on-surface outline-none focus:border-secondary"
                          >
                            {DOCUMENT_TYPE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          {doc.previewUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(doc)}
                              className="px-2.5 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-bright text-on-surface text-xs font-semibold border border-surface-container-highest flex items-center gap-1"
                              title="Preview document"
                            >
                              <Icon name="visibility" className="text-[14px]" />
                              <span>Preview</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setReplacingDocId(doc.id);
                              replaceInputRef.current?.click();
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-bright text-primary text-xs font-semibold border border-surface-container-highest flex items-center gap-1"
                            title="Replace file"
                          >
                            <Icon name="swap_horiz" className="text-[14px]" />
                            <span>Replace</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRemoveDocument(doc.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-surface-container-high hover:bg-error/20 text-error text-xs font-semibold border border-surface-container-highest flex items-center gap-1"
                            title="Remove document"
                          >
                            <Icon name="delete" className="text-[14px]" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>

                      <div>
                        <input
                          type="text"
                          value={doc.description}
                          onChange={(e) => handleDocumentDescriptionChange(doc.id, e.target.value)}
                          placeholder="Add a brief description or note for this document (e.g. 2026 Bridal Portfolio PDF)..."
                          className="w-full h-10 px-3 rounded-xl bg-surface-container-low text-on-surface text-xs border border-surface-container-highest/60 focus:outline-none focus:ring-1 focus:ring-secondary"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Privacy Notice */}
          <div className="p-3.5 rounded-xl bg-surface-container border border-surface-container-highest/60 flex items-start gap-2.5 text-xs text-on-surface-variant">
            <Icon name="shield_lock" className="text-secondary text-[18px] shrink-0 mt-0.5" />
            <div className="space-y-0.5 leading-relaxed">
              <p className="font-semibold text-on-surface">Privacy &amp; Confidentiality Notice</p>
              <p className="text-[11px]">
                Submitted documents are visible only to authorized Eva-Ai administrators for review. Sensitive document numbers and uploaded files are never displayed publicly on your provider profile.
              </p>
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
    </div>
  );
};

export default VerificationFormFields;
