-- ==============================================================================
-- Eva-Ai: Provider Verification System Migration (Idempotent / Rerun-Safe)
-- Date: 2026-12-10
-- Description:
--   Adds provider_verifications, verification_documents, and verification_audit_logs
--   tables with indexes, triggers, RLS policies, and private storage bucket policies.
--   Does NOT modify or duplicate existing provider_profiles or users tables.
-- ==============================================================================

-- 1. PROVIDER VERIFICATIONS TABLE
CREATE TABLE IF NOT EXISTS public.provider_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID UNIQUE NOT NULL REFERENCES public.provider_profiles(id) ON DELETE CASCADE,
    verification_type TEXT NOT NULL CHECK (verification_type IN ('GST_REGISTERED', 'FREELANCER')),
    gstin TEXT CHECK (
        gstin IS NULL OR
        gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$'
    ),
    verification_status TEXT NOT NULL DEFAULT 'NOT_SUBMITTED' CHECK (
        verification_status IN (
            'NOT_SUBMITTED',
            'PENDING',
            'VERIFIED',
            'REJECTED',
            'RESUBMISSION_REQUIRED'
        )
    ),
    gst_review_details JSONB NOT NULL DEFAULT '{}'::jsonb,
    submitted_at TIMESTAMPTZ,
    verified_at TIMESTAMPTZ,
    rejected_at TIMESTAMPTZ,
    reviewed_at TIMESTAMPTZ,
    reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    admin_review_notes TEXT,
    rejection_reason TEXT,
    resubmission_instructions TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for provider_verifications
CREATE UNIQUE INDEX IF NOT EXISTS idx_provider_verifications_provider_id
    ON public.provider_verifications(provider_id);
CREATE INDEX IF NOT EXISTS idx_provider_verifications_status
    ON public.provider_verifications(verification_status);
CREATE INDEX IF NOT EXISTS idx_provider_verifications_type
    ON public.provider_verifications(verification_type);
CREATE INDEX IF NOT EXISTS idx_provider_verifications_status_type
    ON public.provider_verifications(verification_status, verification_type);
CREATE INDEX IF NOT EXISTS idx_provider_verifications_submitted_at
    ON public.provider_verifications(submitted_at DESC);

-- Automatic updated_at trigger
DROP TRIGGER IF EXISTS update_provider_verifications_updated_at ON public.provider_verifications;
CREATE TRIGGER update_provider_verifications_updated_at
    BEFORE UPDATE ON public.provider_verifications
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 2. VERIFICATION DOCUMENTS TABLE (Private Storage References Only)
CREATE TABLE IF NOT EXISTS public.verification_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    verification_id UUID REFERENCES public.provider_verifications(id) ON DELETE CASCADE,
    provider_id UUID NOT NULL REFERENCES public.provider_profiles(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL CHECK (document_type IN ('PAN', 'AADHAAR', 'PORTFOLIO', 'OTHER')),
    file_name TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    mime_type TEXT NOT NULL CHECK (
        mime_type IN ('application/pdf', 'image/jpeg', 'image/jpg', 'image/png')
    ),
    file_size BIGINT NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
    description TEXT,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_active BOOLEAN NOT NULL DEFAULT true
);

-- Indexes for verification_documents
CREATE INDEX IF NOT EXISTS idx_verification_documents_provider_id
    ON public.verification_documents(provider_id);
CREATE INDEX IF NOT EXISTS idx_verification_documents_verification_id
    ON public.verification_documents(verification_id);
CREATE INDEX IF NOT EXISTS idx_verification_documents_active
    ON public.verification_documents(provider_id, is_active);
CREATE INDEX IF NOT EXISTS idx_verification_documents_type
    ON public.verification_documents(document_type);

