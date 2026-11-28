/**
 * xm-provider.js - Gated XM Broker Adapter for PropEdge.
 *
 * Production execution is DISABLED by default until official XM MT5 Manager API
 * technical specifications, credentials, and documented permissions are supplied.
 * No undocumented XM endpoints are assumed or invented.
 */

const MT5ProviderInterface = require('./provider-interface');

const GATED_REASON =
  'XM MT5 Manager API technical specifications and authorized credentials have not yet been supplied. Production execution is disabled.';

class XMBrokerProvider extends MT5ProviderInterface {
  constructor() {
    super('xm', 'sandbox_gated', ['testConnection']);
    this.executionEnabled = false;
  }

  async testConnection(credentials = {}) {
    const hasSpec = Boolean(credentials.baseUrl && credentials.apiToken && credentials.authorized === true);
    return {
      ok: false,
      provider: 'xm',
      mode: 'sandbox_gated',
      executionEnabled: false,
      configured: hasSpec,
      message: GATED_REASON
    };
  }

  async createAccount() { throw new MT5ProviderInterface.UnsupportedOperationError('createAccount', 'xm', GATED_REASON); }
  async getAccount() { throw new MT5ProviderInterface.UnsupportedOperationError('getAccount', 'xm', GATED_REASON); }
  async getAccountInformation() { throw new MT5ProviderInterface.UnsupportedOperationError('getAccountInformation', 'xm', GATED_REASON); }
  async getPositions() { throw new MT5ProviderInterface.UnsupportedOperationError('getPositions', 'xm', GATED_REASON); }
  async getOrders() { throw new MT5ProviderInterface.UnsupportedOperationError('getOrders', 'xm', GATED_REASON); }
  async placeMarketOrder() { throw new MT5ProviderInterface.UnsupportedOperationError('placeMarketOrder', 'xm', GATED_REASON); }
  async placePendingOrder() { throw new MT5ProviderInterface.UnsupportedOperationError('placePendingOrder', 'xm', GATED_REASON); }
  async modifyPosition() { throw new MT5ProviderInterface.UnsupportedOperationError('modifyPosition', 'xm', GATED_REASON); }
  async closePosition() { throw new MT5ProviderInterface.UnsupportedOperationError('closePosition', 'xm', GATED_REASON); }
  async cancelOrder() { throw new MT5ProviderInterface.UnsupportedOperationError('cancelOrder', 'xm', GATED_REASON); }
}

module.exports = XMBrokerProvider;
