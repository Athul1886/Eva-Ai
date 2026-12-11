import { getSupabaseAdmin } from './src/config/supabase.js';

const BUCKET_NAME = 'provider-verification-docs';

export async function setupVerificationBucket() {
  const adminClient = getSupabaseAdmin();

  const { data: buckets, error: listError } = await adminClient.storage.listBuckets();
  if (listError) {
    console.error('[VerificationBucket] Error listing buckets:', listError.message);
    process.exit(1);
  }

  const bucketConfig = {
    public: false,
    allowedMimeTypes: ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'],
    fileSizeLimit: 10 * 1024 * 1024, // 10 MB
  };

  const exists = buckets.find((b) => b.name === BUCKET_NAME);
  if (!exists) {
    const { data, error } = await adminClient.storage.createBucket(BUCKET_NAME, bucketConfig);
    if (error) {
      console.error('[VerificationBucket] Error creating private bucket:', error.message);
      process.exit(1);
    }
    console.log('[VerificationBucket] Private bucket created successfully:', data);
  } else {
    const { data, error } = await adminClient.storage.updateBucket(BUCKET_NAME, bucketConfig);
    if (error) {
      console.error('[VerificationBucket] Error updating bucket:', error.message);
      process.exit(1);
    }
    console.log('[VerificationBucket] Private bucket verified/updated:', BUCKET_NAME, data);
  }
}

setupVerificationBucket().catch((err) => {
  console.error('[VerificationBucket] Fatal error:', err);
  process.exit(1);
});
