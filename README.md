# PROPEDGE — Complete Proprietary Trading Platform & Web Trading Terminal

**PropEdge** is an institutional-grade proprietary trading firm platform and browser-based web trading terminal combining multi-stage trader evaluations, real-time risk surveillance, MT5 & MetaApi provider architecture, and automated payout management.

---

## 🌟 Executive Summary

PropEdge empowers retail and institutional traders to prove their quantitative edge on simulated capital, progress through rigorous risk-managed evaluation phases, and receive funded accounts with up to a 90% profit split.

### Core Capabilities
- **Browser-Based Web Trading Terminal**: XM-style trading experience featuring TradingView Lightweight Candlestick Charts, live multi-asset Market Watch (Forex, Metals, Energy, Indices, Crypto), technical overlays (EMA, SMA, Bollinger Bands, RSI, MACD), one-click BUY/SELL execution, and real-time open positions management.
- **Automated Challenge Engine**: Dynamic challenge tier configuration ($5,000 to $200,000), evaluation stages (1-Step, 2-Step, Instant Funding), and immutable rule snapshots saved at purchase time.
- **Automated Risk Engine**: Exact decimal arithmetic tracking starting daily equity, daily loss thresholds (5%), maximum drawdown limits (10%), equity high-water mark trailing drawdowns, minimum trading days, and automatic breach enforcement.
- **MT5 & MetaApi Integration Architecture**: Modular provider abstraction supporting Standalone Mock Mode, Broker Demo account synchronization, and automated broker account provisioning without requiring broker credentials during initial deployment.
- **Admin Control Center**: Infrastructure surveillance dashboard, AES-256 encrypted credential management, connection testing, manual demo account assignment, payout reconciliation, and security audit logs.
- **Fintech Payment & Payout Rails**: Compatible with Cashfree & Razorpay gateways, server-side signature validation, idempotent webhooks, and payout approval pipelines.

---

## 🔑 Default Credentials & Access

| Role | Email | Password | Access Scope |
| :--- | :--- | :--- | :--- |
| **Administrator** | `admin@propfirm.local` | `Admin@123` | Full Admin Portal, MT5 Configuration, Payout Approvals, Risk Overrides |
| **Demo Trader** | `demo@propfirm.local` | `Demo@123` | Trader Dashboard, Web Terminal, Accounts, Analytics, Journal, Payouts |

---

## 🚀 Quick Start Guide

### Prerequisites
- Node.js >= 18.0.0
- npm or yarn

### 1. Installation
```bash
git clone <repository_url>
cd PropEdge-jQueryMobile-PropFirm
npm install
```

### 2. Launch Platform
```bash
npm start
```
The application will launch at `http://localhost:3000`.

### 3. Run Test Suite
```bash
npm test
```
Executes the comprehensive 83-assertion automated test suite covering authentication, challenge creation, order placement, risk surveillance, and payout lifecycles.

---

## 🧭 System Architecture & Routes

| URL / Hash | Description | Authentication |
| :--- | :--- | :--- |
| `/#home` | Landing page, challenge selection, institutional highlights | Public |
| `/#about` | About PropEdge, liquidity infrastructure, mission | Public |
| `/#challenges` | Interactive challenge tier cards & specs | Public |
| `/#pricing` | Challenge fee & comparison matrix | Public |
| `/#markets` | **Web Trading Terminal** with live candlestick charts & order dock | Trader / Protected |
| `/#trade` | Dedicated order panel & open positions management | Trader / Protected |
| `/#dashboard` | High-level trader performance, equity curve, rule status | Trader / Protected |
| `/#accounts` | Active, pending, and funded trading account selector | Trader / Protected |
| `/#checkout` | Order summary, coupon engine, simulated payment gateways | Trader / Protected |
| `/#risk` | Real-time daily loss & max drawdown visual meters | Trader / Protected |
| `/#analytics` | Equity growth curve, win/loss ratio, instrument P&L | Trader / Protected |
| `/#journal` | Trading journal with screenshot uploads and trade tags | Trader / Protected |
| `/#calendar` | Historical trade performance calendar | Trader / Protected |
| `/#payouts` | Eligible profit calculation & payout request submission | Trader / Protected |
| `/#admin` | Complete Admin Portal & MT5 Integration Center | Admin Only |

---

## 📚 Complete Technical Documentation
- [Architecture Overview](file:///c:/Users/YASH/Downloads/PropEdge-jQueryMobile-PropFirm/PROPEDGE_ARCHITECTURE.md)
- [MT5 Integration Guide](file:///c:/Users/YASH/Downloads/PropEdge-jQueryMobile-PropFirm/MT5_INTEGRATION_GUIDE.md)
- [MetaApi Configuration Guide](file:///c:/Users/YASH/Downloads/PropEdge-jQueryMobile-PropFirm/METAAPI_CONFIGURATION_GUIDE.md)
- [Admin API Configuration](file:///c:/Users/YASH/Downloads/PropEdge-jQueryMobile-PropFirm/ADMIN_API_CONFIGURATION.md)
- [Account Provisioning Guide](file:///c:/Users/YASH/Downloads/PropEdge-jQueryMobile-PropFirm/ACCOUNT_PROVISIONING_GUIDE.md)
- [Risk Engine Documentation](file:///c:/Users/YASH/Downloads/PropEdge-jQueryMobile-PropFirm/RISK_ENGINE_DOCUMENTATION.md)
- [Environment Setup](file:///c:/Users/YASH/Downloads/PropEdge-jQueryMobile-PropFirm/ENVIRONMENT_SETUP.md)
- [Deployment Guide](file:///c:/Users/YASH/Downloads/PropEdge-jQueryMobile-PropFirm/DEPLOYMENT_GUIDE.md)
- [Testing Guide](file:///c:/Users/YASH/Downloads/PropEdge-jQueryMobile-PropFirm/TESTING_GUIDE.md)
