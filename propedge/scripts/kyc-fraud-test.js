/**
 * kyc-fraud-test.js - Phase 18 Biometric KYC & Anti-Fraud Test Suite (15 scenarios).
 */
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'propedge-kyc-test-'));

const app = require('../server');
const db = require('../lib/db');
const kycService = require('../lib/kyc/kyc-service');
const fraudEngine = require('../lib/kyc/fraud-engine');

let base, passed = 0, failed = 0;
function ok(cond, msg) {
  if (cond) { passed++; } else { failed++; console.log('  FAIL: ' + msg); }
}

async function call(method, url, body, token, extraHeaders = {}) {
  const res = await fetch(base + url, {
    method,
    headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}, extraHeaders),
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null;
  try { json = await res.json(); } catch (e) { /* no body */ }
  return { status: res.status, json };
}

(async () => {
  const server = app.listen(0);
  base = 'http://127.0.0.1:' + server.address().port;

  try {
    const adminLogin = await call('POST', '/api/auth/login', { email: 'admin@propfirm.local', password: 'Admin@123' });
    const ADMIN = adminLogin.json.token;

    const reg = await call('POST', '/api/auth/register', { name: 'KYC Trader', email: 'kyctrader@example.com', phone: '+91 98765 11111', country: 'IN', password: 'Passw0rd!', confirm: 'Passw0rd!', terms: true });
    const TRADER = reg.json.token;
    const uid = reg.json.user.id;

    // 1. Consent required before document/liveness
    const noConsent = await call('POST', '/api/kyc/submit-document', { documentType: 'passport', documentNumber: 'P12345' }, TRADER);
    ok(noConsent.status === 400, '1. Informed consent enforced before biometric/document processing');

    const consentRes = await call('POST', '/api/kyc/consent', { accepted: true }, TRADER);
    ok(consentRes.status === 200 && consentRes.json.verification.consentGranted, '2. Consent recorded');

    // Personal info
    const piRes = await call('POST', '/api/kyc/personal-info', {
      fullLegalName: 'Yash Bapat',
      dateOfBirth: '1998-05-10',
      country: 'IN',
      residentialAddress: '123 MG Road, Pune',
      phoneNumber: '9876511111',
      countryCode: '+91'
    }, TRADER);
    ok(piRes.status === 200 && piRes.json.verification.status === 'Pending', '3. Personal info saved');

    // 4. Expired identity document rejected
    const expDoc = await call('POST', '/api/kyc/submit-document', { documentType: 'passport', documentNumber: 'EXP111', expiresAt: '2020-01-01' }, TRADER);
    ok(expDoc.status === 400, '4. Expired identity document rejected');

    // 5. Valid document submitted (no raw image stored, only fingerprint)
    const validDoc = await call('POST', '/api/kyc/submit-document', { documentType: 'passport', documentNumber: 'IND998877', expiresAt: '2030-12-31' }, TRADER);
    ok(validDoc.status === 200 && validDoc.json.verification.documentFingerprint, '5. Valid document stored as hash fingerprint only');

    // 6. Start live camera liveness session
    const sess = await call('POST', '/api/kyc/start-session', {}, TRADER);
    ok(sess.status === 200 && sess.json.session.providerRef, '6. Live liveness session started');
    const providerRef = sess.json.session.providerRef;

    // 7. Webhook signature verification failure
    await call('POST', '/api/admin/kyc/settings', { webhookSecret: 'kyc_wh_secret_123' }, ADMIN);
    const badSig = await call('POST', '/api/webhooks/kyc', { providerRef, outcome: 'VERIFIED' }, null, { 'x-kyc-signature': 'bad_sig' });
    ok(badSig.status === 401, '7. Webhook signature failure returns 401');

    // 8. Failed liveness / photo spoofing webhook
    const payloadSpoof = { providerRef, outcome: 'REJECTED', livenessStatus: 'FAILED_PHOTO_SPOOF', faceMatchStatus: 'MISMATCH', reason: 'Photo spoofing detected' };
    const sigSpoof = crypto.createHmac('sha256', 'kyc_wh_secret_123').update(JSON.stringify(payloadSpoof)).digest('hex');
    const spoofRes = await call('POST', '/api/webhooks/kyc', payloadSpoof, null, { 'x-kyc-signature': sigSpoof });
    ok(spoofRes.status === 200 && spoofRes.json.verification.status === 'Rejected', '8. Failed liveness/spoof updates status to Rejected');

    // 9. Successful face verification webhook
    const payloadOk = { providerRef, outcome: 'VERIFIED', livenessStatus: 'PASSED', faceMatchStatus: 'MATCHED' };
    const sigOk = crypto.createHmac('sha256', 'kyc_wh_secret_123').update(JSON.stringify(payloadOk)).digest('hex');
    const okRes = await call('POST', '/api/webhooks/kyc', payloadOk, null, { 'x-kyc-signature': sigOk });
    ok(okRes.status === 200 && okRes.json.verification.status === 'Verified', '9. Successful face verification updates status to Verified');

    // 10. Duplicate identity detection via Anti-Fraud Engine
    const reg2 = await call('POST', '/api/auth/register', { name: 'Dup Trader', email: 'duptrader@example.com', phone: '+91 98765 22222', country: 'IN', password: 'Passw0rd!', confirm: 'Passw0rd!', terms: true });
    await call('POST', '/api/kyc/consent', { accepted: true }, reg2.json.token);
    await call('POST', '/api/kyc/personal-info', { fullLegalName: 'Dup User', dateOfBirth: '1998-05-10', country: 'IN', residentialAddress: 'Pune', phoneNumber: '9876522222', countryCode: '+91' }, reg2.json.token);
    const dupDoc = await call('POST', '/api/kyc/submit-document', { documentType: 'passport', documentNumber: 'IND998877', expiresAt: '2030-12-31' }, reg2.json.token);
    ok(dupDoc.json.riskAssessment.riskScore >= 45 && dupDoc.json.riskAssessment.flags.some((f) => f.code === 'DUPLICATE_IDENTITY_DOCUMENT'), '10. Duplicate identity flagged by fraud engine');

    // 11. Manual review fallback & Admin re-verification
    const manRes = await call('POST', '/api/kyc/manual-review', { reason: 'Camera permission denied' }, reg2.json.token);
    ok(manRes.status === 200 && manRes.json.verification.manualReviewRequested, '11. Manual review fallback works');
    const kycId = manRes.json.verification.id;
    const reverify = await call('POST', `/api/admin/kyc/verifications/${kycId}/action`, { action: 'reverify', reason: 'Retry needed' }, ADMIN);
    ok(reverify.status === 200 && reverify.json.verification.status === 'Expired / Re-verification Required', '12. Admin re-verification works');

    // 13. Fraud appeal workflow
    const alerts = await call('GET', '/api/admin/kyc/fraud-alerts', null, ADMIN);
    ok(alerts.json.length > 0, '13a. Fraud alert visible to admin');
    const appeal = await call('POST', '/api/kyc/appeal', { alertId: alerts.json[0].id, appealText: 'Legitimate family member' }, reg2.json.token);
    ok(appeal.status === 200 && appeal.json.alert.status === 'APPEAL_PENDING', '13b. Trader appeal submitted');

    // 14. Admin KYC settings secret masking
    const settingsGet = await call('GET', '/api/admin/kyc/settings', null, ADMIN);
    ok(settingsGet.json.hasWebhookSecret && !JSON.stringify(settingsGet.json).includes('kyc_wh_secret_123'), '14. KYC secrets never exposed in plaintext');

    // 15. Data retention & deletion
    const delRes = await call('DELETE', '/api/kyc/data', null, TRADER);
    ok(delRes.status === 200 && delRes.json.deletedRecords >= 1, '15. User biometric/KYC data deleted on request');

    console.log(`\nKYC & Fraud Tests: ${passed} passed, ${failed} failed`);
    process.exitCode = failed > 0 ? 1 : 0;
  } finally {
    server.close();
  }
})();
