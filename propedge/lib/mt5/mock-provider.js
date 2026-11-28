/**
 * mock-provider.js - Functional mock trading provider for PropEdge development and staging.
 * Every simulated account and trade carries an explicit MOCK designation.
 * Never displays mock credentials as actual MT5 credentials.
 */

const crypto = require('crypto');
const MT5ProviderInterface = require('./provider-interface');

const SUPPORTED = [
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
  'changePassword',
  'connect',
  'disconnect',
  'getPendingOrders',
  'placeMarketOrder',
  'placePendingOrder',
  'modifyPosition',
  'closePosition',
  'cancelOrder',
  'getOrderHistory',
  'getTradeHistory',
  'getInstrumentInfo'
];

class MockTradingProvider extends MT5ProviderInterface {
  constructor() {
    super('mock', 'demo', SUPPORTED);
    this.accounts = new Map();
  }

  _ensureState(accountRef, defaults = {}) {
    if (!this.accounts.has(accountRef)) {
      const initialBalance = Number(defaults.initialBalance || 10000);
      this.accounts.set(accountRef, {
        accountRef,
        isMock: true,
        designation: 'MOCK',
        login: defaults.login || ('MOCK-PE' + Math.floor(100000 + Math.random() * 900000)),
        server: defaults.server || 'PropEdge-MOCK-Simulator',
        platform: 'MetaTrader 5 (MOCK)',
        currency: defaults.currency || 'USD',
        leverage: Number(defaults.leverage || 100),
        initialBalance,
        balance: initialBalance,
        equity: initialBalance,
        margin: 0,
        freeMargin: initialBalance,
        connected: true,
        tradingEnabled: true,
        status: 'ACTIVE',
        phase: defaults.phase || 1,
        positions: [],
        orders: [],
        deals: [],
        createdAt: new Date().toISOString()
      });
    }
    return this.accounts.get(accountRef);
  }

  async testConnection(config) {
    return {
      ok: true,
      provider: 'mock',
      isMock: true,
      designation: 'MOCK',
      status: 'CONNECTED',
      environment: (config && config.environment) || 'DEMO',
      server: (config && config.server) || 'PropEdge-MOCK-Simulator',
      latency_ms: 8,
      supportedOperations: this.getSupportedOperations(),
      message: 'MOCK Provider is active. Broker infrastructure and execution are simulated (no live MT5 connection).',
      timestamp: new Date().toISOString()
    };
  }

  async createAccount(params = {}) {
    const suffix = crypto.randomInt(100000, 999999);
    const accountRef = `mock_acc_${suffix}`;
    const login = `MOCK-PE${suffix}`;
    const server = params.server || 'PropEdge-MOCK-Simulator';
    const initialBalance = Number(params.initialBalance || 10000);

    const state = this._ensureState(accountRef, {
      login,
      server,
      initialBalance,
      currency: params.currency || 'USD',
      leverage: params.leverage || 100,
      phase: params.phase || 1
    });

    return {
      ok: true,
      provider: 'mock',
      isMock: true,
      isSimulated: true,
      designation: 'MOCK',
      accountRef: state.accountRef,
      login: state.login,
      server: state.server,
      platform: state.platform,
      currency: state.currency,
      leverage: state.leverage,
      initialBalance: state.initialBalance,
      currentBalance: state.balance,
      currentEquity: state.equity,
      provisioningStatus: 'ACTIVE',
      message: 'MOCK simulated account generated. Not a real MT5 broker account.',
      createdAt: state.createdAt
    };
  }

  async getAccount(accountRef) {
    const st = this._ensureState(accountRef);
    return {
      accountRef: st.accountRef,
      provider: 'mock',
      isMock: true,
      designation: 'MOCK',
      login: st.login,
      server: st.server,
      platform: st.platform,
      state: st.connected ? 'DEPLOYED' : 'DISCONNECTED',
      connectionStatus: st.connected ? 'CONNECTED' : 'DISCONNECTED',
      tradingEnabled: st.tradingEnabled,
      status: st.status,
      phase: st.phase,
      timestamp: new Date().toISOString()
    };
  }

  async getAccountInformation(accountRef) {
    const st = this._ensureState(accountRef);
    return {
      accountRef: st.accountRef,
      provider: 'mock',
      isMock: true,
      designation: 'MOCK',
      balance: st.balance,
      equity: st.equity,
      margin: st.margin,
      freeMargin: st.freeMargin,
      floatingPnl: Number((st.equity - st.balance).toFixed(2)),
      currency: st.currency,
      leverage: st.leverage,
      connected: st.connected,
      tradingEnabled: st.tradingEnabled,
      timestamp: new Date().toISOString()
    };
  }

