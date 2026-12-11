# Eva-Ai: Provider Verification System — Backend & API Documentation

> **Version:** 1.0.0  
> **Base URL (Local):** `http://localhost:5000/api`  
> **Frontend Reference Branch:** `origin/feature/frontend`  
> **Private Storage Bucket:** `provider-verification-docs` (`public: false`)  
> **Database Migration:** `backend/src/db/migrations/20261210_provider_verification.sql`

---

## 1. Overview & Architecture

The Provider Verification System enables Eva-Ai to verify two distinct provider types without exposing sensitive identity data or documents on public endpoints:

1. **`GST_REGISTERED`** — Auditorium / venue owners and registered businesses verified manually via 15-character GSTIN (checked by admins on ClearTax / GST Portal; **no automated ClearTax API integration**).
2. **`FREELANCER`** — Individual providers verified via supporting documents (`PORTFOLIO`, `PAN`, `OTHER`, and optional `AADHAAR` only when genuinely necessary).

### Security & Privacy Principles
- **Private Storage Only:** All verification documents are stored in the private Supabase Storage bucket `provider-verification-docs` (`public: false`, 10 MB max per file, PDF/JPG/JPEG/PNG only, magic-byte verified).
- **Short-Lived Signed URLs:** Document previews/downloads use server-generated authenticated signed URLs valid for **300 seconds (5 minutes)**.
- **Public API Isolation:** Public endpoints (`GET /api/providers`, `GET /api/providers/:id`, `GET /api/providers/:id/verification-status`) expose **only** `{ verificationType, status, isVerified }` — never `gstin`, `documents`, `storage_path`, `adminRemarks`, or `rejectionReason`.
- **Role & Ownership Enforcement:** Providers cannot approve themselves, modify `verification_status`, or access/replace/delete another provider's documents (`403 Forbidden`).

---

## 2. Database Schema & Migration

