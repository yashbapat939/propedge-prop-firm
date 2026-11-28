/**
 * account-service.js - Trading account provisioning & MT5 integration manager for PropEdge.
 * Coordinates ProviderFactory, secure credentials, connection tests, provisioning, and sync.
 */

const db = require('../db');
const cryptoUtil = require('./crypto-util');
const ProviderFactory = require('./provider-factory');
const provisioningService = require('./provisioning-service');
const dataSyncService = require('./data-sync-service');

function getProvider(name) {
  const cfg = getStoredConfig();
  const providerName = name || (cfg && cfg.provider) || process.env.TRADING_PROVIDER || 'mock';
  return ProviderFactory.getProvider(providerName);
}

function getStoredConfig() {
  const list = db.data.provider_configs || [];
  return list.find((c) => c.active !== false) || null;
}

/**
 * Returns provider configuration for frontend display (secrets ALWAYS masked).
 */
function getPublicConfig() {
  const cfg = getStoredConfig();
  if (!cfg) {
    return {
      provider: 'mock',
      environment: 'DEMO',
      integrationEnabled: false,
      integrationMode: 'NOT CONFIGURED',
      baseUrl: 'https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai',
      brokerName: '',
      server: '',
      serverGroup: 'demo\\forex',
      accountGroup: 'demo\\forex',
      tradingSymbols: 'EURUSD,GBPUSD,XAUUSD,XAGUSD,BTCUSD,ETHUSD',
      accountType: 'DEMO',
      provisioningMethod: 'admin_assisted',
      currency: 'USD',
      defaultLeverage: 100,
      defaultBalance: 10000,
      retryCount: 3,
      autoProvisioning: false,
      adminAssistedProvisioning: true,
      accountCreationVerified: false,
      hasToken: false,
      tokenMasked: '',
      hasWebhookSecret: false,
      webhookSecretMasked: '',
      hasAccountId: false,
      accountId: '',
      status: 'DISCONNECTED',
      connectionStatus: 'NOT CONFIGURED',
      provisioningStatus: 'DISABLED',
      lastTestResult: null,
      updatedAt: null
    };
  }

  return {
    id: cfg.id,
    provider: cfg.provider || 'mock',
    environment: cfg.environment || 'DEMO',
    integrationEnabled: !!cfg.integrationEnabled,
    integrationMode: cfg.integrationEnabled ? (cfg.environment || 'DEMO') : 'NOT CONFIGURED',
    baseUrl: cfg.baseUrl || 'https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai',
    brokerName: cfg.brokerName || '',
    server: cfg.server || '',
    serverGroup: cfg.serverGroup || cfg.accountGroup || '',
    accountGroup: cfg.accountGroup || cfg.serverGroup || '',
    tradingSymbols: cfg.tradingSymbols || 'EURUSD,GBPUSD,XAUUSD,XAGUSD,BTCUSD,ETHUSD',
    accountType: cfg.accountType || 'DEMO',
    provisioningMethod: cfg.provisioningMethod || (cfg.autoProvisioning ? 'automatic' : 'admin_assisted'),
    currency: cfg.currency || 'USD',
    defaultLeverage: cfg.defaultLeverage || 100,
    defaultBalance: cfg.defaultBalance || 10000,
    retryCount: cfg.retryCount != null ? cfg.retryCount : 3,
    autoProvisioning: !!cfg.autoProvisioning,
    adminAssistedProvisioning: cfg.adminAssistedProvisioning !== false,
    accountCreationVerified: !!cfg.accountCreationVerified,
    hasToken: !!cfg.encryptedToken,
    tokenMasked: cfg.encryptedToken ? cryptoUtil.mask(cryptoUtil.decrypt(cfg.encryptedToken)) : '',
    hasWebhookSecret: !!cfg.encryptedWebhook,
    webhookSecretMasked: cfg.encryptedWebhook ? cryptoUtil.mask(cryptoUtil.decrypt(cfg.encryptedWebhook)) : '',
    hasAccountId: !!cfg.accountId,
    accountId: cfg.accountId || '',
    status: cfg.connectionStatus || 'DISCONNECTED',
    connectionStatus: cfg.connectionStatus || 'DISCONNECTED',
    provisioningStatus: cfg.autoProvisioning ? 'ENABLED' : 'DISABLED',
    lastTestResult: cfg.lastTestResult || null,
    lastTestedAt: cfg.lastTestedAt || null,
    updatedAt: cfg.updatedAt || null
  };
}