  async getPositions(accountRef) {
    const st = this._ensureState(accountRef);
    return st.positions.map((p) => Object.assign({}, p, { isMock: true, designation: 'MOCK' }));
  }

  async getOrders(accountRef) {
    const st = this._ensureState(accountRef);
    return st.orders.map((o) => Object.assign({}, o, { isMock: true, designation: 'MOCK' }));
  }

  async getDeals(accountRef, fromDate, toDate) {
    const st = this._ensureState(accountRef);
    return st.deals
      .filter((d) => (!fromDate || d.time >= fromDate) && (!toDate || d.time <= toDate))
      .map((d) => Object.assign({}, d, { isMock: true, designation: 'MOCK' }));
  }

  async getHistoricalTrades(accountRef, fromDate, toDate) {
    return this.getDeals(accountRef, fromDate, toDate);
  }

  async getMetrics(accountRef) {
    const st = this._ensureState(accountRef);
    const closed = st.deals;
    const wins = closed.filter((d) => d.profit > 0);
    const losses = closed.filter((d) => d.profit < 0);
    const grossProfit = wins.reduce((s, d) => s + d.profit, 0);
    const grossLoss = Math.abs(losses.reduce((s, d) => s + d.profit, 0));
    const drawdownPct = st.initialBalance > 0
      ? Number((((st.initialBalance - Math.min(st.balance, st.equity)) / st.initialBalance) * 100).toFixed(2))
      : 0;

    return {
      accountRef: st.accountRef,
      provider: 'mock',
      isMock: true,
      designation: 'MOCK',
      balance: st.balance,
      equity: st.equity,
      initialBalance: st.initialBalance,
      totalTrades: closed.length,
      winRate: closed.length ? Number(((wins.length / closed.length) * 100).toFixed(2)) : 0,
      profitFactor: grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : (grossProfit > 0 ? 99 : 0),
      drawdownPct: Math.max(0, drawdownPct),
      phase: st.phase,
      timestamp: new Date().toISOString()
    };
  }

  async subscribeToUpdates(accountRef, handlers = {}) {
    const st = this._ensureState(accountRef);
    return {
      ok: true,
      provider: 'mock',
      isMock: true,
      transport: 'in-memory-mock',
      accountRef: st.accountRef,
      unsubscribe: () => {
        if (typeof handlers.onDisconnect === 'function') {
          handlers.onDisconnect({ accountRef: st.accountRef, isMock: true });
        }
      }
    };
  }

  async disconnectAccount(accountRef) {
    const st = this._ensureState(accountRef);
    st.connected = false;
    st.status = 'DISCONNECTED';
    return {
      ok: true,
      provider: 'mock',
      isMock: true,
      accountRef: st.accountRef,
      connected: false,
      status: 'DISCONNECTED',
      timestamp: new Date().toISOString()
    };
  }

  async enableTrading(accountRef) {
    const st = this._ensureState(accountRef);
    st.tradingEnabled = true;
    st.connected = true;
    st.status = 'ACTIVE';
    return {
      ok: true,
      provider: 'mock',
      isMock: true,
      accountRef: st.accountRef,
      tradingEnabled: true,
      status: 'ACTIVE',
      timestamp: new Date().toISOString()
    };
  }

  async disableTrading(accountRef, reason) {
    const st = this._ensureState(accountRef);
    st.tradingEnabled = false;
    st.status = 'SUSPENDED';
    return {
      ok: true,
      provider: 'mock',
      isMock: true,
      accountRef: st.accountRef,
      tradingEnabled: false,
      status: 'SUSPENDED',
      reason: reason || 'Simulated suspension',
      timestamp: new Date().toISOString()
    };
  }

  async changePassword(accountRef, newPassword, passwordType = 'investor') {
    const st = this._ensureState(accountRef);
    if (!newPassword || String(newPassword).length < 6) {
      throw new Error('Password must be at least 6 characters');
    }
    return {
      ok: true,
      provider: 'mock',
      isMock: true,
      accountRef: st.accountRef,
      passwordType,
      message: 'MOCK password rotation simulated (not a real MT5 credential).',
      timestamp: new Date().toISOString()
    };
  }