Migration file: [`backend/src/db/migrations/20261210_provider_verification.sql`](file:///d:/eva.ai/Eva-Ai/backend/src/db/migrations/20261210_provider_verification.sql) (also mirrored idempotently in [`backend/src/db/schema.sql`](file:///d:/eva.ai/Eva-Ai/backend/src/db/schema.sql)).

### Table: `public.provider_verifications`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `provider_id` | `UUID` | `UNIQUE NOT NULL REFERENCES public.provider_profiles(id) ON DELETE CASCADE` |
| `verification_type` | `TEXT` | `NOT NULL CHECK (verification_type IN ('GST_REGISTERED', 'FREELANCER'))` |
| `gstin` | `TEXT` | Nullable; `CHECK (gstin IS NULL OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$')` |
| `verification_status` | `TEXT` | `NOT NULL DEFAULT 'NOT_SUBMITTED' CHECK (... IN ('NOT_SUBMITTED','PENDING','VERIFIED','REJECTED','RESUBMISSION_REQUIRED'))` |
| `gst_review_details` | `JSONB` | `NOT NULL DEFAULT '{}'::jsonb` (admin-entered ClearTax lookup notes) |
| `submitted_at` | `TIMESTAMPTZ` | Timestamp of latest submission/resubmission |
| `verified_at` | `TIMESTAMPTZ` | Timestamp when approved |
| `rejected_at` | `TIMESTAMPTZ` | Timestamp when rejected |
| `reviewed_at` | `TIMESTAMPTZ` | Timestamp of latest admin review |
| `reviewed_by` | `UUID` | `REFERENCES public.users(id) ON DELETE SET NULL` |
| `admin_review_notes` | `TEXT` | Internal admin remarks (never exposed publicly or to providers) |
| `rejection_reason` | `TEXT` | Shown to provider when `REJECTED` |
| `resubmission_instructions` | `TEXT` | Shown to provider when `RESUBMISSION_REQUIRED` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` (auto-updated trigger) |

### Table: `public.verification_documents`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` |
| `verification_id` | `UUID` | `REFERENCES public.provider_verifications(id) ON DELETE CASCADE` |
| `provider_id` | `UUID` | `NOT NULL REFERENCES public.provider_profiles(id) ON DELETE CASCADE` |
| `document_type` | `TEXT` | `NOT NULL CHECK (document_type IN ('PAN', 'AADHAAR', 'PORTFOLIO', 'OTHER'))` |
| `file_name` | `TEXT` | `NOT NULL` |
| `storage_path` | `TEXT` | `NOT NULL` (private bucket path; never a public URL) |
| `mime_type` | `TEXT` | `NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/jpg', 'image/png'))` |
| `file_size` | `BIGINT` | `NOT NULL CHECK (file_size > 0 AND file_size <= 10485760)` |
| `description` | `TEXT` | Optional document note from provider |
| `uploaded_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT true` (false when replaced/removed) |

### Table: `public.verification_audit_logs`
Records every submission, document action, and admin review (`id`, `verification_id`, `provider_id`, `admin_id`, `action`, `previous_status`, `new_status`, `review_notes`, `rejection_reason`, `resubmission_instructions`, `metadata`, `created_at`).

---

## 3. Verification Workflow State Machine

| From | To | Trigger / Actor |
| --- | --- | --- |
| `NOT_SUBMITTED` | `PENDING` | Provider (`POST /api/providers/verification/submit` or signup with `verificationType`) |
| `PENDING` | `VERIFIED` | Admin (`POST /api/admin/verifications/:providerId/approve` or `PATCH .../review`) |
| `PENDING` | `REJECTED` | Admin (`POST /api/admin/verifications/:providerId/reject` or `PATCH .../review`) |
| `PENDING` | `RESUBMISSION_REQUIRED` | Admin (`POST /api/admin/verifications/:providerId/request-resubmission` or `PATCH .../review`) |
| `RESUBMISSION_REQUIRED` | `PENDING` | Provider (`POST /api/providers/verification/resubmit` or `/submit`) |
| `REJECTED` | `PENDING` | Provider **ONLY** via explicit resubmission (`POST /api/providers/verification/resubmit` or `/submit` with `isResubmission: true`) |

---

## 4. Frontend Field Name Compatibility

| Frontend (`types/verification.ts`) | Backend DB / Accepted Input | Response DTO Field(s) |
| --- | --- | --- |
| `GST_REGISTERED` / `FREELANCER` | `verification_type` | `verificationType` |
| `NOT_SUBMITTED` / `PENDING` / `VERIFIED` / `REJECTED` / `RESUBMISSION_REQUIRED` | `verification_status` | `status`, `verificationStatus` |
| `PAN_CARD` | `PAN` (accepts both `PAN` & `PAN_CARD`) | `documentType: 'PAN_CARD'`, `canonicalDocumentType: 'PAN'` |
| `AADHAAR_CARD` | `AADHAAR` (accepts both `AADHAAR` & `AADHAAR_CARD`) | `documentType: 'AADHAAR_CARD'`, `canonicalDocumentType: 'AADHAAR'` |
| `PORTFOLIO_WORK_SAMPLES` | `PORTFOLIO` (accepts both `PORTFOLIO` & `PORTFOLIO_WORK_SAMPLES`) | `documentType: 'PORTFOLIO_WORK_SAMPLES'`, `canonicalDocumentType: 'PORTFOLIO'` |
| `OTHER_SUPPORTING_DOCUMENTS` | `OTHER` (accepts both `OTHER` & `OTHER_SUPPORTING_DOCUMENTS`) | `documentType: 'OTHER_SUPPORTING_DOCUMENTS'`, `canonicalDocumentType: 'OTHER'` |
| `fileType` | `mime_type` | `fileType`, `mimeType` |
| `previewUrl` | Generated signed URL (300s TTL) | `previewUrl`, `signedUrl` |
| `adminRemarks` | `admin_review_notes` | `adminRemarks`, `adminReviewNotes` *(admin responses only)* |
| `rejectionReason` | `rejection_reason` / `resubmission_instructions` | `rejectionReason`, `resubmissionInstructions` |
| `gstReviewDetails` | `gst_review_details` | `gstReviewDetails` |

---

## 5. Provider & Public Endpoints

### 5.1 Optional Verification During Provider Signup
- **Endpoint:** `POST /api/auth/register` or `POST /api/auth/register/provider`
- **Auth:** Public
- **Optional Fields Added:** `verificationType` (`GST_REGISTERED` | `FREELANCER`), `gstin` (required & validated if `GST_REGISTERED`).
- Existing registration payloads without `verificationType` continue to work unchanged.

### 5.2 Get Provider's Own Verification Status & Documents
- **Endpoint:** `GET /api/providers/verification`
- **Auth:** `Authorization: Bearer <provider_jwt>` (`requireProvider`)
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "verification": {
    "id": "b1f29a8d-7d5c-414b-a1a7-f6e1b2d3c4e5",
    "providerId": "a9e0f23c-1b2c-4d5e-8f9a-0b1c2d3e4f5a",
    "providerName": "Ananya Krishnan",
    "businessName": "Ananya Bridal Artistry",
    "category": "Makeup Artist",
    "verificationType": "FREELANCER",
    "status": "RESUBMISSION_REQUIRED",
    "verificationStatus": "RESUBMISSION_REQUIRED",
    "documents": [
      {
        "id": "d2c1b0a9-1234-4567-89ab-cdef01234567",
        "providerId": "a9e0f23c-1b2c-4d5e-8f9a-0b1c2d3e4f5a",
        "documentType": "PORTFOLIO_WORK_SAMPLES",
        "canonicalDocumentType": "PORTFOLIO",
        "document_type": "PORTFOLIO",
        "fileName": "bridal_lookbook_2026.pdf",
        "fileType": "application/pdf",
        "mimeType": "application/pdf",
        "fileSize": 2450120,
        "description": "2026 bridal lookbook",
        "previewUrl": "https://...supabase.co/storage/v1/object/sign/provider-verification-docs/...",
        "signedUrl": "https://...supabase.co/storage/v1/object/sign/provider-verification-docs/...",
        "uploadedAt": "2026-12-10T03:15:00.000Z",
        "isActive": true
      }
    ],
    "submittedAt": "2026-12-10T03:15:00.000Z",
    "reviewedAt": "2026-12-10T04:00:00.000Z",
    "resubmissionInstructions": "Please upload a clearer multi-page portfolio PDF.",
    "rejectionReason": "Please upload a clearer multi-page portfolio PDF."
  }
}
```
*(Note: `adminRemarks` is omitted from provider responses.)*

### 5.3 Submit Verification (GST or Freelancer)
- **Endpoint:** `POST /api/providers/verification/submit` (alias: `POST /api/providers/verification`)
- **Auth:** `Authorization: Bearer <provider_jwt>` (`requireProvider`)
- **GST Request (`application/json`):**
```json
{
  "verificationType": "GST_REGISTERED",
  "gstin": "32AABCM4821K1Z5"
}
```
- **Freelancer Request (`multipart/form-data`):**
  - `verificationType`: `"FREELANCER"`
  - `documents`: 1–10 files (`.pdf`, `.jpg`, `.jpeg`, `.png`, max 10 MB each)
  - `documentTypes`: JSON array or string (e.g., `["PORTFOLIO_WORK_SAMPLES","PAN_CARD"]`)
  - `descriptions`: JSON array or string (e.g., `["2026 Portfolio","PAN scan"]`)
- **Success Response (`200 OK`):** Returns `{ success: true, message, verification, data }`.
- **Errors:** `400 Bad Request` (invalid GSTIN, unsupported file/MIME/magic bytes, >10 MB, missing files), `403 Forbidden` (attempting to send `status: "VERIFIED"`, or `REJECTED` without `/resubmit`), `409 Conflict` (already `PENDING` or `VERIFIED`).

### 5.4 Explicit Resubmission
- **Endpoint:** `POST /api/providers/verification/resubmit`
- **Auth:** `Authorization: Bearer <provider_jwt>` (`requireProvider`)
- **Content-Type:** `multipart/form-data` or `application/json`
- Transitions `RESUBMISSION_REQUIRED → PENDING` or `REJECTED → PENDING`.
- Optional `replaceDocumentIds`: JSON array of existing document UUIDs to deactivate upon resubmission.

### 5.5 Upload Additional Documents
- **Endpoint:** `POST /api/providers/verification/documents`
- **Auth:** `Authorization: Bearer <provider_jwt>` (`requireProvider`)
- **Content-Type:** `multipart/form-data` (`documents` / `files` / `file`, `documentTypes` / `documentType`, `descriptions` / `description`)
- **Response (`201 Created`):** `{ success: true, message, documents: [...] }`

### 5.6 Replace Document
- **Endpoint:** `PUT /api/providers/verification/documents/:docId` (alias: `PATCH /api/providers/verification/documents/:docId/replace`)
- **Auth:** `Authorization: Bearer <provider_jwt>` (`requireProvider`)
- **Content-Type:** `multipart/form-data` (`file`, optional `documentType`, optional `description`)
- Enforces document ownership (`403 Forbidden` if owned by another provider). Deactivates old document (`is_active = false`) and stores replacement.

### 5.7 Delete Document
- **Endpoint:** `DELETE /api/providers/verification/documents/:docId`
- **Auth:** `Authorization: Bearer <provider_jwt>` (`requireProvider`)
- Soft-deactivates (`is_active = false`) the document if owned by the provider and not yet `VERIFIED`.

### 5.8 Get Signed URL for Own Document
- **Endpoint:** `GET /api/providers/verification/documents/:docId/url`
- **Auth:** `Authorization: Bearer <provider_jwt>` (`requireProvider`)
- **Response (`200 OK`):** `{ success: true, documentId, fileName, mimeType, signedUrl, expiresIn: 300 }`

### 5.9 Public Safe Verification Status
- **Endpoint:** `GET /api/providers/:id/verification-status` (also embedded as `provider.verification` in `GET /api/providers` & `GET /api/providers/:id`)
- **Auth:** Public
- **Response (`200 OK`):**
```json
{
  "success": true,
  "verification": {
    "verificationType": "GST_REGISTERED",
    "status": "VERIFIED",
    "isVerified": true
  }
}
```

---

## 6. Admin Verification Endpoints

All Admin routes require `Authorization: Bearer <admin_jwt>` (`authenticate` + `requireAdmin`). Non-admins receive `403 Forbidden`; missing tokens receive `401 Unauthorized`.

### 6.1 List & Filter Verification Requests
- **Endpoint:** `GET /api/admin/verifications`
- **Query Params:**
  - `status`: `ALL` | `PENDING` | `VERIFIED` | `REJECTED` | `RESUBMISSION_REQUIRED`
  - `type` (or `verificationType`): `ALL` | `GST_REGISTERED` | `FREELANCER`
  - `search`: matches provider name, business name, email, or GSTIN
  - `page` (default `1`), `limit` (default `100`)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "total": 1,
  "page": 1,
  "limit": 100,
  "totalPages": 1,
  "counts": {
    "ALL": 6,
    "GST_REGISTERED": 3,
    "FREELANCER": 3,
    "PENDING": 2,
    "VERIFIED": 2,
    "REJECTED": 1,
    "RESUBMISSION_REQUIRED": 1,
    "NOT_SUBMITTED": 0
  },
  "verifications": [ ... ]
}
```

