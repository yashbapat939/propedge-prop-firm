/**
 * ledger-service.js - Append-only financial ledger & Cashfree payment adapter.
 *
 * Financial ledger entries are strictly append-only (never updated or deleted).
 * Live Cashfree order creation requires CASHFREE_APP_ID and CASHFREE_SECRET_KEY.
 */

const crypto = require('crypto');
const db = require('../db');

function recordEntry(entry) {
  if (entry.idempotency_key) {
    const existing = db.data.financial_ledger.find((e) => e.idempotency_key === entry.idempotency_key);
    if (existing) return existing;
  }
  return db.insert('financial_ledger', {
    user_id: entry.user_id || null,
    account_id: entry.account_id || null,
    type: entry.type || 'CHALLENGE_FEE', // CHALLENGE_FEE | REFUND | PAYOUT_RESERVE | PAYOUT_RELEASE | PAYOUT_PAID
    amount: Number(Number(entry.amount || 0).toFixed(2)),
    currency: entry.currency || 'USD',
    provider: entry.provider || 'simulated',
    reference_id: entry.reference_id || null,
    idempotency_key: entry.idempotency_key || null,
    meta: entry.meta || {},
    immutable: true,
    created_at: new Date().toISOString()
  });
}

function verifyCashfreeWebhook(rawBody, signature, timestamp, secret) {
  if (!secret || !signature || !timestamp) return false;
  const payload = String(timestamp) + String(rawBody || '');
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(signature)));
  } catch (e) {
    return false;
  }
}

async function createCashfreeOrder({ orderId, amount, currency = 'INR', customer = {} }) {
  const appId = process.env.CASHFREE_APP_ID;
  const secret = process.env.CASHFREE_SECRET_KEY;
  if (!appId || !secret) {
    return {
      ok: false,
      provider: 'cashfree',
      mode: 'sandbox_gated',
      error: 'Cashfree live credentials (CASHFREE_APP_ID, CASHFREE_SECRET_KEY) are not configured.'
    };
  }
  const baseUrl = process.env.CASHFREE_ENV === 'production'
    ? 'https://api.cashfree.com/pg/orders'
    : 'https://sandbox.cashfree.com/pg/orders';

  const res = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-version': '2023-08-01',
      'x-client-id': appId,
      'x-client-secret': secret
    },
    body: JSON.stringify({
      order_id: orderId,
      order_amount: Number(amount),
      order_currency: currency,
      customer_details: {
        customer_id: String(customer.id || 'trader'),
        customer_email: customer.email || 'trader@propfirm.local',
        customer_phone: customer.phone || '9999999999'
      }
    }),
    signal: AbortSignal.timeout(8000)
  });
  const data = await res.json();
  if (!res.ok) return { ok: false, provider: 'cashfree', error: data.message || 'Cashfree API error', raw: data };
  return { ok: true, provider: 'cashfree', order: data };
}

module.exports = {
  recordEntry,
  verifyCashfreeWebhook,
  createCashfreeOrder
};
