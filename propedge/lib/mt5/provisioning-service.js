/**
 * provisioning-service.js - MT5ProvisioningService
 * Separates MetaApi account registration from broker-side MT5 account creation.
 * Keeps automatic provisioning disabled until provider account creation capability is verified.
 */

const crypto = require('crypto');
const db = require('../db');
const ProviderFactory = require('./provider-factory');

function createProvisioningJob(params) {
  const job = db.insert('account_provisioning_jobs', {
    jobId: 'job_' + crypto.randomBytes(6).toString('hex'),
    userId: params.userId,
    accountId: params.accountId || null,
    challengeId: params.challengeId || null,
    provider: params.provider || 'mock',
    step: params.step || 'BROKER_ACCOUNT_CREATION', // BROKER_ACCOUNT_CREATION | METAAPI_REGISTRATION
    mode: params.mode || 'admin_assisted', // automatic | admin_assisted
    status: params.status || 'PENDING',
    retryCount: 0,
    maxRetries: Number(params.maxRetries || 3),
    lastError: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  return job;
}

function canAutoProvision(cfg) {
  if (!cfg || !cfg.autoProvisioning) return false;
  if (cfg.provider === 'mock') return true;
  // For MetaApi / Custom Broker, require explicit capability verification first
  return cfg.accountCreationVerified === true && cfg.integrationEnabled === true;
}

async function registerWithMetaApi(account, credentials, adminId) {
  const provider = ProviderFactory.getProvider('metaapi');
  if (!provider.supports('createAccount')) {
    throw new Error('Provider does not support MetaApi registration');
  }
  const job = createProvisioningJob({
    userId: account.user_id,
    accountId: account.id,
    challengeId: account.challenge_id,
    provider: 'metaapi',
    step: 'METAAPI_REGISTRATION',
    status: 'IN_PROGRESS'
  });

  const result = await provider.createAccount({
    name: `PropEdge-${account.login || account.id}`,
    login: account.login,
    password: credentials.mt5Password,
    server: account.server,
    credentials
  });

  job.status = result.ok ? 'COMPLETED' : 'FAILED';
  job.lastError = result.ok ? null : result.message;
  job.updatedAt = new Date().toISOString();

  if (result.ok) {
    account.provider_account_ref = result.accountRef;
    account.provisioning_status = 'ACCOUNT_READY';
  }

  db.insert('mt5_logs', {
    provider: 'metaapi',
    action: 'METAAPI_REGISTER_ACCOUNT',
    accountId: account.id,
    status: job.status,
    ok: result.ok,
    message: result.message || 'MetaApi registration processed',
    adminId: adminId || null,
    timestamp: new Date().toISOString()
  });

  db.save();
  return { job, result };
}

module.exports = {
  createProvisioningJob,
  canAutoProvision,
  registerWithMetaApi
};