  // ---- Simulation helpers for testing & QA ----
  generateTestTrade(accountRef, trade = {}) {
    const st = this._ensureState(accountRef);
    const profit = Number(trade.profit != null ? trade.profit : 125.5);
    const deal = {
      id: 'MOCK-DEAL-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
      symbol: trade.symbol || 'EURUSD',
      type: trade.type || 'BUY',
      volume: Number(trade.volume || 0.5),
      openPrice: Number(trade.openPrice || 1.0920),
      closePrice: Number(trade.closePrice || 1.0945),
      profit,
      comment: '[MOCK] Simulated test trade',
      isMock: true,
      designation: 'MOCK',
      time: new Date().toISOString()
    };
    st.deals.push(deal);
    st.balance = Number((st.balance + profit).toFixed(2));
    st.equity = st.balance;
    st.freeMargin = st.equity - st.margin;
    return deal;
  }

  simulateDrawdownBreach(accountRef, breachPct = 11) {
    const st = this._ensureState(accountRef);
    const loss = Number(((st.initialBalance * breachPct) / 100).toFixed(2));
    st.equity = Number((st.initialBalance - loss).toFixed(2));
    st.balance = st.equity;
    st.tradingEnabled = false;
    st.status = 'BREACHED';
    return {
      accountRef: st.accountRef,
      isMock: true,
      breachPct,
      equity: st.equity,
      status: st.status
    };
  }

  simulateChallengeProgression(accountRef, nextPhase = 2) {
    const st = this._ensureState(accountRef);
    st.phase = nextPhase;
    st.status = nextPhase === 0 ? 'FUNDED' : 'ACTIVE';
    return {
      accountRef: st.accountRef,
      isMock: true,
      phase: st.phase,
      status: st.status
    };
  }

  async placeMarketOrder(accountRef, order = {}) {
    const st = this._ensureState(accountRef);
    const pos = {
      id: 'MOCK-POS-' + crypto.randomBytes(4).toString('hex'),
      symbol: String(order.symbol || 'BTCUSD').toUpperCase(),
      type: order.direction === 'SELL' ? 'POSITION_TYPE_SELL' : 'POSITION_TYPE_BUY',
      volume: Number(order.volume || 0.1),
      openPrice: Number(order.price || 0),
      sl: order.sl || null,
      tp: order.tp || null,
      profit: 0,
      isMock: true,
      openTime: new Date().toISOString()
    };
    st.positions.push(pos);
    return { ok: true, isMock: true, position: pos };
  }

  async placePendingOrder(accountRef, order = {}) {
    const st = this._ensureState(accountRef);
    const ord = {
      id: 'MOCK-ORD-' + crypto.randomBytes(4).toString('hex'),
      symbol: String(order.symbol || 'BTCUSD').toUpperCase(),
      type: (order.direction || 'BUY') + '_' + (order.orderType || 'LIMIT'),
      volume: Number(order.volume || 0.1),
      triggerPrice: Number(order.triggerPrice || 0),
      sl: order.sl || null,
      tp: order.tp || null,
      state: 'ORDER_STATE_PLACED',
      isMock: true,
      timeSetup: new Date().toISOString()
    };
    st.orders.push(ord);
    return { ok: true, isMock: true, order: ord };
  }

  async modifyPosition(accountRef, positionId, params = {}) {
    const st = this._ensureState(accountRef);
    const pos = st.positions.find((p) => p.id === positionId);
    if (!pos) throw new Error('Mock position not found: ' + positionId);
    if (params.sl !== undefined) pos.sl = params.sl;
    if (params.tp !== undefined) pos.tp = params.tp;
    return { ok: true, isMock: true, position: pos };
  }

  async closePosition(accountRef, positionId) {
    const st = this._ensureState(accountRef);
    const idx = st.positions.findIndex((p) => p.id === positionId);
    if (idx === -1) throw new Error('Mock position not found: ' + positionId);
    const [closed] = st.positions.splice(idx, 1);
    return { ok: true, isMock: true, closedPosition: closed };
  }

  async cancelOrder(accountRef, orderId) {
    const st = this._ensureState(accountRef);
    const idx = st.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) throw new Error('Mock order not found: ' + orderId);
    const [cancelled] = st.orders.splice(idx, 1);
    return { ok: true, isMock: true, cancelledOrder: cancelled };
  }

  async getInstrumentInfo(symbol) {
    const sym = String(symbol || 'BTCUSD').toUpperCase();
    return { symbol: sym, digits: sym.includes('USD') && sym.length === 6 && !sym.startsWith('BTC') && !sym.startsWith('ETH') && !sym.startsWith('XA') ? 5 : 2, contractSize: 1, minLot: 0.01, maxLot: 50, isMock: true };
  }
}

module.exports = MockTradingProvider;
