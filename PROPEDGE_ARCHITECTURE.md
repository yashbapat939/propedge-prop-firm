# PROPEDGE — System Architecture & Engineering Specification

## 1. Architectural Philosophy
PropEdge is designed as a decoupled, resilient, and horizontally scalable proprietary trading platform. The architecture cleanly separates the browser-based client, the stateful Express/Node.js API gateway, the autonomous risk surveillance engine, and the third-party provider integration adapter layer.

```
+-------------------------------------------------------------------------+
|                         PROPEDGE CLIENT LAYER                           |
|  - In-Browser Web Trading Terminal (TradingView Lightweight Charts)     |
|  - Trader Dashboard & Analytics (Chart.js / Responsive UI)              |
|  - Admin Infrastructure & MT5 Control Center                            |
+------------------------------------+------------------------------------+
                                     |
                       HTTPS REST / WebSocket Feeds
                                     |
+------------------------------------v------------------------------------+
|                         API GATEWAY & ROUTING                           |
|  - Express REST Controllers (/api/auth, /api/markets, /api/checkout)    |
|  - JWT Authentication & RBAC Authorization Middleware                   |
|  - Rate Limiting & Input Sanitization                                   |
+------------------+-----------------------------+------------------------+
                   |                             |
+------------------v--------------+  +-----------v------------------------+
|       STATE & DATA LAYER        |  |     AUTONOMOUS RISK ENGINE         |
|  - Immutable Challenge Rules    |  |  - Decimal Arithmetic Accounting   |
|  - User Profiles & Ledger       |  |  - Daily Equity Baseline (00:00Z)  |
|  - AES-256 Encrypted Secrets    |  |  - Max & Trailing Drawdown Monitor |
|  - Audit Log Journal            |  |  - Automatic Phase Progression     |
+---------------------------------+  +-----------+------------------------+
                                                 |
+------------------------------------------------v------------------------+
|                MT5 & BROKER INTEGRATION ADAPTER LAYER                   |
|  +-------------------+  +-------------------+  +---------------------+  |
|  | Mock Provider     |  | MetaApi Provider  |  | Broker Demo Assign  |  |
|  | (Standalone Demo) |  | (Cloud MT5 REST)  |  | (Admin Assisted)    |  |
|  +-------------------+  +-------------------+  +---------------------+  |
+-------------------------------------------------------------------------+
```

## 2. Key Modules
1. **Trading Terminal Module (`lib/candles.js`, `public/js/pg-markets.js`)**:
   Generates live multi-timeframe OHLCV candles, computes moving averages, Bollinger bands, RSI, and MACD indicators, and bridges client-side order clicks to the trade execution service.
2. **Account Provisioning Manager (`lib/mt5/account-service.js`)**:
   Orchestrates account creation upon verified payment, persists immutable challenge parameters, handles provider connection testing, and maintains encryption keys for sensitive broker credentials.
3. **Risk & Rule Evaluation Engine (`lib/engine.js`)**:
   Surveillance daemon evaluating accounts against configured daily loss, maximum drawdown, and profit target thresholds on every trade close and price update tick.
4. **Crypto Utility (`lib/mt5/crypto-util.js`)**:
   AES-256-GCM authenticated cipher preventing plaintext exposure of broker passwords and API tokens.
