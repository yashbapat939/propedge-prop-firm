# Phase 18: Advanced Face Verification, Biometric KYC & Fraud Prevention Guide

## 1. Architecture Overview
PropEdge / BAPAT TRADER uses a privacy-first, third-party-provider KYC architecture (`propedge/lib/kyc/kyc-service.js` and `propedge/lib/kyc/fraud-engine.js`).
- **No Homemade Facial Recognition**: Live liveness, anti-photo spoofing, anti-video replay, screen replay, and multiple-face detection are delegated to accredited providers (`Sumsub`, `Onfido`, `Veriff`, or `mock_kyc` in sandbox).
- **Data Minimization**: Raw facial images and biometric templates are **never** stored in `data/db.json`. Only verification outcomes, salted document fingerprints, and provider reference IDs are persisted.

## 2. 10-Step Trader Verification Workflow
1. Account registration via email.
2. Email verification status tracking.
3. Personal information capture (`POST /api/kyc/personal-info`): full legal name, DOB, country, residential address, phone number, country code.
4. Eligible identity document selection by country (`passport`, `driving_licence`, `national_id`, `aadhaar`, `pan_card`, `emirates_id`) and expiry validation (`POST /api/kyc/submit-document`).
5. Explicit informed consent (`POST /api/kyc/consent`) before biometric processing.
6. Camera-based selfie & liveness session (`POST /api/kyc/start-session`) with positioning and lighting guidance.
7. Provider-side liveness & document-to-selfie face match.
8. Authenticated server-side webhook callback (`POST /api/webhooks/kyc` with HMAC-SHA256 signature verification).
9. Automatic status update (`Not Started`, `Pending`, `Verification in Progress`, `Verified`, `Rejected`, `Additional Information Required`, `Expired / Re-verification Required`).
10. Policy-based access control & manual review fallback (`POST /api/kyc/manual-review`).

## 3. Anti-Fraud Engine (`fraud-engine.js`)
- Computes risk scores (0–100) for admin investigation—never as an automatic final rejection and never inferring protected characteristics.
- Detects duplicate identity documents, repeated failed attempts, shared payout beneficiaries, and unusual session changes.
- Includes trader appeal (`POST /api/kyc/appeal`) and admin resolution (`POST /api/admin/kyc/fraud-alerts/:id/resolve`).

## 4. Privacy, Security & DPDP Act Compliance
- Informed consent recorded in `kyc_consents`.
- AES-256-GCM encryption for provider API keys and webhook secrets.
- Restricted access audit logging in `kyc_audit_logs`.
- User-initiated deletion (`DELETE /api/kyc/data`) and retention-based purging (`POST /api/admin/kyc/purge-expired`).
