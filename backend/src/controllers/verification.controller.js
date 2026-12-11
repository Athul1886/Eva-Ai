import * as verificationService from '../services/verification.service.js';
import { isSupabaseConfigured } from '../config/supabase.js';

const sendError = (res, error, fallbackMessage) => {
  const statusCode = error?.statusCode || 500;
  const errorMap = {
    400: 'BadRequest',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'NotFound',
    409: 'Conflict',
    500: 'InternalServerError',
  };

  return res.status(statusCode).json({
    success: false,
    error: errorMap[statusCode] || 'InternalServerError',
    message: error?.message || fallbackMessage,
  });
};

const ensureConfigured = (res) => {
  if (!isSupabaseConfigured()) {
    res.status(500).json({
      success: false,
      error: 'ConfigurationError',
      message: 'Supabase credentials are not configured on the server.',
    });
    return false;
  }
  return true;
};

// ==============================================================================
// PROVIDER VERIFICATION CONTROLLERS
// ==============================================================================

export const getMyVerification = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const verification = await verificationService.getMyVerification(req.user.id);
    return res.status(200).json({
      success: true,
      verification,
      data: verification,
    });
  } catch (error) {
    return sendError(res, error, 'Failed to retrieve provider verification status.');
  }
};

export const submitMyVerification = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const files = Array.isArray(req.files) ? req.files : req.file ? [req.file] : [];
    const verification = await verificationService.submitVerification(
      req.user.id,
      req.body || {},
      files,
      { isExplicitResubmission: false }
    );
    return res.status(200).json({
      success: true,
      message: 'Verification submitted for admin review.',
      verification,
      data: verification,
    });
  } catch (error) {
    return sendError(res, error, 'Failed to submit provider verification.');
  }
};

export const resubmitMyVerification = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const files = Array.isArray(req.files) ? req.files : req.file ? [req.file] : [];
    const verification = await verificationService.submitVerification(
      req.user.id,
      req.body || {},
      files,
      { isExplicitResubmission: true }
    );
    return res.status(200).json({
      success: true,
      message: 'Verification resubmitted for admin review.',
      verification,
      data: verification,
    });
  } catch (error) {
    return sendError(res, error, 'Failed to resubmit provider verification.');
  }
};

export const uploadDocuments = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const files = Array.isArray(req.files) ? req.files : req.file ? [req.file] : [];
    const documents = await verificationService.uploadVerificationDocuments(
      req.user.id,
      files,
      req.body || {}
    );
    return res.status(201).json({
      success: true,
      message: 'Verification document(s) uploaded successfully.',
      documents,
      data: documents,
    });
  } catch (error) {
    return sendError(res, error, 'Failed to upload verification document(s).');
  }
};

export const replaceDocument = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const file = req.file || (Array.isArray(req.files) && req.files[0]) || null;
    const document = await verificationService.replaceVerificationDocument(
      req.user.id,
      req.params.docId,
      file,
      req.body || {}
    );
    return res.status(200).json({
      success: true,
      message: 'Verification document replaced successfully.',
      document,
      data: document,
    });
  } catch (error) {
    return sendError(res, error, 'Failed to replace verification document.');
  }
};

export const deleteDocument = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const result = await verificationService.deleteVerificationDocument(
      req.user.id,
      req.params.docId
    );
    return res.status(200).json(result);
  } catch (error) {
    return sendError(res, error, 'Failed to delete verification document.');
  }
};

export const getMyDocumentSignedUrl = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const result = await verificationService.getProviderDocumentSignedUrl(
      req.user.id,
      req.params.docId
    );
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return sendError(res, error, 'Failed to generate signed document URL.');
  }
};

export const getPublicVerificationStatus = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const verification = await verificationService.getPublicVerificationStatus(req.params.id);
    return res.status(200).json({
      success: true,
      verification,
      data: verification,
    });
  } catch (error) {
    return sendError(res, error, 'Failed to retrieve public verification status.');
  }
};

// ==============================================================================
// ADMIN VERIFICATION CONTROLLERS
// ==============================================================================

export const adminListVerifications = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const { status, type, verificationType, search, page, limit } = req.query;
    const result = await verificationService.adminListVerifications({
      status,
      type,
      verificationType,
      search,
      page,
      limit,
    });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return sendError(res, error, 'Failed to list provider verifications.');
  }
};

export const adminGetVerificationDetails = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const verification = await verificationService.adminGetVerificationDetails(
      req.params.providerId
    );
    return res.status(200).json({
      success: true,
      verification,
      data: verification,
    });
  } catch (error) {
    return sendError(res, error, 'Failed to retrieve verification details.');
  }
};

export const adminGetDocumentSignedUrl = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const result = await verificationService.adminGetDocumentSignedUrl(
      req.params.providerId,
      req.params.docId
    );
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return sendError(res, error, 'Failed to generate signed document URL.');
  }
};

export const adminReviewVerification = async (req, res) => {
  try {
    if (!ensureConfigured(res)) return;
    const verification = await verificationService.adminReviewVerification(
      req.params.providerId,
      req.user.id,
      req.body || {}
    );
    return res.status(200).json({
      success: true,
      message: `Verification status updated to ${verification.status}.`,
      verification,
      data: verification,
    });
  } catch (error) {
    return sendError(res, error, 'Failed to record verification review.');
  }
};

export const adminApproveVerification = async (req, res) => {
  req.body = { ...(req.body || {}), status: 'VERIFIED' };
  return adminReviewVerification(req, res);
};

export const adminRejectVerification = async (req, res) => {
  req.body = { ...(req.body || {}), status: 'REJECTED' };
  return adminReviewVerification(req, res);
};

export const adminRequestResubmission = async (req, res) => {
  req.body = { ...(req.body || {}), status: 'RESUBMISSION_REQUIRED' };
  return adminReviewVerification(req, res);
};
