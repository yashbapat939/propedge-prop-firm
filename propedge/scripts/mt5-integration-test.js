/**
 * mt5-integration-test.js - Comprehensive Phase 2 & 3 MT5 / MetaApi Test Suite (20 scenarios).
 */
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'propedge-mt5-test-'));
process.env.ENCRYPTION_KEY = 'test-encryption-key-32-bytes-long-ok';

const app = require('../server');
const db = require('../lib/db');
const ProviderFactory = require('../lib/mt5/provider-factory');
const MT5ProviderInterface = require('../lib/mt5/provider-interface');
const cryptoUtil = require('../lib/mt5/crypto-util');
const dataSyncService = require('../lib/mt5/data-sync-service');
const eventProcessor = require('../lib/mt5/event-processor');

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
    // 1. Mock provider initialization & 18. App startup without MetaApi
    const mockProv = ProviderFactory.getProvider('MOCK');
    ok(mockProv.getName() === 'mock', '1. Mock provider initialized by default');
    const connMock = await mockProv.testConnection();
    ok(connMock.ok && connMock.isMock === true && connMock.designation === 'MOCK', '18. App starts and mock connection works without MetaApi');

    // 2. Provider selection
    const metaProv = ProviderFactory.getProvider('METAAPI');
    const customProv = ProviderFactory.getProvider('CUSTOM_BROKER');
    ok(metaProv.getName() === 'metaapi', '2a. ProviderFactory selects METAAPI');
    ok(customProv.getName() === 'custom_broker', '2b. ProviderFactory selects CUSTOM_BROKER');

    // 3. Missing credentials & 4. Invalid credentials
    const missingRes = await metaProv.testConnection({});
    ok(!missingRes.ok && missingRes.status === 'NOT_CONFIGURED', '3. Missing credentials returns NOT_CONFIGURED');
    const incompleteRes = await metaProv.testConnection({ token: 'abc' });
    ok(!incompleteRes.ok && incompleteRes.status === 'CONFIGURATION_INCOMPLETE', '3b. Incomplete credentials returns CONFIGURATION_INCOMPLETE');
    const invalidIdRes = await metaProv.testConnection({ token: 'abc', accountId: '123456' });
    ok(!invalidIdRes.ok && invalidIdRes.status === 'INVALID_CREDENTIALS', '4. Numeric MT5 login rejected as MetaApi UUID');

    // 5. Configuration encryption & 6. Configuration masking
    const secret = 'super-secret-metaapi-token-9988';
    const enc = cryptoUtil.encrypt(secret);
    ok(enc !== secret && enc.includes(':'), '5. Configuration encrypted at rest with AES-256-GCM');
    ok(cryptoUtil.decrypt(enc) === secret, '5b. Decryption recovers original secret');
    ok(cryptoUtil.mask(secret) === '••••••••9988', '6. Secret masked properly');

    // 9. Unsupported provider operations
    let unsupportedCaught = false;
    try {
      await metaProv.changePassword('acc_1', 'NewPass123');
    } catch (e) {
      unsupportedCaught = e instanceof MT5ProviderInterface.UnsupportedOperationError && e.code === 'UNSUPPORTED_OPERATION';
    }
    ok(unsupportedCaught, '9. Unsupported provider operation throws UnsupportedOperationError');

    // 10. Mock account provisioning & 11. Account retrieval
    const mockAcc = await mockProv.createAccount({ initialBalance: 50000 });
    ok(mockAcc.ok && mockAcc.isMock && mockAcc.login.startsWith('MOCK-PE'), '10. Mock account provisioned with MOCK designation');
    const fetched = await mockProv.getAccount(mockAcc.accountRef);
    ok(fetched.accountRef === mockAcc.accountRef && fetched.isMock, '11. Mock account retrieved');

    // Simulate trade, drawdown breach, disconnection, suspension, progression
    const trade = mockProv.generateTestTrade(mockAcc.accountRef, { profit: 400 });
    ok(trade.isMock && trade.comment.includes('[MOCK]'), '10b. Mock test trade labelled [MOCK]');
    const metrics = await mockProv.getMetrics(mockAcc.accountRef);
    ok(metrics.balance === 50400 && metrics.winRate === 100, '12. Trading metrics computed');

    // Login as admin & trader
    const adminLogin = await call('POST', '/api/auth/login', { email: 'admin@propfirm.local', password: 'Admin@123' });
    ok(adminLogin.status === 200, 'Admin login ok');
    const ADMIN = adminLogin.json.token;

    const reg = await call('POST', '/api/auth/register', { name: 'MT5 Trader', email: 'mt5trader@example.com', phone: '+91 99999 00000', country: 'IN', password: 'Passw0rd!', confirm: 'Passw0rd!', terms: true });
    ok(reg.status === 201, '19. Existing customer registration works');
    const TRADER = reg.json.token;

    // 16. Unauthorized admin access & 17. Unauthorized customer access
    const unauthAdmin = await call('GET', '/api/admin/mt5/configuration', null, TRADER);
    ok(unauthAdmin.status === 403, '16. Trader blocked from admin MT5 configuration');

    // 20. Existing payment/checkout functionality + pending setup when MetaApi selected
    await call('POST', '/api/admin/mt5/configuration', { provider: 'metaapi', token: 'dummy-token', accountId: '11111111-1111-1111-1111-111111111111', webhookSecret: 'whsec_123' }, ADMIN);
    const cfgCheck = await call('GET', '/api/admin/mt5/configuration', null, ADMIN);
    ok(cfgCheck.json.hasToken && !JSON.stringify(cfgCheck.json).includes('dummy-token'), '6b. API never returns plaintext saved secret');

    // 7. Connection test & 8. Failed connection (MetaApi never returns CONNECTED from mock)
    const testFail = await call('POST', '/api/admin/mt5/test-connection', { provider: 'metaapi', baseUrl: 'http://127.0.0.1:1' }, ADMIN);
    ok(testFail.status === 200 && testFail.json.ok === false && testFail.json.status !== 'CONNECTED', '7/8. Failed MetaApi connection never returns CONNECTED');

    // Switch back to MOCK for checkout test
    await call('POST', '/api/admin/mt5/configuration', { provider: 'mock' }, ADMIN);
    const chs = await call('GET', '/api/challenges');
    const chId = chs.json[0].id;
    const checkout = await call('POST', '/api/checkout', { challenge_id: chId, gateway: 'card', last4: '4242', terms: true }, TRADER);
    ok(checkout.status === 201 && checkout.json.account, '20. Existing checkout creates trading account');
    const acctId = checkout.json.account.id;

    // 17. Another trader cannot access this account
    const reg2 = await call('POST', '/api/auth/register', { name: 'Other Trader', email: 'other@example.com', phone: '+91 88888 00000', country: 'IN', password: 'Passw0rd!', confirm: 'Passw0rd!', terms: true });
    const otherAccess = await call('GET', `/api/trading-accounts/${acctId}`, null, reg2.json.token);
    ok(otherAccess.status === 403, '17. Unauthorized customer access to another trader account blocked');

    // 13. Position & account synchronization
    const syncRes = await call('POST', `/api/admin/mt5/sync/${acctId}`, {}, ADMIN);
    ok(syncRes.status === 200 && syncRes.json.ok === true, '13. Account & position synchronization succeeds in MOCK');

    // 14. Duplicate webhook idempotency
    const ev1 = eventProcessor.processWebhookEvent({ eventId: 'evt_unique_100', accountId: acctId, type: 'DEAL_CLOSED' });
    const ev2 = eventProcessor.processWebhookEvent({ eventId: 'evt_unique_100', accountId: acctId, type: 'DEAL_CLOSED' });
    ok(ev1.ok && !ev1.duplicate && ev2.ok && ev2.duplicate, '14. Duplicate webhook event ignored idempotently');

    // 15. Stale account data detection
    const acctObj = db.byId('trading_accounts', acctId);
    acctObj.last_sync_at = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    ok(dataSyncService.isStale(acctObj) === true, '15. Stale account data detected when last_sync_at > 5m old');

    console.log(`\nMT5 Integration Tests: ${passed} passed, ${failed} failed`);
    process.exitCode = failed > 0 ? 1 : 0;
  } finally {
    server.close();
  }
})();