### 6.2 Get Full Verification Details + Audit History
- **Endpoint:** `GET /api/admin/verifications/:providerId`
- **Provider ID Format:** Accepts UUID for either `provider_profiles.id` or `users.id` (`user_id`).
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "verification": {
    "id": "b1f29a8d-7d5c-414b-a1a7-f6e1b2d3c4e5",
    "providerId": "a9e0f23c-1b2c-4d5e-8f9a-0b1c2d3e4f5a",
    "providerName": "Vikramaditya Nair",
    "businessName": "Malabar Royal Banquets & Catering",
    "category": "Caterer",
    "email": "vikram@malabarroyal.in",
    "verificationType": "GST_REGISTERED",
    "status": "PENDING",
    "verificationStatus": "PENDING",
    "gstin": "32AABCM4821K1Z5",
    "gstReviewDetails": {
      "legalBusinessName": "Malabar Royal Hospitality Pvt Ltd",
      "tradeName": "Malabar Royal Banquets",
      "gstinStatus": "Active",
      "registrationDate": "2021-04-18",
      "taxpayerType": "Regular",
      "businessConstitution": "Private Limited Company",
      "registeredAddress": "Marine Drive, Kochi, Kerala"
    },
    "documents": [],
    "submittedAt": "2026-12-10T03:15:00.000Z",
    "createdAt": "2026-12-10T03:15:00.000Z",
    "updatedAt": "2026-12-10T03:15:00.000Z",
    "auditLogs": [
      {
        "id": "log-uuid",
        "adminId": null,
        "action": "SUBMITTED",
        "previousStatus": "NOT_SUBMITTED",
        "newStatus": "PENDING",
        "reviewNotes": null,
        "rejectionReason": null,
        "resubmissionInstructions": null,
        "metadata": {
          "verificationType": "GST_REGISTERED",
          "maskedGstin": "32***********1Z5"
        },
        "createdAt": "2026-12-10T03:15:00.000Z"
      }
    ]
  },
  "data": { "...same verification object..." }
}
```
*(Note: `GET /api/admin/providers/:id` also embeds this full `verification` object under `provider.verification`, and `GET /api/admin/providers` embeds a summary `verification` object on each provider item.)*

### 6.3 Get Short-Lived Signed URL for Admin Document Preview
- **Endpoint:** `GET /api/admin/verifications/:providerId/documents/:docId/url`
- **Response (`200 OK`):** `{ success: true, documentId, providerId, fileName, mimeType, signedUrl, expiresIn: 300 }`

### 6.4 Unified Admin Review Action
- **Endpoint:** `PATCH /api/admin/verifications/:providerId/review` (alias: `POST .../review`)
- **Request JSON:**
```json
{
  "status": "VERIFIED",
  "adminRemarks": "Manually checked on ClearTax; GSTIN Active.",
  "gstReviewDetails": {
    "legalBusinessName": "Malabar Royal Hospitality Pvt Ltd",
    "tradeName": "Malabar Royal Banquets",
    "gstinStatus": "Active",
    "registrationDate": "2021-04-18",
    "taxpayerType": "Regular",
    "businessConstitution": "Private Limited Company",
    "registeredAddress": "Marine Drive, Kochi, Kerala"
  }
}
```
- **Dedicated Convenience Endpoints:**
  - `POST /api/admin/verifications/:providerId/approve` — sets `VERIFIED`
  - `POST /api/admin/verifications/:providerId/reject` — sets `REJECTED` (requires `rejectionReason` or `reason`)
  - `POST /api/admin/verifications/:providerId/request-resubmission` — sets `RESUBMISSION_REQUIRED` (requires `resubmissionInstructions` or `rejectionReason` or `instructions`)

---

## 7. Remaining Manual Supabase & Frontend Coordination

### Manual Supabase Dashboard Configuration
1. Open the **Supabase SQL Editor** for your project and execute [`backend/src/db/migrations/20261210_provider_verification.sql`](file:///d:/eva.ai/Eva-Ai/backend/src/db/migrations/20261210_provider_verification.sql).
2. Confirm the private bucket `provider-verification-docs` is listed under **Storage** with **Public = OFF** (already provisioned via `backend/setup-verification-bucket.js`).

### Frontend Developer Coordination (`origin/feature/frontend`)
1. `frontend/src/utils/verificationStore.ts` currently uses an in-memory mock array (`INITIAL_MOCK_VERIFICATIONS`). Wire `frontend/src/api/api.ts` to call the new endpoints above:
   - `ProviderSignupPage.tsx`: Pass `verificationType` & `gstin` in `authApi.register(...)`, then if `FREELANCER`, upload `verificationDocs` via `POST /api/providers/verification/submit` (`FormData`) using the returned JWT token.
   - `ProviderVerificationCard.tsx`: Hydrate from `GET /api/providers/verification`; submit via `POST /api/providers/verification/submit` or `/resubmit`; replace docs via `PUT /api/providers/verification/documents/:docId`.
   - `AdminVerificationTab.tsx`: Fetch from `GET /api/admin/verifications`.
   - `AdminVerificationReviewPanel.tsx`: Fetch from `GET /api/admin/verifications/:providerId` and submit review via `PATCH /api/admin/verifications/:providerId/review`.
   - `ProviderDetailsPage.tsx`: Read `provider.verification` from `GET /api/providers/:id` (or `GET /api/providers/:id/verification-status`).
2. **Route Identifier Note:** `ProviderSignupPage.tsx` currently resolves `session.providerId` from `backendUser.id` (`users.id`), while `AdminProvidersPage` uses `provider_profiles.id`. The backend resolves **both** `provider_profiles.id` and `users.id` seamlessly across all verification endpoints.
