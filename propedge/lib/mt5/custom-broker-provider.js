/**
 * custom-broker-provider.js - Adapter for CUSTOM_BROKER / MT5 Manager API integrations.
 * Explicitly declares supported operations and fails clearly for unsupported ones.
 */

const MT5ProviderInterface = require('./provider-interface');

const SUPPORTED = [
  'testConnection',
  'getAccount',
  'getAccountInformation',
  'getPositions',
  'getDeals',
  'enableTrading',
  'disableTrading'
];

class CustomBrokerProvider extends MT5ProviderInterface {
  constructor(name = 'custom_broker') {
    super(name, 'demo', SUPPORTED);
  }

  async testConnection(config) {
    if (!config || !config.baseUrl || !config.token) {
      return {
        ok: false,
        provider: this.name,
        status: 'NOT_CONFIGURED',
        message: 'Custom Broker / MT5 Manager API endpoint and token are not configured.',
        timestamp: new Date().toISOString()
      };
    }
    return {
      ok: false,
      provider: this.name,
      status: 'PROVIDER_UNAVAILABLE',
      message: 'Custom Broker API endpoint is configured as draft; live bridge is disabled until deployment.',
      timestamp: new Date().toISOString()
    };
  }

  async getAccount(accountRef) {
    return { accountRef, provider: this.name, status: 'DISCONNECTED', timestamp: new Date().toISOString() };
  }

  async getAccountInformation(accountRef) {
    return { accountRef, provider: this.name, connected: false, status: 'DISCONNECTED', timestamp: new Date().toISOString() };
  }

  async getPositions() { return []; }
  async getDeals() { return []; }

  async enableTrading(accountRef) {
    return { ok: false, provider: this.name, status: 'PROVIDER_UNAVAILABLE', accountRef, timestamp: new Date().toISOString() };
  }

  async disableTrading(accountRef, reason) {
    return { ok: false, provider: this.name, status: 'PROVIDER_UNAVAILABLE', accountRef, reason, timestamp: new Date().toISOString() };
  }
}

module.exports = CustomBrokerProvider;