-- 3. VERIFICATION AUDIT LOGS TABLE (Immutable Admin & Submission History)
CREATE TABLE IF NOT EXISTS public.verification_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    verification_id UUID NOT NULL REFERENCES public.provider_verifications(id) ON DELETE CASCADE,
    provider_id UUID NOT NULL REFERENCES public.provider_profiles(id) ON DELETE CASCADE,
    admin_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    action TEXT NOT NULL CHECK (
        action IN (
            'SUBMITTED',
            'RESUBMITTED',
            'VERIFIED',
            'REJECTED',
            'RESUBMISSION_REQUIRED',
            'DOCUMENT_UPLOADED',
            'DOCUMENT_REPLACED',
            'DOCUMENT_REMOVED'
        )
    ),
    previous_status TEXT,
    new_status TEXT NOT NULL,
    review_notes TEXT,
    rejection_reason TEXT,
    resubmission_instructions TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_verification_audit_logs_verification_id
    ON public.verification_audit_logs(verification_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_verification_audit_logs_provider_id
    ON public.verification_audit_logs(provider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_verification_audit_logs_admin_id
    ON public.verification_audit_logs(admin_id);

-- 4. ROW LEVEL SECURITY (RLS) POLICIES
ALTER TABLE public.provider_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_audit_logs ENABLE ROW LEVEL SECURITY;

-- Providers can view only their own verification record
DROP POLICY IF EXISTS "Providers can view own verification" ON public.provider_verifications;
CREATE POLICY "Providers can view own verification"
    ON public.provider_verifications FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.provider_profiles p
            WHERE p.id = provider_verifications.provider_id
              AND p.user_id = auth.uid()
        )
    );

-- Admins can view and manage all verification records
DROP POLICY IF EXISTS "Admins can manage all verifications" ON public.provider_verifications;
CREATE POLICY "Admins can manage all verifications"
    ON public.provider_verifications FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.role = 'admin'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.role = 'admin'
        )
    );

-- Providers can view only their own verification documents
DROP POLICY IF EXISTS "Providers can view own verification documents" ON public.verification_documents;
CREATE POLICY "Providers can view own verification documents"
    ON public.verification_documents FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.provider_profiles p
            WHERE p.id = verification_documents.provider_id
              AND p.user_id = auth.uid()
        )
    );

-- Admins can view and manage all verification documents
DROP POLICY IF EXISTS "Admins can manage all verification documents" ON public.verification_documents;
CREATE POLICY "Admins can manage all verification documents"
    ON public.verification_documents FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.role = 'admin'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.role = 'admin'
        )
    );

-- Audit logs: Admins only (read-only)
DROP POLICY IF EXISTS "Admins can view verification audit logs" ON public.verification_audit_logs;
CREATE POLICY "Admins can view verification audit logs"
    ON public.verification_audit_logs FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.role = 'admin'
        )
    );

-- 5. PRIVATE STORAGE BUCKET & STORAGE RLS POLICIES
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'provider-verification-docs',
    'provider-verification-docs',
    false,
    10485760,
    ARRAY['application/pdf', 'image/jpeg', 'image/jpg', 'image/png']
)
ON CONFLICT (id) DO UPDATE SET
    public = false,
    file_size_limit = 10485760,
    allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];

-- Restrict direct storage object reads to document owner or admin (backend uses signed URLs)
DROP POLICY IF EXISTS "Providers can read own verification files" ON storage.objects;
CREATE POLICY "Providers can read own verification files"
    ON storage.objects FOR SELECT
    USING (
        bucket_id = 'provider-verification-docs'
        AND EXISTS (
            SELECT 1 FROM public.provider_profiles p
            WHERE p.user_id = auth.uid()
              AND (storage.foldername(name))[1] = 'providers'
              AND (storage.foldername(name))[2] = p.id::text
        )
    );

DROP POLICY IF EXISTS "Admins can read all verification files" ON storage.objects;
CREATE POLICY "Admins can read all verification files"
    ON storage.objects FOR SELECT
    USING (
        bucket_id = 'provider-verification-docs'
        AND EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.role = 'admin'
        )
    );
