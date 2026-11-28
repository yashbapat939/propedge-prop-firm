/**
 * provider-interface.js - Standard interface for PropEdge trading infrastructure providers.
 * All MT5 / broker adapters must implement this contract and explicitly declare
 * which operations they support.
 */

const STANDARD_OPERATIONS = [
  'testConnection',
  'createAccount',
  'getAccount',
  'getAccountInformation',
  'getPositions',
  'getOrders',
  'getDeals',
  'getHistoricalTrades',
  'getMetrics',
  'subscribeToUpdates',
  'disconnectAccount',
  'enableTrading',
  'disableTrading',
  'changePassword'
];

class UnsupportedOperationError extends Error {
  constructor(operation, providerName, reason) {
    super(reason || `Operation '${operation}' is not supported by provider '${providerName}'.`);
    this.name = 'UnsupportedOperationError';
    this.code = 'UNSUPPORTED_OPERATION';
    this.operation = operation;
    this.provider = providerName;
    this.status = 501;
  }
}

class MT5ProviderInterface {
  constructor(name, mode, supportedOperations = []) {
    this.name = name || 'abstract';
    this.mode = mode || 'mock'; // 'mock', 'demo', 'live'
    this.supportedOperations = new Set(supportedOperations);
  }

  getName() {
    return this.name;
  }

  getMode() {
    return this.mode;
  }

  getSupportedOperations() {
    return Array.from(this.supportedOperations);
  }

  supports(operation) {
    return this.supportedOperations.has(operation);
  }

  assertSupported(operation, customReason) {
    if (!this.supports(operation)) {
      throw new UnsupportedOperationError(operation, this.name, customReason);
    }
  }

  async testConnection(credentials) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('testConnection', this.name);
  }

  async createAccount(params) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('createAccount', this.name);
  }

  async getAccount(accountRef) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('getAccount', this.name);
  }

  async getAccountInformation(accountRef) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('getAccountInformation', this.name);
  }

  async getPositions(accountRef) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('getPositions', this.name);
  }

  async getOrders(accountRef) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('getOrders', this.name);
  }

  async getDeals(accountRef, fromDate, toDate) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('getDeals', this.name);
  }

  async getHistoricalTrades(accountRef, fromDate, toDate) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('getHistoricalTrades', this.name);
  }

  async getMetrics(accountRef) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('getMetrics', this.name);
  }

  async subscribeToUpdates(accountRef, handlers) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('subscribeToUpdates', this.name);
  }

  async disconnectAccount(accountRef) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('disconnectAccount', this.name);
  }

  async enableTrading(accountRef) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('enableTrading', this.name);
  }

  async disableTrading(accountRef, reason) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('disableTrading', this.name);
  }

  async changePassword(accountRef, newPassword, passwordType) { // eslint-disable-line no-unused-vars
    throw new UnsupportedOperationError('changePassword', this.name);
  }

  /* Standard BrokerProvider contract (Phase 4) */
  async connect(credentials) { return this.testConnection(credentials); }
  async disconnect(accountRef) { return this.disconnectAccount(accountRef); }
  async getPendingOrders(accountRef) { return this.getOrders(accountRef); }
  async placeMarketOrder(accountRef, order) { throw new UnsupportedOperationError('placeMarketOrder', this.name); } // eslint-disable-line no-unused-vars
  async placePendingOrder(accountRef, order) { throw new UnsupportedOperationError('placePendingOrder', this.name); } // eslint-disable-line no-unused-vars
  async modifyPosition(accountRef, positionId, params) { throw new UnsupportedOperationError('modifyPosition', this.name); } // eslint-disable-line no-unused-vars
  async closePosition(accountRef, positionId, volume) { throw new UnsupportedOperationError('closePosition', this.name); } // eslint-disable-line no-unused-vars
  async cancelOrder(accountRef, orderId) { throw new UnsupportedOperationError('cancelOrder', this.name); } // eslint-disable-line no-unused-vars
  async getOrderHistory(accountRef, fromDate, toDate) { return this.getOrders(accountRef, fromDate, toDate); }
  async getTradeHistory(accountRef, fromDate, toDate) { return this.getHistoricalTrades(accountRef, fromDate, toDate); }
  async getInstrumentInfo(symbol) { throw new UnsupportedOperationError('getInstrumentInfo', this.name); } // eslint-disable-line no-unused-vars

  // Legacy aliases preserved for backward compatibility
  async provisionAccount(params) {
    return this.createAccount(params);
  }

  async getAccountInfo(accountRef) {
    return this.getAccountInformation(accountRef);
  }

  async suspendAccount(accountRef, reason) {
    return this.disableTrading(accountRef, reason);
  }

  async resumeAccount(accountRef) {
    return this.enableTrading(accountRef);
  }
}

MT5ProviderInterface.STANDARD_OPERATIONS = STANDARD_OPERATIONS;
MT5ProviderInterface.UnsupportedOperationError = UnsupportedOperationError;

module.exports = MT5ProviderInterface;
