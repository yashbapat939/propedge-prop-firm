/**
 * provider-factory.js - Selects and instantiates the active trading provider.
 * Supported modes: MOCK, METAAPI, CUSTOM_BROKER (and mt5manager alias).
 * Default provider: MOCK. Application starts cleanly even if MetaApi credentials are absent.
 */

const MockTradingProvider = require('./mock-provider');
const MetaApiProvider = require('./metaapi-provider');
const CustomBrokerProvider = require('./custom-broker-provider');
const XMBrokerProvider = require('./xm-provider');

const instances = {
  mock: new MockTradingProvider(),
  metaapi: new MetaApiProvider(),
  custom_broker: new CustomBrokerProvider('custom_broker'),
  mt5manager: new CustomBrokerProvider('mt5manager'),
  xm: new XMBrokerProvider()
};

function normalizeMode(mode) {
  if (!mode) return 'mock';
  const m = String(mode).trim().toLowerCase();
  if (m === 'mock') return 'mock';
  if (m === 'metaapi') return 'metaapi';
  if (m === 'custom_broker' || m === 'custom-broker' || m === 'custom') return 'custom_broker';
  if (m === 'mt5manager' || m === 'mt5_manager') return 'mt5manager';
  if (m === 'xm') return 'xm';
  return null;
}

function getProvider(mode) {
  const normalized = normalizeMode(mode || process.env.TRADING_PROVIDER || 'MOCK');
  if (!normalized || !instances[normalized]) {
    throw new Error(`Unsupported trading provider mode: '${mode}'. Supported modes: MOCK, METAAPI, CUSTOM_BROKER, XM.`);
  }
  return instances[normalized];
}

function listSupportedProviders() {
  return ['MOCK', 'METAAPI', 'CUSTOM_BROKER', 'MT5_MANAGER', 'XM'];
}

module.exports = {
  getProvider,
  normalizeMode,
  listSupportedProviders,
  instances
};
