/**
 * data-sync-service.js - TradingDataSyncService
 * Synchronizes balance, equity, positions, orders, and historical deals.
 * Supports WebSocket subscription prep with polling fallback, idempotency,
 * stale data detection, and connection health checks.
 *
 * CRITICAL RULE: Never mark an account as passed or failed when verified trading data is unavailable.
 */

const crypto = require('crypto');
const db = require('../db');
const ProviderFactory = require('./provider-factory');

const DEFAULT_STALE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

function logSync(entry) {
  return db.insert('synchronization_logs', Object.assign({
    syncId: 'sync_' + crypto.randomBytes(5).toString('hex'),
    timestamp: new Date().toISOString()
  }, entry));
}

function isStale(account, thresholdMs = DEFAULT_STALE_THRESHOLD_MS) {
  if (!account || !account.last_sync_at) return true;
  const ageMs = Date.now() - new Date(account.last_sync_at).getTime();
  return ageMs > thresholdMs;
}

function checkConnectionHealth(account, thresholdMs = DEFAULT_STALE_THRESHOLD_MS) {
  if (!account) return { healthy: false, status: 'MISSING_ACCOUNT' };
  const stale = isStale(account, thresholdMs);
  const connected = account.status === 'active' && account.provisioning_status !== 'CONNECTION_FAILED';
  return {
    accountId: account.id,
    provider: account.provider || 'mock',
    connected,
    stale,
    lastSyncAt: account.last_sync_at || null,
    status: !connected ? 'DISCONNECTED' : (stale ? 'STALE_DATA' : 'HEALTHY')
  };
}

/**
 * Synchronizes a single trading account with its provider.
 * Retries transient failures up to maxRetries.
 */
async function syncAccount(account, credentials = {}, options = {}) {
  const maxRetries = Number(options.maxRetries || 2);
  const providerName = account.provider || 'mock';
  const provider = ProviderFactory.getProvider(providerName);
  const accountRef = account.provider_account_ref || ('acc_' + account.id);

  let attempt = 0;
  let lastErr = null;

  while (attempt <= maxRetries) {
    attempt += 1;
    try {
      const info = await provider.getAccountInformation(accountRef, credentials);
      const hasVerifiedData = info && info.ok !== false && typeof info.balance === 'number' && typeof info.equity === 'number';

      if (!hasVerifiedData) {
        logSync({
          accountId: account.id,
          provider: providerName,
          status: 'DATA_UNAVAILABLE',
          verifiedDataAvailable: false,
          attempt,
          message: (info && info.message) || 'Verified trading data unavailable; account evaluation skipped.'
        });
        return {
          ok: false,
          verifiedDataAvailable: false,
          status: (info && info.status) || 'DATA_UNAVAILABLE',
          evaluationBlocked: true,
          message: 'Verified trading data unavailable. Account pass/fail state was not modified.'
        };
      }

      const positions = await provider.getPositions(accountRef, credentials);
      const deals = await provider.getHistoricalTrades(accountRef, options.fromDate, options.toDate, credentials);

      // Idempotent deal ingestion
      const existingDeals = db.data.trading_events || [];
      let newDealsCount = 0;
      for (const deal of (Array.isArray(deals) ? deals : [])) {
        const externalId = String(deal.id || deal.ticket || '');
        if (!externalId) continue;
        const dup = existingDeals.find((e) => e.accountId === account.id && e.externalEventId === externalId);
        if (!dup) {
          db.insert('trading_events', {
            accountId: account.id,
            provider: providerName,
            externalEventId: externalId,
            eventType: 'DEAL_SYNC',
            payload: deal,
            processedAt: new Date().toISOString()
          });
          newDealsCount += 1;
        }
      }

      account.balance = info.balance;
      account.equity = info.equity;
      account.last_sync_at = new Date().toISOString();
      account.open_positions_count = Array.isArray(positions) ? positions.length : 0;

      db.insert('trading_metrics', {
        accountId: account.id,
        provider: providerName,
        balance: info.balance,
        equity: info.equity,
        margin: info.margin || 0,
        freeMargin: info.freeMargin || info.equity,
        floatingPnl: info.floatingPnl || 0,
        openPositions: account.open_positions_count,
        recordedAt: account.last_sync_at
      });

      logSync({
        accountId: account.id,
        provider: providerName,
        status: 'SYNCED',
        verifiedDataAvailable: true,
        newDealsCount,
        openPositions: account.open_positions_count,
        attempt
      });

      db.save();
      return {
        ok: true,
        verifiedDataAvailable: true,
        balance: account.balance,
        equity: account.equity,
        positions,
        newDealsCount,
        lastSyncAt: account.last_sync_at
      };
    } catch (err) {
      lastErr = err;
    }
  }

  logSync({
    accountId: account.id,
    provider: providerName,
    status: 'SYNC_FAILED',
    verifiedDataAvailable: false,
    attempt,
    message: lastErr ? lastErr.message : 'Unknown sync error'
  });

  return {
    ok: false,
    verifiedDataAvailable: false,
    status: 'SYNC_FAILED',
    evaluationBlocked: true,
    message: lastErr ? lastErr.message : 'Sync failed'
  };
}

module.exports = {
  syncAccount,
  isStale,
  checkConnectionHealth,
  logSync,
  DEFAULT_STALE_THRESHOLD_MS
};