/**
 * Saves or updates MT5 configuration with AES-256-GCM encryption for sensitive secrets.
 */
function saveConfig(input = {}, adminId) {
  const existing = getStoredConfig();
  const provider = ProviderFactory.normalizeMode(input.provider || (existing && existing.provider) || 'mock') || 'mock';
  const environment = String(input.environment || (existing && existing.environment) || 'DEMO').toUpperCase();

  // Require explicit confirmation before activating LIVE infrastructure
  if (environment === 'LIVE' && input.integrationEnabled && !input.confirmLive) {
    const err = new Error('Explicit confirmation (confirmLive: true) is required before activating LIVE trading infrastructure.');
    err.status = 400;
    throw err;
  }

  const token = input.token ? String(input.token).trim() : null;
  const webhookSecret = input.webhookSecret ? String(input.webhookSecret).trim() : null;

  let encryptedToken = existing ? existing.encryptedToken : null;
  if (token) encryptedToken = cryptoUtil.encrypt(token);

  let encryptedWebhook = existing ? existing.encryptedWebhook : null;
  if (webhookSecret) encryptedWebhook = cryptoUtil.encrypt(webhookSecret);

  const autoProvisioning = input.autoProvisioning !== undefined
    ? !!input.autoProvisioning
    : (existing ? !!existing.autoProvisioning : false);

  const accountCreationVerified = input.accountCreationVerified !== undefined
    ? !!input.accountCreationVerified
    : (existing ? !!existing.accountCreationVerified : false);

  // Keep automatic provisioning disabled until provider's account creation capability is verified (unless mock)
  const effectiveAutoProvisioning = provider === 'mock'
    ? autoProvisioning
    : (autoProvisioning && accountCreationVerified);

  const record = {
    provider,
    environment,
    integrationEnabled: input.integrationEnabled !== undefined ? !!input.integrationEnabled : (existing ? !!existing.integrationEnabled : false),
    baseUrl: input.baseUrl || (existing ? existing.baseUrl : 'https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai'),
    accountId: input.accountId != null ? String(input.accountId).trim() : (existing ? existing.accountId : ''),
    brokerName: input.brokerName != null ? String(input.brokerName).trim() : (existing ? existing.brokerName : ''),
    server: input.server != null ? String(input.server).trim() : (existing ? existing.server : ''),
    serverGroup: input.serverGroup != null ? String(input.serverGroup).trim() : (input.accountGroup != null ? String(input.accountGroup).trim() : (existing ? existing.serverGroup : '')),
    accountGroup: input.accountGroup != null ? String(input.accountGroup).trim() : (input.serverGroup != null ? String(input.serverGroup).trim() : (existing ? existing.accountGroup : '')),
    tradingSymbols: input.tradingSymbols != null ? String(input.tradingSymbols).trim() : (existing ? existing.tradingSymbols : 'EURUSD,GBPUSD,XAUUSD,XAGUSD,BTCUSD,ETHUSD'),
    accountType: input.accountType || (existing ? existing.accountType : 'DEMO'),
    provisioningMethod: input.provisioningMethod || (effectiveAutoProvisioning ? 'automatic' : 'admin_assisted'),
    currency: input.currency || (existing ? existing.currency : 'USD'),
    defaultLeverage: Number(input.defaultLeverage || (existing ? existing.defaultLeverage : 100)),
    defaultBalance: Number(input.defaultBalance || (existing ? existing.defaultBalance : 10000)),
    retryCount: Number(input.retryCount != null ? input.retryCount : (existing && existing.retryCount != null ? existing.retryCount : 3)),
    autoProvisioning: effectiveAutoProvisioning,
    adminAssistedProvisioning: input.adminAssistedProvisioning !== undefined ? !!input.adminAssistedProvisioning : (existing ? existing.adminAssistedProvisioning !== false : true),
    accountCreationVerified,
    encryptedToken,
    encryptedWebhook,
    connectionStatus: existing ? existing.connectionStatus : 'DISCONNECTED',
    lastTestResult: existing ? existing.lastTestResult : null,
    lastTestedAt: existing ? existing.lastTestedAt : null,
    updatedAt: new Date().toISOString(),
    updatedBy: adminId || 1,
    active: true
  };

  if (existing) {
    Object.assign(existing, record);
  } else {
    db.insert('provider_configs', record);
  }

  db.insert('audit_logs', {
    adminId: adminId || 1,
    action: 'UPDATE_MT5_CONFIG',
    target: record.provider,
    timestamp: new Date().toISOString(),
    metadata: {
      provider: record.provider,
      environment: record.environment,
      server: record.server,
      autoProvisioning: record.autoProvisioning,
      integrationEnabled: record.integrationEnabled
    }
  });

  db.save();
  return getPublicConfig();
}

