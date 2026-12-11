import { getSupabaseAdmin } from '../config/supabase.js';

/**
 * Upload a file buffer to Supabase Storage
 * @param {string} bucketName - The name of the bucket
 * @param {string} path - The path/filename to save as
 * @param {Buffer} fileBuffer - The file buffer from multer
 * @param {string} mimeType - The mime type of the file
 * @returns {Promise<string>} The public URL of the uploaded file
 */
export const uploadFileToStorage = async (bucketName, path, fileBuffer, mimeType) => {
  const adminClient = getSupabaseAdmin();
  
  const { data, error } = await adminClient.storage
    .from(bucketName)
    .upload(path, fileBuffer, {
      contentType: mimeType,
      upsert: true, // Overwrite if it already exists
    });

  if (error) {
    throw new Error('Supabase Storage upload failed: ' + error.message);
  }

  // Get the public URL
  const { data: publicUrlData } = adminClient.storage
    .from(bucketName)
    .getPublicUrl(path);

  return publicUrlData.publicUrl;
};

/**
 * Delete a file from Supabase Storage
 * @param {string} bucketName 
 * @param {string} path 
 */
export const deleteFileFromStorage = async (bucketName, path) => {
  const adminClient = getSupabaseAdmin();
  const { error } = await adminClient.storage
    .from(bucketName)
    .remove([path]);
    
  if (error) {
    console.warn(`[StorageService] Failed to delete file ${path}:`, error.message);
  }
};

/**
 * Upload a sensitive verification document buffer to a PRIVATE Supabase Storage bucket.
 * Never generates or returns a public URL.
 * @param {string} bucketName
 * @param {string} path
 * @param {Buffer} fileBuffer
 * @param {string} mimeType
 * @returns {Promise<{ storagePath: string }>}
 */
export const uploadPrivateFileToStorage = async (bucketName, path, fileBuffer, mimeType) => {
  const adminClient = getSupabaseAdmin();

  const { error } = await adminClient.storage
    .from(bucketName)
    .upload(path, fileBuffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (error) {
    throw new Error('Private storage upload failed: ' + error.message);
  }

  return { storagePath: path };
};

/**
 * Generate a short-lived authenticated signed URL for a private storage object.
 * @param {string} bucketName
 * @param {string} path
 * @param {number} expiresInSeconds - Defaults to 300 seconds (5 minutes)
 * @returns {Promise<{ signedUrl: string, expiresIn: number }>}
 */
export const createSignedUrlForPrivateFile = async (bucketName, path, expiresInSeconds = 300) => {
  const adminClient = getSupabaseAdmin();

  const { data, error } = await adminClient.storage
    .from(bucketName)
    .createSignedUrl(path, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error('Failed to generate signed document URL: ' + (error?.message || 'Unknown error'));
  }

  return {
    signedUrl: data.signedUrl,
    expiresIn: expiresInSeconds,
  };
};
