# PropEdge - Funded Trading Challenge Platform

A mobile-first prop-firm website built with **jQuery Mobile** on the front end and
**Node.js + Express** on the back end, with all data stored locally in a JSON file
(no external database). Built as an 8-hour coursework assignment.

> **This is a simulation.** Account balances are simulated capital, and the
> checkout / payment flow is a mock gateway - no real money moves anywhere in
> this project.

---

## Features

- **Light theme by default, with a full dark-theme toggle** (persisted per browser)
- **Auth**: register / log in with JWT + bcrypt-hashed passwords, "remember me",
  profile edit, password change, account deletion
- **Challenges**: 1-step, 2-step and instant-funding plans across $5K-$200K account
  sizes, each with its own profit target, daily-loss limit, max drawdown, leverage
  and profit split
- **Checkout**: card / UPI / PayPal / USDT mock payment gateway, coupon codes
  (percent or fixed discount), **payment on click-login** - checkout is a protected
  page, so a guest is sent to log in first and lands back on checkout afterwards
- **Dashboard**: live equity, profit vs. target, daily-loss and drawdown meters,
  recent trades, per-account selector (a trader can run several accounts at once)
- **Trading**: place BUY/SELL orders with optional SL/TP on EUR/USD, GBP/USD,
  AUD/USD, Gold, Silver, Bitcoin and Ethereum; live floating P/L; close one or all
  positions
- **Trade history**: closed trades with stats, **CSV and PDF export**
- **Trading journal**: full CRUD, tags, optional screenshot upload, optional link
  to a trading account, search
- **Analytics**: equity curve, win/loss split and P/L-by-instrument charts
  (Chart.js), win rate, profit factor, expectancy, risk/reward, avg trade duration
- **Calendar**: month view with a coloured P/L per day and journal markers, click a
  day to see its trades and entries
- **Risk monitor**: live daily-loss / drawdown gauges, exposure, margin, open risk
- **Live markets**: a live price ticker (BTC, ETH and Gold pulled from Binance's
  public API in real time; Silver and forex simulated around a reference rate) plus
  embedded TradingView charts
- **Payouts**: request a payout once an account is funded and in profit, track
  status (pending -> under review -> processing -> paid), cancel a pending request
- **Notifications**: rule-engine alerts (approaching a limit, rule violated,
  challenge passed, account funded, payout update, etc.) with an unread badge
- **Admin panel**: trader management (suspend / delete), account overview, full
  CRUD on challenge plans and coupons, payment log, payout status management

Every list above is backed by a real REST endpoint under `/api/*` with full
Create / Read / Update / Delete where it makes sense (challenges, coupons,
accounts, trades, journal entries, payouts, users).

---

## Requirements

- Node.js 18 or newer

## Run it

```bash
npm install
npm start
```

Then open **http://localhost:3000** in a mobile-width browser window (or your
phone, on the same network, using your machine's IP instead of localhost).

The server seeds itself with demo data the first time it starts. To wipe the
database and start over:

```bash
npm run reset
```

### Demo logins

| Role   | Email                      | Password   |
|--------|-----------------------------|-----------|
| Trader | demo@propfirm.local          | Demo@123  |
| Admin  | admin@propfirm.local         | Admin@123 |

The demo trader already owns one active challenge account with trade history, so
you can explore Dashboard / History / Analytics / Calendar / Risk immediately
without buying anything first.

---

## Project structure

```
public/
  index.html          all 21 jQuery Mobile pages (single-page shell)
  css/theme.css        design system - light + dark themes, all components
  js/config.js          jQuery Mobile config (must load before jquery.mobile.js)
  js/app.js             shared core: session, theming, page router, API helper,
                        live price polling, notification badge
  js/pg-*.js             one controller per page/page-group (public pages, auth,
                        challenges+checkout, dashboard, accounts, trade, history,
                        journal, analytics, calendar, risk, markets, payouts,
                        notifications, settings, admin)
  vendor/                jQuery, jQuery Mobile 1.4.3 and Chart.js, vendored locally
lib/
  db.js                 tiny local JSON-file datastore (data/db.json) with an
                        in-process write queue so concurrent requests are safe
  seed.js                first-run demo data (challenges, coupons, demo/admin users)
  prices.js               live BTC/ETH/Gold feed (Binance) + simulated Silver/forex
  engine.js               rule engine: equity, daily loss, drawdown, profit target,
                        pass/fail/fund transitions, notifications
server.js                 Express app: all REST routes + static file serving
scripts/
  reset.js                wipes data/db.json (re-seeds on next start)
  api-test.js              a standalone script that exercises every endpoint
```

## Data model

```
Users, Challenges, TradingAccounts, Trades, Payments, Payouts,
JournalEntries, Coupons, Notifications
```

All of it lives in a single `data/db.json`, written through a queued writer in
`lib/db.js` so simultaneous requests can't corrupt it - there's no external
database to install.

## Notes for grading / demo

- Payments and payouts are **simulated** - no real gateway is called.
- Live prices for BTC, ETH and Gold come from Binance's public REST API in real
  time (`prices.js`); if the container/machine running this has no internet
  access, the feed falls back to a pure simulation automatically, so the app
  still works offline.
- The embedded TradingView chart on the Live Markets page also needs internet
  access to load; the price ticker and all trading logic work without it.
