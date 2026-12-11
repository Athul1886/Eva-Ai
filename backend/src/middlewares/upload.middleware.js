import multer from 'multer';
import path from 'path';

// Configure multer to store files in memory
const storage = multer.memoryStorage();

// File filter to allow only image files (preserved for existing portfolio/avatar endpoints)
const fileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new Error('Not an image! Please upload an image file.'), false);
  }
};

export const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
});

// ==============================================================================
// Provider Verification Document Upload Configuration
// ==============================================================================

export const VERIFICATION_BUCKET = 'provider-verification-docs';
export const MAX_VERIFICATION_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
export const MAX_VERIFICATION_FILES_PER_REQUEST = 10;

export const ALLOWED_VERIFICATION_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
];

export const ALLOWED_VERIFICATION_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'];

const verificationFileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (!ALLOWED_VERIFICATION_EXTENSIONS.includes(ext) || !ALLOWED_VERIFICATION_MIME_TYPES.includes(mime)) {
    const err = new Error(
      `Unsupported file "${file.originalname}". Allowed formats: PDF, JPG, JPEG, PNG.`
    );
    err.statusCode = 400;
    return cb(err, false);
  }

  cb(null, true);
};

export const uploadVerificationDocs = multer({
  storage,
  fileFilter: verificationFileFilter,
  limits: {
    fileSize: MAX_VERIFICATION_FILE_SIZE,
    files: MAX_VERIFICATION_FILES_PER_REQUEST,
  },
});

/**
 * Validates file buffer magic bytes to prevent MIME-type spoofing.
 */
export const validateFileMagicBytes = (buffer, mimeType) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return false;
  }

  const mime = (mimeType || '').toLowerCase();
  if (mime === 'application/pdf') {
    // %PDF-
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    // FF D8 FF
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === 'image/png') {
    // 89 50 4E 47 0D 0A 1A 0A
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  return false;
};

/**
 * Express middleware wrapper around multer for verification uploads so errors
 * return clean 400 JSON responses instead of unhandled 500s.
 * @param {'single'|'array'|'fields'} mode
 */
export const handleVerificationUpload = (mode = 'array') => {
  let uploader;
  if (mode === 'single') {
    uploader = uploadVerificationDocs.single('file');
  } else if (mode === 'fields') {
    uploader = uploadVerificationDocs.fields([
      { name: 'documents', maxCount: MAX_VERIFICATION_FILES_PER_REQUEST },
      { name: 'files', maxCount: MAX_VERIFICATION_FILES_PER_REQUEST },
      { name: 'file', maxCount: 1 },
    ]);
  } else {
    uploader = uploadVerificationDocs.array('documents', MAX_VERIFICATION_FILES_PER_REQUEST);
  }

  return (req, res, next) => {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('multipart/form-data')) {
      return next();
    }

    uploader(req, res, (err) => {
      if (!err) {
        // Normalize req.files to a flat array when using .fields()
        if (mode === 'fields' && req.files && !Array.isArray(req.files)) {
          req.files = [
            ...(req.files.documents || []),
            ...(req.files.files || []),
            ...(req.files.file || []),
          ];
        }
        return next();
      }

      if (err instanceof multer.MulterError) {
        let message = err.message;
        if (err.code === 'LIMIT_FILE_SIZE') {
          message = 'File size exceeds the 10 MB maximum limit per document.';
        } else if (err.code === 'LIMIT_FILE_COUNT') {
          message = `Too many files uploaded. Maximum ${MAX_VERIFICATION_FILES_PER_REQUEST} files allowed per request.`;
        }
        return res.status(400).json({
          success: false,
          error: 'BadRequest',
          message,
        });
      }

      return res.status(err.statusCode || 400).json({
        success: false,
        error: 'BadRequest',
        message: err.message || 'Invalid document upload.',
      });
    });
  };
};