function activateIntegration(input = {}, adminId) {
  const cfg = getStoredConfig();
  const env = String((input && input.environment) || (cfg && cfg.environment) || 'DEMO').toUpperCase();
  if (env === 'LIVE' && !input.confirmLive) {
    const err = new Error('Explicit confirmation (confirmLive: true) is required before activating LIVE trading infrastructure.');
    err.status = 400;
    throw err;
  }
  return saveConfig({ integrationEnabled: true, environment: env, confirmLive: !!input.confirmLive }, adminId);
}

function deactivateIntegration(adminId) {
  const updated = saveConfig({ integrationEnabled: false, autoProvisioning: false }, adminId);
  db.insert('mt5_logs', {
    provider: updated.provider,
    action: 'DEACTIVATE_INTEGRATION',
    status: 'DISABLED',
    ok: true,
    message: 'Integration disabled by administrator.',
    adminId: adminId || 1,
    timestamp: new Date().toISOString()
  });
  db.save();
  return updated;
}

function disconnectIntegration(adminId) {
  const cfg = getStoredConfig();
  if (cfg) {
    cfg.integrationEnabled = false;
    cfg.connectionStatus = 'DISCONNECTED';
    cfg.updatedAt = new Date().toISOString();
  }
  db.insert('mt5_logs', {
    provider: (cfg && cfg.provider) || 'mock',
    action: 'DISCONNECT_INTEGRATION',
    status: 'DISCONNECTED',
    ok: true,
    message: 'Provider integration disconnected by administrator.',
    adminId: adminId || 1,
    timestamp: new Date().toISOString()
  });
  db.save();
  return getPublicConfig();
}

/**
 * Genuine connection test using encrypted stored credentials or provided overrides.
 * Never returns CONNECTED from a mock test when the selected provider is MetaApi.
 */
async function testConnection(overrideConfig, adminId) {
  const cfg = getStoredConfig() || {};
  const targetProviderName = ProviderFactory.normalizeMode((overrideConfig && overrideConfig.provider) || cfg.provider || 'mock') || 'mock';
  const provider = ProviderFactory.getProvider(targetProviderName);

  let credentials = {};
  if (targetProviderName === 'metaapi' || targetProviderName === 'custom_broker' || targetProviderName === 'mt5manager') {
    const token = (overrideConfig && overrideConfig.token) ||
                  (cfg.encryptedToken ? cryptoUtil.decrypt(cfg.encryptedToken) : '');
    const accountId = (overrideConfig && overrideConfig.accountId) || cfg.accountId || '';
    const baseUrl = (overrideConfig && overrideConfig.baseUrl) || cfg.baseUrl;
    const server = (overrideConfig && overrideConfig.server) || cfg.server;
    credentials = { token, accountId, baseUrl, server };
  } else {
    credentials = {
      environment: (overrideConfig && overrideConfig.environment) || cfg.environment || 'DEMO',
      server: (overrideConfig && overrideConfig.server) || cfg.server || 'PropEdge-MOCK-Simulator'
    };
  }

  const result = await provider.testConnection(credentials);

  if (!overrideConfig || ProviderFactory.normalizeMode(overrideConfig.provider) === (cfg.provider || 'mock')) {
    if (cfg.id) {
      cfg.connectionStatus = result.status;
      cfg.lastTestResult = result;
      cfg.lastTestedAt = new Date().toISOString();
      db.save();
    }
  }

  db.insert('mt5_logs', {
    provider: targetProviderName,
    action: 'TEST_CONNECTION',
    status: result.status,
    ok: result.ok,
    message: result.message,
    adminId: adminId || 1,
    timestamp: new Date().toISOString()
  });

  db.save();
  return result;
}

