/**
 * fraud-engine.js - Phase 18: Anti-Fraud Monitoring & Risk Scoring Engine.
 *
 * Rules:
 *  - Uses risk scoring for admin investigation, NEVER as an automatic final rejection.
 *  - Never infers ethnicity, religion, health, personality, or other sensitive characteristics.
 *  - Supports admin review and trader appeal workflows.
 */

const db = require('../db');

function evaluateRiskForUser(user, context = {}) {
  const verifications = db.data.kyc_verifications || [];
  const payouts = db.data.payouts || [];
  const userKyc = verifications.find((k) => k.userId === user.id);
  const flags = [];
  let score = 0;

  // 1. Multiple accounts associated with same document fingerprint
  if (userKyc && userKyc.documentFingerprint) {
    const dupDocs = verifications.filter((k) => k.documentFingerprint === userKyc.documentFingerprint && k.userId !== user.id);
    if (dupDocs.length > 0) {
      score += 45;
      flags.push({ code: 'DUPLICATE_IDENTITY_DOCUMENT', severity: 'high', detail: `Document fingerprint matches ${dupDocs.length} other account(s).` });
    }
  }

  // 2. Repeated failed verification attempts
  if (userKyc && userKyc.attempts >= 3 && userKyc.status !== 'Verified') {
    score += 25;
    flags.push({ code: 'REPEATED_FAILED_VERIFICATION', severity: 'medium', detail: `${userKyc.attempts} verification attempts without pass.` });
  }

  // 3. Multiple identities using the same payout beneficiary details
  if (context.payoutDetails) {
    const sharedPayouts = payouts.filter((p) => p.details === context.payoutDetails && p.user_id !== user.id);
    if (sharedPayouts.length > 0) {
      score += 35;
      flags.push({ code: 'SHARED_PAYOUT_BENEFICIARY', severity: 'high', detail: 'Payout destination matches another trader account.' });
    }
  }

  // 4. Suspicious device / session / account takeover indicator
  if (context.unusualSessionChange) {
    score += 20;
    flags.push({ code: 'UNUSUAL_SESSION_ACTIVITY', severity: 'medium', detail: 'Unusual device or location change detected.' });
  }

  score = Math.min(100, score);

  if (flags.length > 0) {
    const alert = db.insert('fraud_alerts', {
      userId: user.id,
      email: user.email,
      riskScore: score,
      flags,
      status: 'OPEN_FOR_REVIEW', // Never auto-blocks without review
      appealSubmitted: false,
      appealText: '',
      resolutionNote: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    if (userKyc) {
      userKyc.riskFlags = flags.map((f) => f.code);
    }
    db.save();
    return { riskScore: score, flags, alert };
  }

  return { riskScore: score, flags: [], alert: null };
}

function submitAppeal(alertId, userId, appealText) {
  const alert = db.byId('fraud_alerts', alertId);
  if (!alert || alert.userId !== Number(userId)) {
    const err = new Error('Fraud alert not found');
    err.status = 404;
    throw err;
  }
  alert.appealSubmitted = true;
  alert.appealText = String(appealText || '').slice(0, 500);
  alert.status = 'APPEAL_PENDING';
  alert.updatedAt = new Date().toISOString();
  db.save();
  return alert;
}

function resolveAlert(alertId, status, note, adminId) {
  const alert = db.byId('fraud_alerts', alertId);
  if (!alert) {
    const err = new Error('Fraud alert not found');
    err.status = 404;
    throw err;
  }
  alert.status = status || 'RESOLVED_CLEARED';
  alert.resolutionNote = String(note || '');
  alert.resolvedBy = adminId;
  alert.updatedAt = new Date().toISOString();
  db.save();
  return alert;
}

module.exports = {
  evaluateRiskForUser,
  submitAppeal,
  resolveAlert
};
