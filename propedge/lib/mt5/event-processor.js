/**
 * event-processor.js - TradingEventProcessor
 * Handles incoming trading webhooks / events with HMAC verification and idempotency.
 */

const crypto = require('crypto');
const db = require('../db');

function verifyWebhookSignature(rawBody, signature, secret) {
  if (!secret) return false;
  if (!signature) return false;
  const expected = crypto.createHmac('sha256', String(secret)).update(String(rawBody || '')).digest('hex');
  const sigBuf = Buffer.from(String(signature).replace(/^sha256=/, ''), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

function processWebhookEvent(event = {}) {
  const eventId = String(event.eventId || event.id || '');
  if (!eventId) {
    return { ok: false, status: 'INVALID_EVENT', message: 'eventId is required for idempotency.' };
  }

  const existing = (db.data.trading_events || []).find((e) => e.externalEventId === eventId);
  if (existing) {
    return {
      ok: true,
      duplicate: true,
      status: 'DUPLICATE_IGNORED',
      eventId,
      message: 'Duplicate webhook event ignored idempotently.'
    };
  }

  const record = db.insert('trading_events', {
    accountId: event.accountId || null,
    provider: event.provider || 'metaapi',
    externalEventId: eventId,
    eventType: event.type || 'ACCOUNT_UPDATE',
    payload: event.payload || {},
    processedAt: new Date().toISOString()
  });

  db.save();
  return {
    ok: true,
    duplicate: false,
    status: 'PROCESSED',
    eventId,
    recordId: record.id
  };
}

module.exports = {
  verifyWebhookSignature,
  processWebhookEvent
};
