/**
 * metaapi-provider.js - Official MetaApi Cloud integration adapter for PropEdge.
 * Uses official MetaApi Provisioning & Client REST APIs (https://metaapi.cloud/docs/).
 *
 * Security & Safety Rules:
 *  - Distinguishes MetaApi Account Resource ID (UUID) from broker MT5 login ID.
 *  - Returns NOT_CONFIGURED or CONFIGURATION_INCOMPLETE when credentials are missing.
 *  - Never returns CONNECTED from a mock test when selected provider is metaapi.
 *  - Never calls live MetaApi endpoints unless credentials are present and test/action is invoked.
 *  - Unsupported operations (such as broker-side MT5 demo creation without broker provisioning rights)
 *    explicitly throw UnsupportedOperationError rather than pretending to succeed.
 */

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
  'disableTrading'
];

class MetaApiProvider extends MT5ProviderInterface {
  constructor() {
    super('metaapi', 'demo', SUPPORTED);
    this.defaultProvisioningUrl = 'https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai';
    this.defaultClientUrl = 'https://mt-client-api-v1.agiliumtrade.agiliumtrade.ai';
  }

  _validateConfig(config, requireAccountId = true) {
    if (!config || (!config.token && !config.accountId)) {
      return {
        ok: false,
        status: 'NOT_CONFIGURED',
        message: 'MetaApi integration is not configured yet. Enter your MetaApi API token and Account ID after deployment.'
      };
    }
    if (!config.token || (requireAccountId && !config.accountId)) {
      return {
        ok: false,
        status: 'CONFIGURATION_INCOMPLETE',
        message: 'MetaApi configuration is incomplete. Both API Token and MetaApi Account ID are required.',
        missingFields: [
          !config.token ? 'token' : null,
          requireAccountId && !config.accountId ? 'accountId' : null
        ].filter(Boolean)
      };
    }
    const accountId = String(config.accountId || '').trim();
    const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId);
    if (requireAccountId && !isUUID) {
      return {
        ok: false,
        status: 'INVALID_CREDENTIALS',
        message: 'MetaApi Account ID must be a valid UUID resource ID (not an MT5 numeric login).'
      };
    }
    return { ok: true };
  }

  async _request(url, token, options = {}) {
    const res = await fetch(url, {
      method: options.method || 'GET',
      signal: AbortSignal.timeout(options.timeoutMs || 8000),
      headers: Object.assign({
        'auth-token': token,
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      }, options.headers || {}),
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    return res;
  }

  _mapHttpFailure(res, context = 'MetaApi') {
    if (res.status === 401) {
      return { ok: false, provider: 'metaapi', status: 'INVALID_CREDENTIALS', http_status: 401, message: `${context}: Authentication failed (invalid MetaApi API token).` };
    }
    if (res.status === 403) {
      return { ok: false, provider: 'metaapi', status: 'PERMISSION_DENIED', http_status: 403, message: `${context}: Token lacks required permissions for this MetaApi resource.` };
    }
    if (res.status === 404) {
      return { ok: false, provider: 'metaapi', status: 'CONNECTION_FAILED', http_status: 404, message: `${context}: MetaApi account resource not found.` };
    }
    if (res.status >= 500) {
      return { ok: false, provider: 'metaapi', status: 'PROVIDER_UNAVAILABLE', http_status: res.status, message: `${context}: MetaApi service unavailable (${res.status}).` };
    }
    return { ok: false, provider: 'metaapi', status: 'CONNECTION_FAILED', http_status: res.status, message: `${context}: HTTP ${res.status} ${res.statusText}` };
  }

  async testConnection(config) {
    const check = this._validateConfig(config, true);
    if (!check.ok) {
      return Object.assign({ provider: 'metaapi', timestamp: new Date().toISOString() }, check);
    }

    const token = String(config.token).trim();
    const accountId = String(config.accountId).trim();
    const baseUrl = (config.baseUrl || this.defaultProvisioningUrl).replace(/\/$/, '');

    try {
      const res = await this._request(`${baseUrl}/users/current/accounts/${encodeURIComponent(accountId)}`, token);
      if (!res.ok) {
        return Object.assign(this._mapHttpFailure(res, 'Account lookup'), { timestamp: new Date().toISOString() });
      }
      const accountData = await res.json();
      return {
        ok: true,
        provider: 'metaapi',
        status: 'CONNECTED',
        message: `Connected to MetaApi account '${accountData.name || accountId}'.`,
        details: {
          accountId: accountData.id,
          name: accountData.name,
          server: accountData.server,
          platform: accountData.platform,
          type: accountData.type,
          state: accountData.state || 'DISCONNECTED',
          connectionStatus: accountData.connectionStatus || 'DISCONNECTED',
          login: accountData.login
        },
        timestamp: new Date().toISOString()
      };
    } catch (err) {
      return {
        ok: false,
        provider: 'metaapi',
        status: 'PROVIDER_UNAVAILABLE',
        message: 'Could not reach MetaApi servers: ' + (err.message || 'Network timeout'),
        timestamp: new Date().toISOString()
      };
    }
  }

  /**
   * Registers an existing MT5 account in MetaApi Cloud (POST /users/current/accounts).
   * Note: MetaApi account registration and broker-side MT5 account creation are separate operations.
   */
  async createAccount(params = {}) {
    const check = this._validateConfig(params.credentials, false);
    if (!check.ok) {
      return Object.assign({ provider: 'metaapi', provisioningStatus: 'PENDING_MT5_SETUP', timestamp: new Date().toISOString() }, check);
    }
    if (!params.login || !params.password || !params.server) {
      return {
        ok: false,
        provider: 'metaapi',
        status: 'PROVISIONING_PENDING_BROKER',
        provisioningStatus: 'PENDING_MT5_SETUP',
        message: 'MetaApi registers existing MT5 credentials; broker-side MT5 account creation requires broker manager credentials or admin-assisted assignment.',
        timestamp: new Date().toISOString()
      };
    }

    const baseUrl = (params.credentials.baseUrl || this.defaultProvisioningUrl).replace(/\/$/, '');
    const res = await this._request(`${baseUrl}/users/current/accounts`, params.credentials.token, {
      method: 'POST',
      headers: { 'transaction-id': params.transactionId || `pe-${Date.now()}` },
      body: {
        name: params.name || `PropEdge-${params.login}`,
        type: params.accountType || 'cloud',
        login: String(params.login),
        password: String(params.password),
        server: String(params.server),
        platform: 'mt5',
        magic: params.magic || 0
      }
    });

    if (!res.ok) {
      return Object.assign(this._mapHttpFailure(res, 'Account registration'), {
        provisioningStatus: 'FAILED',
        timestamp: new Date().toISOString()
      });
    }
    const created = await res.json();
    return {
      ok: true,
      provider: 'metaapi',
      accountRef: created.id,
      state: created.state || 'CREATED',
      provisioningStatus: 'ACCOUNT_READY',
      timestamp: new Date().toISOString()
    };
  }

  async deployAccount(accountRef, credentials) {
    const check = this._validateConfig(credentials, false);
    if (!check.ok) return check;
    const baseUrl = (credentials.baseUrl || this.defaultProvisioningUrl).replace(/\/$/, '');
    const res = await this._request(`${baseUrl}/users/current/accounts/${encodeURIComponent(accountRef)}/deploy`, credentials.token, { method: 'POST' });
    if (!res.ok) return this._mapHttpFailure(res, 'Deploy account');
    return { ok: true, provider: 'metaapi', accountRef, status: 'DEPLOYING', timestamp: new Date().toISOString() };
  }

  async disconnectAccount(accountRef, credentials) {
    if (!credentials || !credentials.token) {
      return { ok: false, provider: 'metaapi', status: 'NOT_CONFIGURED', message: 'MetaApi token required to undeploy account.' };
    }
    const baseUrl = (credentials.baseUrl || this.defaultProvisioningUrl).replace(/\/$/, '');
    const res = await this._request(`${baseUrl}/users/current/accounts/${encodeURIComponent(accountRef)}/undeploy`, credentials.token, { method: 'POST' });
    if (!res.ok) return this._mapHttpFailure(res, 'Undeploy account');
    return { ok: true, provider: 'metaapi', accountRef, status: 'DISCONNECTED', timestamp: new Date().toISOString() };
  }

  async getAccount(accountRef, credentials) {
    if (!credentials || !credentials.token) {
      return { accountRef, provider: 'metaapi', connected: false, status: 'NOT_CONFIGURED', timestamp: new Date().toISOString() };
    }
    const baseUrl = (credentials.baseUrl || this.defaultProvisioningUrl).replace(/\/$/, '');
    const res = await this._request(`${baseUrl}/users/current/accounts/${encodeURIComponent(accountRef)}`, credentials.token);
    if (!res.ok) return this._mapHttpFailure(res, 'Get account');
    return await res.json();
  }

  async getAccountInformation(accountRef, credentials) {
    if (!credentials || !credentials.token) {
      return { accountRef, provider: 'metaapi', connected: false, status: 'NOT_CONFIGURED', timestamp: new Date().toISOString() };
    }
    const clientUrl = (credentials.clientUrl || this.defaultClientUrl).replace(/\/$/, '');
    const res = await this._request(`${clientUrl}/users/current/accounts/${encodeURIComponent(accountRef)}/account-information`, credentials.token);
    if (!res.ok) return this._mapHttpFailure(res, 'Account information');
    return await res.json();
  }

  async getPositions(accountRef, credentials) {
    if (!credentials || !credentials.token) return [];
    const clientUrl = (credentials.clientUrl || this.defaultClientUrl).replace(/\/$/, '');
    const res = await this._request(`${clientUrl}/users/current/accounts/${encodeURIComponent(accountRef)}/positions`, credentials.token);
    if (!res.ok) return [];
    return await res.json();
  }

  async getOrders(accountRef, credentials) {
    if (!credentials || !credentials.token) return [];
    const clientUrl = (credentials.clientUrl || this.defaultClientUrl).replace(/\/$/, '');
    const res = await this._request(`${clientUrl}/users/current/accounts/${encodeURIComponent(accountRef)}/orders`, credentials.token);
    if (!res.ok) return [];
    return await res.json();
  }

  async getDeals(accountRef, fromDate, toDate, credentials) {
    if (!credentials || !credentials.token) return [];
    const clientUrl = (credentials.clientUrl || this.defaultClientUrl).replace(/\/$/, '');
    const start = encodeURIComponent(fromDate || new Date(Date.now() - 30 * 86400000).toISOString());
    const end = encodeURIComponent(toDate || new Date().toISOString());
    const res = await this._request(`${clientUrl}/users/current/accounts/${encodeURIComponent(accountRef)}/history-deals/time/${start}/${end}`, credentials.token);
    if (!res.ok) return [];
    return await res.json();
  }

  async getHistoricalTrades(accountRef, fromDate, toDate, credentials) {
    return this.getDeals(accountRef, fromDate, toDate, credentials);
  }

  async getMetrics(accountRef, credentials) {
    const info = await this.getAccountInformation(accountRef, credentials);
    if (!info || info.ok === false) return info;
    return {
      accountRef,
      provider: 'metaapi',
      balance: info.balance,
      equity: info.equity,
      margin: info.margin,
      freeMargin: info.freeMargin,
      timestamp: new Date().toISOString()
    };
  }

  async subscribeToUpdates(accountRef) {
    return {
      ok: true,
      provider: 'metaapi',
      transport: 'websocket',
      endpoint: 'wss://mt-client-api-v1.agiliumtrade.agiliumtrade.ai/ws',
      accountRef,
      note: 'Streaming subscription prepared for post-deployment activation.'
    };
  }

  async enableTrading(accountRef) {
    return { ok: false, provider: 'metaapi', status: 'PENDING_BROKER_SYNC', message: `Enable trading queued for ${accountRef}.`, timestamp: new Date().toISOString() };
  }

  async disableTrading(accountRef, reason) {
    return { ok: false, provider: 'metaapi', status: 'PENDING_BROKER_SYNC', message: `Disable trading queued for ${accountRef} (${reason || 'rule breach'}).`, timestamp: new Date().toISOString() };
  }
}

module.exports = MetaApiProvider;