function createRulesSnapshot(challenge) {
  return {
    challenge_id: challenge.id,
    name: challenge.name,
    type: challenge.type,
    account_size: challenge.account_size,
    price: challenge.price,
    profit_target: challenge.profit_target,
    profit_target_2: challenge.profit_target_2 || 0,
    daily_loss: challenge.daily_loss,
    max_drawdown: challenge.max_drawdown,
    leverage: challenge.leverage,
    profit_split: challenge.profit_split,
    min_days: challenge.min_days || 0,
    drawdown_type: challenge.drawdown_type || 'static',
    snapshot_at: new Date().toISOString()
  };
}

/**
 * Provisions a trading account for a verified challenge purchase.
 * When MT5 is not configured / MetaApi auto-provisioning is disabled, creates a clean
 * PENDING_MT5_SETUP account without fabricated credentials.
 */
async function provisionAccountForChallenge(user, challenge, paymentRecord) {
  const cfg = getStoredConfig() || { provider: 'mock', autoProvisioning: false };
  const providerName = cfg.provider || 'mock';
  const provider = ProviderFactory.getProvider(providerName);
  const rulesSnapshot = createRulesSnapshot(challenge);

  if (providerName !== 'mock' && !provisioningService.canAutoProvision(cfg)) {
    const pendingAccount = db.insert('trading_accounts', {
      user_id: user.id,
      challenge_id: challenge.id,
      payment_id: paymentRecord ? paymentRecord.id : null,
      label: challenge.name,
      plan_name: challenge.name,
      type: challenge.type,
      steps: challenge.type === '2-step' ? 2 : (challenge.type === '1-step' ? 1 : 0),
      login: 'PENDING',
      server: cfg.server || 'Awaiting Platform Configuration',
      platform: 'MetaTrader 5',
      currency: cfg.currency || 'USD',
      leverage: challenge.leverage || cfg.defaultLeverage || 100,
      account_size: challenge.account_size,
      balance: challenge.account_size,
      equity: challenge.account_size,
      drawdown: 0,
      status: 'pending_setup',
      provisioning_status: 'PENDING_MT5_SETUP',
      provider: providerName,
      phase: challenge.type === 'instant' ? 0 : 1,
      rules: rulesSnapshot,
      day_key: new Date().toISOString().slice(0, 10),
      day_start_equity: challenge.account_size,
      flags: {},
      fail_reason: '',
      created_at: new Date().toISOString(),
      message: 'Your challenge has been purchased successfully. Your trading account will be activated once platform integration is configured.'
    });

    provisioningService.createProvisioningJob({
      userId: user.id,
      accountId: pendingAccount.id,
      challengeId: challenge.id,
      provider: providerName,
      step: 'BROKER_ACCOUNT_CREATION',
      mode: 'admin_assisted',
      status: 'PENDING'
    });

    db.insert('mt5_logs', {
      provider: providerName,
      action: 'PROVISION_QUEUED',
      status: 'PENDING_MT5_SETUP',
      accountId: pendingAccount.id,
      userId: user.id,
      message: 'Account queued in PENDING_MT5_SETUP awaiting platform integration / admin assignment.',
      timestamp: new Date().toISOString()
    });

    db.save();
    return pendingAccount;
  }

  // Mock provider or verified auto-provisioning
  const provisionResult = await provider.createAccount({
    user,
    challenge,
    initialBalance: challenge.account_size,
    leverage: challenge.leverage || cfg.defaultLeverage || 100,
    currency: cfg.currency || 'USD',
    server: cfg.server || (providerName === 'mock' ? 'PropEdge-MOCK-Simulator' : 'PropEdge-Demo-Server')
  });

  const account = db.insert('trading_accounts', {
    user_id: user.id,
    challenge_id: challenge.id,
    payment_id: paymentRecord ? paymentRecord.id : null,
    label: challenge.name,
    plan_name: challenge.name,
    type: challenge.type,
    steps: challenge.type === '2-step' ? 2 : (challenge.type === '1-step' ? 1 : 0),
    login: provisionResult.login || 'PENDING',
    server: provisionResult.server || 'PropEdge-MOCK-Simulator',
    platform: provisionResult.platform || 'MetaTrader 5 (MOCK)',
    currency: provisionResult.currency || cfg.currency || 'USD',
    leverage: provisionResult.leverage || challenge.leverage || 100,
    account_size: challenge.account_size,
    balance: challenge.account_size,
    equity: challenge.account_size,
    drawdown: 0,
    status: provisionResult.ok ? 'active' : 'pending_setup',
    provisioning_status: provisionResult.provisioningStatus || (provisionResult.ok ? 'ACTIVE' : 'PENDING_MT5_SETUP'),
    provider: providerName,
    is_mock: providerName === 'mock',
    provider_account_ref: provisionResult.accountRef || null,
    phase: challenge.type === 'instant' ? 0 : 1,
    rules: rulesSnapshot,
    day_key: new Date().toISOString().slice(0, 10),
    day_start_equity: challenge.account_size,
    flags: {},
    fail_reason: '',
    last_sync_at: new Date().toISOString(),
    created_at: new Date().toISOString()
  });

  db.insert('mt5_logs', {
    provider: providerName,
    action: 'PROVISION_COMPLETE',
    status: account.provisioning_status,
    accountId: account.id,
    userId: user.id,
    login: account.login,
    timestamp: new Date().toISOString()
  });

  db.save();
  return account;
}

function assignDemoAccount(accountId, mt5Login, server, password, adminId) {
  const account = db.byId('trading_accounts', accountId);
  if (!account) throw new Error('Account not found');

  account.login = String(mt5Login).trim();
  account.server = String(server).trim();
  account.status = 'active';
  account.provisioning_status = 'ACCOUNT_READY';
  account.assigned_by = adminId || 1;
  account.assigned_at = new Date().toISOString();
  if (password) {
    account.encrypted_password = cryptoUtil.encrypt(password);
  }

  db.insert('mt5_logs', {
    provider: account.provider || 'metaapi',
    action: 'ADMIN_ASSIGNED_DEMO',
    accountId: account.id,
    login: account.login,
    server: account.server,
    adminId: adminId || 1,
    timestamp: new Date().toISOString()
  });

  db.insert('audit_logs', {
    adminId: adminId || 1,
    action: 'ASSIGN_BROKER_DEMO_ACCOUNT',
    target: `Account #${account.id} -> Login ${account.login}`,
    timestamp: new Date().toISOString()
  });

  db.save();
  return account;
}

function getIntegrationStats() {
  const cfg = getStoredConfig();
  const accounts = db.data.trading_accounts || [];
  const syncLogs = db.data.synchronization_logs || [];
  const jobs = db.data.account_provisioning_jobs || [];

  const connected = accounts.filter((a) => a.status === 'active' && (a.provisioning_status === 'ACTIVE' || a.provisioning_status === 'ACCOUNT_READY')).length;
  const pending = accounts.filter((a) => a.provisioning_status === 'PENDING_MT5_SETUP' || a.provisioning_status === 'PROVISIONING' || a.status === 'pending_setup').length;
  const disconnected = accounts.filter((a) => a.status === 'disconnected' || a.provisioning_status === 'CONNECTION_FAILED').length;
  const failed = accounts.filter((a) => a.provisioning_status === 'FAILED' || a.provisioning_status === 'CONNECTION_FAILED').length +
    jobs.filter((j) => j.status === 'FAILED').length;
  const logs = (db.data.mt5_logs || []).slice(-20).reverse();
  const lastSync = syncLogs.length ? syncLogs[syncLogs.length - 1].timestamp : null;

  return {
    provider: (cfg && cfg.provider) ? cfg.provider.toUpperCase() : 'MOCK',
    integrationMode: (cfg && cfg.integrationEnabled) ? (cfg.environment || 'DEMO') : 'NOT CONFIGURED',
    environment: (cfg && cfg.environment) || 'DEMO',
    server: (cfg && cfg.server) || 'Not configured',
    connectionStatus: (cfg && cfg.connectionStatus) || 'DISCONNECTED',
    provisioningStatus: (cfg && cfg.autoProvisioning) ? 'ENABLED' : 'DISABLED',
    connectedAccounts: connected,
    pendingAccounts: pending,
    disconnectedAccounts: disconnected,
    failedProvisioning: failed,
    totalAccounts: accounts.length,
    lastSyncTime: lastSync,
    recentLogs: logs,
    health: {
      staleAccounts: accounts.filter((a) => dataSyncService.isStale(a)).length,
      syncLogsCount: syncLogs.length,
      provisioningJobsCount: jobs.length
    }
  };
}

module.exports = {
  getProvider,
  getStoredConfig,
  getPublicConfig,
  saveConfig,
  activateIntegration,
  deactivateIntegration,
  disconnectIntegration,
  testConnection,
  provisionAccountForChallenge,
  assignDemoAccount,
  getIntegrationStats
};
