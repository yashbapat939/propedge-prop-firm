/**
 * PropEdge - prop firm challenge platform
 * Node.js + Express REST API + static jQuery Mobile front end.
 * Data is stored locally in data/db.json (see lib/db.js).
 
 *   npm install
 *   npm start          -> http://localhost:3000
 */
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');

/* Load .env from workspace root or propedge/ without external dependencies */
for (const envPath of [path.join(__dirname, '..', '.env'), path.join(__dirname, '.env')]) {
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
    break;
  }
}
const express = require('express');
const { WebSocketServer } = require('ws');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const db = require('./lib/db');
const prices = require('./lib/prices');
const candles = require('./lib/candles');
const engine = require('./lib/engine');
const accountService = require('./lib/mt5/account-service');
const dataSyncService = require('./lib/mt5/data-sync-service');
const metricsService = require('./lib/mt5/metrics-service');
const permissionService = require('./lib/mt5/permission-service');
const eventProcessor = require('./lib/mt5/event-processor');
const provisioningService = require('./lib/mt5/provisioning-service');
const cryptoUtil = require('./lib/mt5/crypto-util');
const kycService = require('./lib/kyc/kyc-service');
const fraudEngine = require('./lib/kyc/fraud-engine');
const ledgerService = require('./lib/payments/ledger-service');
const cnnService = require('./lib/analytics/cnn-service');
const seed = require('./lib/seed');

const PORT = process.env.PORT || 3000;
const fresh = db.load();
if (fresh || db.data.users.length === 0) seed.run();

/* JWT secret: env var, or generated once and kept in data/ (never hard-coded) */
const SECRET_FILE = path.join(db.DATA_DIR, 'jwt-secret.txt');
let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  JWT_SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
}

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); next(); });
app.use(express.json({ limit: '4mb' }));

/* ------------------------------------------------------------- helpers */
const r2 = engine.r2;
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 200);
const num = (v) => (v === '' || v == null ? NaN : Number(v));
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, phone: u.phone || '', country: u.country, role: u.role, status: u.status, created_at: u.created_at };
}
function sign(u) { return jwt.sign({ id: u.id, role: u.role }, JWT_SECRET, { expiresIn: '7d' }); }

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return next(httpError(401, 'Please log in'));
  let payload;
  try { payload = jwt.verify(token, JWT_SECRET); } catch (e) { return next(httpError(401, 'Session expired - please log in again')); }
  const user = db.byId('users', payload.id);
  if (!user) return next(httpError(401, 'Account no longer exists'));
  if (user.status !== 'active') return next(httpError(403, 'This account is suspended'));
  req.user = user;
  next();
}
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return next(httpError(403, 'Admin access only'));
  next();
}

/* tiny in-memory login limiter: 8 failed attempts / 10 minutes per ip+email */
const fails = new Map();
function limited(key) {
  const rec = fails.get(key);
  return rec && rec.count >= 8 && Date.now() - rec.first < 600000;
}
function noteFail(key) {
  const rec = fails.get(key);
  if (!rec || Date.now() - rec.first > 600000) fails.set(key, { count: 1, first: Date.now() });
  else rec.count++;
}

function ownedAccount(req) {
  const a = db.byId('trading_accounts', req.params.id);
  if (!a || a.user_id !== req.user.id) throw httpError(404, 'Trading account not found');
  return a;
}
function ownedTrade(req) {
  const t = db.byId('trades', req.params.id);
  if (!t || t.user_id !== req.user.id) throw httpError(404, 'Trade not found');
  return t;
}

/* ---------------------------------------------------------- public API */
app.get('/trading-terminal', (req, res) => res.redirect('/#markets'));

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

app.get('/api/news', (req, res) => {
  res.json([
    { id: 1, title: 'Federal Reserve Holds Interest Rates Steady, Signals Gradual Quantitative Easing', category: 'FOREX', time: '10m ago', impact: 'HIGH', sentiment: 'BULLISH' },
    { id: 2, title: 'Gold (XAU/USD) Climbs to Historic Highs Amid Geopolitical Hedging', category: 'METALS', time: '35m ago', impact: 'HIGH', sentiment: 'BULLISH' },
    { id: 3, title: 'US Non-Farm Payrolls (NFP) Beat Expectations with +215K New Jobs', category: 'MACRO', time: '1h ago', impact: 'HIGH', sentiment: 'NEUTRAL' },
    { id: 4, title: 'Bitcoin Holds Ground Above $96,000 as Institutional ETF Inflows Surge', category: 'CRYPTO', time: '2h ago', impact: 'MEDIUM', sentiment: 'BULLISH' },
    { id: 5, title: 'Crude Oil (USOIL) Rebounds as Supply Constraints Tighten Global Inventories', category: 'ENERGY', time: '3h ago', impact: 'MEDIUM', sentiment: 'BEARISH' }
  ]);
});

app.get('/api/ai/analysis', ah(async (req, res) => {
  const symbol = (req.query.symbol || 'BTCUSD').toUpperCase();
  const timeframe = req.query.timeframe || 'M15';
  const result = await cnnService.analyze(symbol, timeframe);
  res.json(result);
}));

app.get('/api/calendar', (req, res) => {
  res.json({
    source: 'PropEdge Economic Calendar (Sandbox Schedule)',
    events: [
      { id: 1, time: '13:30 UTC', currency: 'USD', impact: 'HIGH', title: 'Non-Farm Payrolls (NFP)', actual: '215K', forecast: '190K', previous: '185K' },
      { id: 2, time: '19:00 UTC', currency: 'USD', impact: 'HIGH', title: 'FOMC Interest Rate Decision', actual: '--', forecast: '4.50%', previous: '4.50%' },
      { id: 3, time: '12:15 UTC', currency: 'EUR', impact: 'HIGH', title: 'ECB Monetary Policy Statement', actual: '--', forecast: '2.75%', previous: '2.75%' },
      { id: 4, time: '07:00 UTC', currency: 'GBP', impact: 'MEDIUM', title: 'UK CPI YoY', actual: '2.6%', forecast: '2.5%', previous: '2.3%' }
    ]
  });
});

app.get('/api/prices', (req, res) => res.json({ ts: Date.now(), prices: prices.all() }));

app.get('/api/markets', ah(async (req, res) => {
  const summary = await candles.getMarketsSummary();
  res.json(summary);
}));

app.get('/api/markets/status', (req, res) => {
  res.json(candles.getStatus());
});

app.get('/api/markets/health', (req, res) => {
  res.json(prices.health());
});

app.get('/api/markets/:symbol/candles', ah(async (req, res) => {
  const symbol = req.params.symbol;
  const tf = req.query.timeframe || req.query.tf || 'M15';
  const data = await candles.getCandles(symbol, tf);
  res.json(data);
}));

app.get('/api/markets/:symbol/history', ah(async (req, res) => {
  const symbol = req.params.symbol;
  const tf = req.query.timeframe || req.query.tf || 'M15';
  const data = await candles.getCandles(symbol, tf);
  res.json(data);
}));

app.get('/api/challenges', (req, res) => {
  const list = db.data.challenges.filter((c) => c.active !== false)
    .sort((a, b) => a.account_size - b.account_size || a.price - b.price);
  res.json(list);
});

/* ---------------------------------------------------------------- auth */
app.post('/api/auth/register', ah(async (req, res) => {
  const b = req.body || {};
  const name = clean(b.name, 60), email = clean(b.email, 120).toLowerCase();
  const phone = clean(b.phone, 25), country = clean(b.country, 60);
  const password = String(b.password || '');
  if (name.length < 2) throw httpError(400, 'Please enter your full name');
  if (!EMAIL_RE.test(email)) throw httpError(400, 'Please enter a valid email address');
  if (phone && !/^[0-9+()\-\s]{7,25}$/.test(phone)) throw httpError(400, 'Phone number looks invalid');
  if (!country) throw httpError(400, 'Please choose your country');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) throw httpError(400, 'Password needs 8+ characters with letters and numbers');
  if (b.confirm !== undefined && b.confirm !== password) throw httpError(400, 'Passwords do not match');
  if (!b.terms) throw httpError(400, 'Please accept the Terms & Risk Disclosure');
  if (db.data.users.some((u) => u.email === email)) throw httpError(409, 'An account with this email already exists');

  const user = db.insert('users', {
    name, email, phone, country, role: 'user', status: 'active',
    password_hash: await bcrypt.hash(password, 10), created_at: new Date().toISOString()
  });
  engine.notify(user.id, 'info', 'Welcome to PropEdge', 'Your profile is ready. Choose a challenge to start trading.');
  res.status(201).json({ token: sign(user), user: publicUser(user) });
}));

app.post('/api/auth/login', ah(async (req, res) => {
  const email = clean(req.body && req.body.email, 120).toLowerCase();
  const password = String((req.body && req.body.password) || '');
  const key = req.ip + '|' + email;
  if (limited(key)) throw httpError(429, 'Too many attempts. Try again in a few minutes.');
  const user = db.data.users.find((u) => u.email === email);
  const ok = user && await bcrypt.compare(password, user.password_hash);
  if (!ok) { noteFail(key); throw httpError(401, 'Wrong email or password'); }
  if (user.status !== 'active') throw httpError(403, 'This account is suspended. Please contact support.');
  fails.delete(key);
  user.last_login = new Date().toISOString();
  db.save();
  res.json({ token: sign(user), user: publicUser(user) });
}));

app.get('/api/auth/me', auth, (req, res) => res.json(publicUser(req.user)));

app.put('/api/auth/me', auth, (req, res) => {
  const b = req.body || {};
  const name = clean(b.name, 60), phone = clean(b.phone, 25), country = clean(b.country, 60);
  if (name.length < 2) throw httpError(400, 'Please enter your full name');
  if (phone && !/^[0-9+()\-\s]{7,25}$/.test(phone)) throw httpError(400, 'Phone number looks invalid');
  if (!country) throw httpError(400, 'Please choose your country');
  Object.assign(req.user, { name, phone, country });
  db.save();
  res.json(publicUser(req.user));
});

app.put('/api/auth/password', auth, ah(async (req, res) => {
  const cur = String(req.body.current || ''), next = String(req.body.password || '');
  if (!(await bcrypt.compare(cur, req.user.password_hash))) throw httpError(400, 'Current password is wrong');
  if (next.length < 8 || !/[A-Za-z]/.test(next) || !/[0-9]/.test(next)) throw httpError(400, 'New password needs 8+ characters with letters and numbers');
  req.user.password_hash = await bcrypt.hash(next, 10);
  db.save();
  res.json({ ok: true });
}));

function deleteUserCascade(user) {
  const accts = db.data.trading_accounts.filter((a) => a.user_id === user.id).map((a) => a.id);
  db.data.journal.filter((j) => j.user_id === user.id && j.screenshot).forEach((j) => removeUpload(j.screenshot));
  db.removeWhere('trades', (t) => t.user_id === user.id || accts.includes(t.account_id));
  db.removeWhere('trading_accounts', (a) => a.user_id === user.id);
  db.removeWhere('journal', (j) => j.user_id === user.id);
  db.removeWhere('payouts', (p) => p.user_id === user.id);
  db.removeWhere('payments', (p) => p.user_id === user.id);
  db.removeWhere('notifications', (n) => n.user_id === user.id);
  db.remove('users', user.id);
}

app.delete('/api/auth/me', auth, ah(async (req, res) => {
  if (req.user.role === 'admin') throw httpError(400, 'The admin account cannot be deleted here');
  if (!(await bcrypt.compare(String(req.body.password || ''), req.user.password_hash))) throw httpError(400, 'Password is wrong');
  deleteUserCascade(req.user);
  res.json({ ok: true });
}));

/* ------------------------------------------------------ coupons / checkout */
function findCoupon(code, challenge) {
  code = clean(code, 30).toUpperCase();
  if (!code) return { coupon: null, discount: 0 };
  const c = db.data.coupons.find((x) => x.code === code);
  if (!c || c.active === false) throw httpError(400, 'Coupon code is not valid');
  if (c.expires_at && new Date(c.expires_at) < new Date()) throw httpError(400, 'This coupon has expired');
  if (c.max_uses && c.used >= c.max_uses) throw httpError(400, 'This coupon has reached its usage limit');
  if (c.challenge_id && c.challenge_id !== challenge.id) throw httpError(400, 'This coupon does not apply to the selected challenge');
  const raw = c.type === 'fixed' ? c.value : challenge.price * c.value / 100;
  return { coupon: c, discount: r2(Math.min(challenge.price, raw)) };
}

app.post('/api/coupons/validate', auth, (req, res) => {
  const ch = db.byId('challenges', req.body.challenge_id);
  if (!ch) throw httpError(404, 'Challenge not found');
  const { coupon, discount } = findCoupon(req.body.coupon, ch);
  res.json({ code: coupon && coupon.code, discount, total: r2(ch.price - discount) });
});

const GATEWAYS = ['card', 'upi', 'paypal', 'usdt'];
app.post('/api/checkout', auth, ah(async (req, res) => {
  const b = req.body || {};
  const ch = db.byId('challenges', b.challenge_id);
  if (!ch || ch.active === false) throw httpError(404, 'Challenge not found');
  if (!GATEWAYS.includes(b.gateway)) throw httpError(400, 'Choose a payment method');
  if (!b.terms) throw httpError(400, 'Please accept the Terms & Risk Disclosure');
  const { coupon, discount } = findCoupon(b.coupon, ch);
  const total = r2(ch.price - discount);

  // ---- SIMULATED gateway. No real money moves and card numbers are never sent/stored.
  let last4 = null;
  if (b.gateway === 'card') {
    last4 = clean(b.last4, 4);
    if (!/^\d{4}$/.test(last4)) throw httpError(400, 'Enter a valid card number');
  } else if (b.gateway === 'upi') {
    if (!/^[\w.\-]{2,}@[A-Za-z]{2,}$/.test(clean(b.reference, 60))) throw httpError(400, 'Enter a valid UPI ID (name@bank)');
  } else if (b.gateway === 'paypal') {
    if (!EMAIL_RE.test(clean(b.reference, 120))) throw httpError(400, 'Enter your PayPal email');
  } else if (b.gateway === 'usdt') {
    if (clean(b.reference, 120).length < 10) throw httpError(400, 'Enter the wallet address you are paying from');
  }
  const declined = b.gateway === 'card' && last4 === '0002';   // test card that always declines

  const payment = db.insert('payments', {
    user_id: req.user.id, challenge_id: ch.id, account_id: null, amount: total, discount, currency: 'USD',
    gateway: b.gateway, status: declined ? 'failed' : 'paid', coupon: coupon ? coupon.code : null,
    last4, reference: 'PE-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
    created_at: new Date().toISOString()
  });
  if (declined) return res.status(402).json({ error: 'Payment declined by the (test) card issuer. Try another card.', payment });

  const account = await accountService.provisionAccountForChallenge(req.user, ch, payment);
  payment.account_id = account.id;
  ledgerService.recordEntry({
    user_id: req.user.id,
    account_id: account.id,
    type: 'CHALLENGE_FEE',
    amount: total,
    currency: 'USD',
    provider: b.gateway,
    reference_id: payment.reference,
    idempotency_key: 'checkout_' + payment.reference,
    meta: { challenge_id: ch.id, discount }
  });
  if (coupon) coupon.used = (coupon.used || 0) + 1;
  const isPending = account.status === 'pending_setup' || account.provisioning_status === 'PENDING_MT5_SETUP';
  engine.notify(req.user.id, 'info', 'Challenge purchased',
    ch.name + (isPending ? ' is awaiting MT5 platform setup.' : ' is active (account #' + account.id + '). Trade the rules, hit the target, get funded.'));
  db.save();
  res.status(201).json({ payment, account: engine.accountView(account) });
}));

app.get('/api/ledger', auth, (req, res) => {
  res.json(db.data.financial_ledger.filter((e) => e.user_id === req.user.id).sort((a, b) => b.id - a.id));
});

app.post('/api/webhooks/cashfree', (req, res) => {
  const sig = req.headers['x-webhook-signature'];
  const ts = req.headers['x-webhook-timestamp'];
  const secret = process.env.CASHFREE_WEBHOOK_SECRET || '';
  if (!ledgerService.verifyCashfreeWebhook(JSON.stringify(req.body || {}), sig, ts, secret)) {
    return res.status(401).json({ error: 'Invalid Cashfree webhook signature' });
  }
  const data = (req.body && req.body.data) || {};
  const order = data.order || {};
  ledgerService.recordEntry({
    type: 'CASHFREE_WEBHOOK',
    amount: order.order_amount || 0,
    currency: order.order_currency || 'INR',
    provider: 'cashfree',
    reference_id: order.order_id || null,
    idempotency_key: 'cf_' + (order.order_id || Date.now()),
    meta: req.body
  });
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', (req, res) => {
  const email = clean((req.body || {}).email, 120).toLowerCase();
  const user = db.data.users.find((u) => u.email === email);
  if (!user) return res.json({ ok: true, message: 'If that email exists, a reset token has been generated.' });
  const token = crypto.randomBytes(24).toString('hex');
  db.insert('password_resets', { user_id: user.id, token, expires_at: Date.now() + 3600000, used: false });
  res.json({ ok: true, message: 'Password reset token generated (SMTP sandbox mode).', sandbox_token: token });
});

app.post('/api/auth/reset-password', ah(async (req, res) => {
  const b = req.body || {};
  const rec = db.data.password_resets.find((r) => r.token === b.token && !r.used && r.expires_at > Date.now());
  if (!rec) throw httpError(400, 'Invalid or expired reset token');
  const pw = String(b.password || '');
  if (pw.length < 8) throw httpError(400, 'Password must be at least 8 characters');
  const user = db.byId('users', rec.user_id);
  if (!user) throw httpError(404, 'User not found');
  user.password_hash = await bcrypt.hash(pw, 10);
  rec.used = true;
  db.save();
  res.json({ ok: true, message: 'Password updated successfully.' });
}));

app.get('/api/payments', auth, (req, res) => {
  const list = db.data.payments.filter((p) => p.user_id === req.user.id)
    .sort((a, b) => b.id - a.id)
    .map((p) => { const c = db.byId('challenges', p.challenge_id); return Object.assign({}, p, { plan_name: c ? c.name : 'Challenge' }); });
  res.json(list);
});

/* ------------------------------------------------------ trading accounts */
app.get('/api/accounts', auth, (req, res) => {
  res.json(db.data.trading_accounts.filter((a) => a.user_id === req.user.id).sort((a, b) => b.id - a.id).map(engine.accountView));
});

app.get('/api/accounts/:id', auth, (req, res) => res.json(engine.accountView(ownedAccount(req))));

app.put('/api/accounts/:id', auth, (req, res) => {
  const a = ownedAccount(req);
  const label = clean(req.body.label, 40);
  if (label.length < 2) throw httpError(400, 'Give the account a name (2-40 characters)');
  a.label = label;
  db.save();
  res.json(engine.accountView(a));
});

app.delete('/api/accounts/:id', auth, (req, res) => {
  const a = ownedAccount(req);
  if (db.data.payouts.some((p) => p.account_id === a.id && ['pending', 'under_review', 'processing'].includes(p.status))) {
    throw httpError(400, 'Cancel or wait for the pending payout on this account first');
  }
  db.removeWhere('trades', (t) => t.account_id === a.id);
  db.data.journal.forEach((j) => { if (j.account_id === a.id) { j.account_id = null; j.trade_id = null; } });
  db.remove('trading_accounts', a.id);
  res.json({ ok: true });
});

/* ------------------------------------------- Phase 2/3 trading-accounts API */
function sanitizeTradingAccountForTrader(account) {
  const view = engine.accountView(account);
  delete view.encrypted_password;
  delete view.password;
  return Object.assign(view, {
    mt5_login: account.login,
    mt5_server: account.server,
    currency: account.currency || 'USD',
    leverage: account.leverage || (account.rules && account.rules.leverage) || 100,
    initial_balance: account.account_size,
    current_balance: account.balance,
    current_equity: account.equity,
    provisioning_status: account.provisioning_status || (account.status === 'pending_setup' ? 'PENDING_MT5_SETUP' : 'ACTIVE'),
    last_sync_at: account.last_sync_at || null,
    is_mock: !!account.is_mock || account.provider === 'mock',
    setup_message: (account.provisioning_status === 'PENDING_MT5_SETUP' || account.status === 'pending_setup')
      ? 'Your challenge has been purchased successfully. Your trading account will be activated once platform integration is configured.'
      : null
  });
}

app.get('/api/trading-accounts/my-account', auth, (req, res) => {
  const list = db.data.trading_accounts
    .filter((a) => a.user_id === req.user.id)
    .sort((a, b) => b.id - a.id)
    .map(sanitizeTradingAccountForTrader);
  res.json(list);
});

app.get('/api/trading-accounts/:id', auth, (req, res) => {
  const a = db.byId('trading_accounts', req.params.id);
  if (!a) throw httpError(404, 'Trading account not found');
  if (!permissionService.canAccessAccount(req.user, a)) throw httpError(403, 'Access denied to trading account');
  res.json(sanitizeTradingAccountForTrader(a));
});

app.get('/api/trading-accounts/:id/metrics', auth, (req, res) => {
  const a = db.byId('trading_accounts', req.params.id);
  if (!a) throw httpError(404, 'Trading account not found');
  if (!permissionService.canAccessAccount(req.user, a)) throw httpError(403, 'Access denied to trading account metrics');
  res.json(metricsService.getAccountMetrics(a));
});

app.get('/api/trading-accounts/:id/history', auth, (req, res) => {
  const a = db.byId('trading_accounts', req.params.id);
  if (!a) throw httpError(404, 'Trading account not found');
  if (!permissionService.canAccessAccount(req.user, a)) throw httpError(403, 'Access denied to trading account history');
  const trades = (db.data.trades || []).filter((t) => t.account_id === a.id && t.status === 'closed').sort((x, y) => y.id - x.id);
  const events = (db.data.trading_events || []).filter((e) => e.accountId === a.id).slice(-50).reverse();
  res.json({ accountId: a.id, trades, syncedEvents: events });
});

/* ------------------------------------------- Phase 18 Trader KYC & Fraud */
app.get('/api/kyc/status', auth, (req, res) => {
  const rec = kycService.getOrCreateVerification(req.user);
  const settings = kycService.getPublicSettings();
  const alerts = (db.data.fraud_alerts || []).filter((f) => f.userId === req.user.id);
  res.json({
    verification: rec,
    eligibleDocuments: kycService.getEligibleDocuments(rec.documentCountry || req.user.country),
    policy: {
      kycEnabled: settings.kycEnabled,
      faceVerificationEnabled: settings.faceVerificationEnabled,
      requireKycForFundedFeatures: settings.requireKycForFundedFeatures,
      requireKycForPayouts: settings.requireKycForPayouts,
      manualReviewEnabled: settings.manualReviewEnabled,
      maxRetryAttempts: settings.maxRetryAttempts
    },
    alerts
  });
});

app.post('/api/kyc/consent', auth, (req, res) => {
  const rec = kycService.recordConsent(req.user, {
    accepted: !!(req.body && req.body.accepted),
    policyVersion: req.body && req.body.policyVersion,
    ipAddress: req.ip
  });
  res.json({ ok: true, verification: rec });
});

app.post('/api/kyc/personal-info', auth, (req, res) => {
  const rec = kycService.savePersonalInfo(req.user, req.body || {});
  res.json({ ok: true, verification: rec });
});

app.post('/api/kyc/submit-document', auth, (req, res) => {
  const rec = kycService.submitDocument(req.user, req.body || {});
  const risk = fraudEngine.evaluateRiskForUser(req.user, { unusualSessionChange: !!(req.body && req.body.unusualSessionChange) });
  res.json({ ok: true, verification: rec, riskAssessment: { riskScore: risk.riskScore, flags: risk.flags } });
});

app.post('/api/kyc/start-session', auth, (req, res) => {
  const session = kycService.startLivenessSession(req.user);
  res.json({ ok: true, session });
});

app.post('/api/kyc/manual-review', auth, (req, res) => {
  const rec = kycService.requestManualReview(req.user, req.body && req.body.reason);
  res.json({ ok: true, verification: rec });
});

app.post('/api/kyc/appeal', auth, (req, res) => {
  const { alertId, appealText } = req.body || {};
  const alert = fraudEngine.submitAppeal(alertId, req.user.id, appealText);
  res.json({ ok: true, alert });
});

app.delete('/api/kyc/data', auth, (req, res) => {
  const result = kycService.deleteUserKycData(req.user.id, req.user.id);
  res.json(result);
});

/* ------------------------------------------- Webhooks (MT5 + KYC) */
app.post('/api/webhooks/mt5', (req, res) => {
  const cfg = accountService.getStoredConfig();
  if (cfg && cfg.encryptedWebhook) {
    const secret = cryptoUtil.decrypt(cfg.encryptedWebhook);
    const sig = req.headers['x-mt5-signature'] || req.headers['x-webhook-signature'];
    if (!eventProcessor.verifyWebhookSignature(JSON.stringify(req.body || {}), sig, secret)) {
      return res.status(401).json({ error: 'Invalid MT5 webhook signature' });
    }
  }
  const result = eventProcessor.processWebhookEvent(req.body || {});
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/webhooks/kyc', (req, res) => {
  const rawCfg = (db.data.kyc_configs || []).find((c) => c.active !== false);
  if (rawCfg && rawCfg.encryptedWebhookSecret) {
    const secret = cryptoUtil.decrypt(rawCfg.encryptedWebhookSecret);
    const sig = req.headers['x-kyc-signature'] || req.headers['x-webhook-signature'];
    if (!kycService.verifyWebhookSignature(JSON.stringify(req.body || {}), sig, secret)) {
      return res.status(401).json({ error: 'Invalid KYC webhook signature' });
    }
  }
  const result = kycService.handleProviderWebhook(req.body || {});
  res.status(result.ok ? 200 : 404).json(result);
});

app.get('/api/accounts/:id/analytics', auth, (req, res) => res.json(engine.analytics(ownedAccount(req))));

/* --------------------------------------------------------------- trades */
app.get('/api/accounts/:id/trades', auth, (req, res) => {
  const a = ownedAccount(req);
  let list = db.data.trades.filter((t) => t.account_id === a.id);
  if (req.query.status === 'open' || req.query.status === 'closed') list = list.filter((t) => t.status === req.query.status);
  list.sort((x, y) => new Date(y.status === 'closed' ? y.closed_at : y.opened_at) - new Date(x.status === 'closed' ? x.closed_at : x.opened_at));
  res.json(list.map(engine.tradeView));
});

app.post('/api/accounts/:id/trades', auth, (req, res) => {
  const a = ownedAccount(req);
  const t = engine.openTrade(a, req.body || {});
  res.status(201).json({ trade: engine.tradeView(t), account: engine.accountView(a) });
});

app.put('/api/trades/:id', auth, (req, res) => {
  const t = ownedTrade(req);
  res.json(engine.tradeView(engine.updateTrade(t, req.body || {})));
});

app.post('/api/trades/:id/close', auth, (req, res) => {
  const t = ownedTrade(req);
  if (t.status !== 'open') throw httpError(400, 'Trade is already closed');
  engine.closeTrade(t, prices.get(t.symbol), 'MANUAL');
  const a = db.byId('trading_accounts', t.account_id);
  engine.evaluate(a);
  res.json({ trade: engine.tradeView(t), account: engine.accountView(a) });
});

app.post('/api/accounts/:id/close-all', auth, (req, res) => {
  const a = ownedAccount(req);
  const open = engine.openTradesOf(a.id);
  open.forEach((t) => engine.closeTrade(t, prices.get(t.symbol), 'MANUAL'));
  engine.evaluate(a);
  res.json({ closed: open.length, account: engine.accountView(a) });
});

/* Pending orders & price alerts */
app.get('/api/accounts/:id/orders', auth, (req, res) => {
  const a = ownedAccount(req);
  const status = req.query.status || 'pending';
  res.json(db.data.pending_orders.filter((o) => o.account_id === a.id && (status === 'all' || o.status === status)).sort((x, y) => y.id - x.id));
});

app.post('/api/accounts/:id/orders', auth, (req, res) => {
  const a = ownedAccount(req);
  const order = engine.placePendingOrder(a, req.body || {});
  res.status(201).json(order);
});

app.delete('/api/orders/:id', auth, (req, res) => {
  const o = db.byId('pending_orders', req.params.id);
  if (!o || o.user_id !== req.user.id) throw httpError(404, 'Pending order not found');
  res.json(engine.cancelPendingOrder(o));
});

app.get('/api/alerts', auth, (req, res) => {
  res.json(db.data.price_alerts.filter((al) => al.user_id === req.user.id).sort((x, y) => y.id - x.id));
});

app.post('/api/alerts', auth, (req, res) => {
  const b = req.body || {};
  const symbol = String(b.symbol || '').toUpperCase();
  if (!prices.SYMBOLS[symbol]) throw httpError(400, 'Unknown symbol');
  const targetPrice = num(b.target_price);
  if (!(targetPrice > 0)) throw httpError(400, 'Target price must be positive');
  const condition = b.condition === 'below' ? 'below' : 'above';
  const al = db.insert('price_alerts', {
    user_id: req.user.id, symbol, target_price: targetPrice, condition,
    note: clean(b.note, 120), status: 'active', created_at: new Date().toISOString()
  });
  res.status(201).json(al);
});

app.delete('/api/alerts/:id', auth, (req, res) => {
  const al = db.byId('price_alerts', req.params.id);
  if (!al || al.user_id !== req.user.id) throw httpError(404, 'Alert not found');
  db.remove('price_alerts', al.id);
  res.json({ ok: true });
});

/* -------------------------------------------------------------- journal */
const TAGS = ['Disciplined', 'Emotional', 'Mistake', 'Lesson', 'Neutral'];
const UPLOAD_RE = /^\/uploads\/[a-f0-9]{24}\.(jpg|png|webp)$/;

function removeUpload(url) {
  if (!url || !UPLOAD_RE.test(url)) return;
  fs.unlink(path.join(db.UPLOAD_DIR, path.basename(url)), () => {});
}

function journalInput(req, existing) {
  const b = req.body || {};
  const title = clean(b.title, 80), notes = clean(b.notes, 3000);
  const tag = TAGS.includes(b.tag) ? b.tag : 'Neutral';
  if (title.length < 2) throw httpError(400, 'Please add a title');
  if (notes.length < 2) throw httpError(400, 'Please write a few notes');
  let account_id = existing ? existing.account_id : null;
  let trade_id = existing ? existing.trade_id : null;
  if (b.account_id !== undefined) {
    account_id = null;
    if (b.account_id) {
      const a = db.byId('trading_accounts', b.account_id);
      if (!a || a.user_id !== req.user.id) throw httpError(400, 'Unknown account');
      account_id = a.id;
    }
  }
  if (b.trade_id !== undefined) {
    trade_id = null;
    if (b.trade_id) {
      const t = db.byId('trades', b.trade_id);
      if (!t || t.user_id !== req.user.id) throw httpError(400, 'Unknown trade');
      trade_id = t.id;
      account_id = t.account_id;
    }
  }
  let screenshot = existing ? existing.screenshot : null;
  if (b.screenshot !== undefined) {
    if (b.screenshot === null || b.screenshot === '') screenshot = null;
    else if (UPLOAD_RE.test(b.screenshot) && fs.existsSync(path.join(db.UPLOAD_DIR, path.basename(b.screenshot)))) screenshot = b.screenshot;
    else throw httpError(400, 'Invalid screenshot');
  }
  return { title, notes, tag, account_id, trade_id, screenshot };
}

app.get('/api/journal', auth, (req, res) => {
  let list = db.data.journal.filter((j) => j.user_id === req.user.id);
  if (req.query.tag && TAGS.includes(req.query.tag)) list = list.filter((j) => j.tag === req.query.tag);
  if (req.query.q) {
    const q = String(req.query.q).toLowerCase();
    list = list.filter((j) => (j.title + ' ' + j.notes).toLowerCase().includes(q));
  }
  list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  res.json(list.map((j) => {
    const t = j.trade_id ? db.byId('trades', j.trade_id) : null;
    return Object.assign({}, j, { trade: t ? { id: t.id, symbol: t.symbol, direction: t.direction, profit: t.profit, status: t.status } : null });
  }));
});

app.post('/api/journal', auth, (req, res) => {
  const now = new Date().toISOString();
  res.status(201).json(db.insert('journal', Object.assign(journalInput(req), { user_id: req.user.id, created_at: now, updated_at: now })));
});

app.put('/api/journal/:id', auth, (req, res) => {
  const j = db.byId('journal', req.params.id);
  if (!j || j.user_id !== req.user.id) throw httpError(404, 'Journal entry not found');
  const input = journalInput(req, j);
  if (j.screenshot && j.screenshot !== input.screenshot) removeUpload(j.screenshot);
  Object.assign(j, input, { updated_at: new Date().toISOString() });
  db.save();
  res.json(j);
});

app.delete('/api/journal/:id', auth, (req, res) => {
  const j = db.byId('journal', req.params.id);
  if (!j || j.user_id !== req.user.id) throw httpError(404, 'Journal entry not found');
  removeUpload(j.screenshot);
  db.remove('journal', j.id);
  res.json({ ok: true });
});

app.post('/api/uploads', auth, (req, res) => {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String((req.body && req.body.data_url) || ''));
  if (!m) throw httpError(400, 'Only PNG, JPEG or WebP images are accepted');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 2.5 * 1024 * 1024) throw httpError(400, 'Image is too large (max 2.5 MB)');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const name = crypto.randomBytes(12).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(db.UPLOAD_DIR, name), buf);
  res.status(201).json({ url: '/uploads/' + name });
});

/* -------------------------------------------------------------- payouts */
const PAYOUT_METHODS = ['bank', 'upi', 'paypal', 'usdt'];
const MIN_PAYOUT = 10;

function payoutInfo(a) {
  const gross = a.status === 'funded' ? Math.max(0, r2(a.balance - a.account_size)) : 0;
  const split = a.rules.profit_split;
  return { account_id: a.id, status: a.status, profit_split: split, available_profit: gross, eligible_amount: r2(gross * split / 100), min_payout: MIN_PAYOUT };
}

app.get('/api/accounts/:id/payout-info', auth, (req, res) => res.json(payoutInfo(ownedAccount(req))));

app.get('/api/payouts', auth, (req, res) => {
  const list = db.data.payouts.filter((p) => p.user_id === req.user.id).sort((a, b) => b.id - a.id).map((p) => {
    const a = db.byId('trading_accounts', p.account_id);
    return Object.assign({}, p, { account_label: a ? a.label : 'Deleted account' });
  });
  res.json(list);
});

function payoutFields(req) {
  const method = req.body.method;
  const details = clean(req.body.details, 120);
  if (!PAYOUT_METHODS.includes(method)) throw httpError(400, 'Choose a payout method');
  if (details.length < 4) throw httpError(400, 'Add your bank / UPI / PayPal / wallet details');
  return { method, details };
}

app.post('/api/payouts', auth, (req, res) => {
  const a = db.byId('trading_accounts', req.body.account_id);
  if (!a || a.user_id !== req.user.id) throw httpError(404, 'Trading account not found');
  if (a.status !== 'funded') throw httpError(400, 'Payouts are only available on funded accounts');
  const info = payoutInfo(a);
  const amount = r2(num(req.body.amount));
  if (!(amount >= MIN_PAYOUT)) throw httpError(400, 'Minimum payout is $' + MIN_PAYOUT);
  if (amount > info.eligible_amount + 1e-9) throw httpError(400, 'You can withdraw at most $' + info.eligible_amount.toFixed(2));
  const f = payoutFields(req);
  const gross = r2(amount / (a.rules.profit_split / 100));
  a.balance = r2(a.balance - gross);                    // profit is reserved while the payout is open
  const p = db.insert('payouts', Object.assign({
    user_id: req.user.id, account_id: a.id, amount, gross, status: 'pending',
    created_at: new Date().toISOString(), updated_at: new Date().toISOString()
  }, f));
  engine.notify(req.user.id, 'payout', 'Payout requested', '$' + amount.toFixed(2) + ' payout for account #' + a.id + ' is pending review.');
  db.save();
  res.status(201).json(p);
});

app.put('/api/payouts/:id', auth, (req, res) => {
  const p = db.byId('payouts', req.params.id);
  if (!p || p.user_id !== req.user.id) throw httpError(404, 'Payout not found');
  if (p.status !== 'pending') throw httpError(400, 'Only pending payouts can be edited');
  const a = db.byId('trading_accounts', p.account_id);
  if (!a) throw httpError(400, 'The trading account no longer exists');
  const f = payoutFields(req);
  const amount = r2(num(req.body.amount));
  const max = payoutInfo(a).eligible_amount + p.amount;             // what was reserved + what is still free
  if (!(amount >= MIN_PAYOUT)) throw httpError(400, 'Minimum payout is $' + MIN_PAYOUT);
  if (amount > max + 1e-9) throw httpError(400, 'You can withdraw at most $' + max.toFixed(2));
  const gross = r2(amount / (a.rules.profit_split / 100));
  a.balance = r2(a.balance + p.gross - gross);
  Object.assign(p, f, { amount, gross, updated_at: new Date().toISOString() });
  db.save();
  res.json(p);
});

app.delete('/api/payouts/:id', auth, (req, res) => {
  const p = db.byId('payouts', req.params.id);
  if (!p || p.user_id !== req.user.id) throw httpError(404, 'Payout not found');
  if (p.status !== 'pending') throw httpError(400, 'Only pending payouts can be cancelled');
  const a = db.byId('trading_accounts', p.account_id);
  if (a) a.balance = r2(a.balance + p.gross);
  db.remove('payouts', p.id);
  res.json({ ok: true });
});

/* -------------------------------------------------------- notifications */
app.get('/api/notifications', auth, (req, res) => {
  const mine = db.data.notifications.filter((n) => n.user_id === req.user.id).sort((a, b) => b.id - a.id);
  res.json({ unread: mine.filter((n) => !n.read).length, items: mine.slice(0, 100) });
});
app.get('/api/notifications/count', auth, (req, res) => {
  res.json({ unread: db.data.notifications.filter((n) => n.user_id === req.user.id && !n.read).length });
});
app.post('/api/notifications/read-all', auth, (req, res) => {
  db.data.notifications.forEach((n) => { if (n.user_id === req.user.id) n.read = true; });
  db.save();
  res.json({ ok: true });
});
app.put('/api/notifications/:id/read', auth, (req, res) => {
  const n = db.byId('notifications', req.params.id);
  if (!n || n.user_id !== req.user.id) throw httpError(404, 'Notification not found');
  n.read = true;
  db.save();
  res.json(n);
});
app.delete('/api/notifications/:id', auth, (req, res) => {
  const n = db.byId('notifications', req.params.id);
  if (!n || n.user_id !== req.user.id) throw httpError(404, 'Notification not found');
  db.remove('notifications', n.id);
  res.json({ ok: true });
});

/* ---------------------------------------------------------------- admin */
const admin = express.Router();
admin.use(auth, adminOnly);

admin.get('/stats', (req, res) => {
  const d = db.data, today = engine.utcDay(Date.now());
  res.json({
    traders: d.users.filter((u) => u.role === 'user').length,
    active_accounts: d.trading_accounts.filter((a) => a.status === 'active').length,
    funded_accounts: d.trading_accounts.filter((a) => a.status === 'funded').length,
    failed_accounts: d.trading_accounts.filter((a) => a.status === 'failed').length,
    challenges_today: d.payments.filter((p) => p.status === 'paid' && p.created_at.slice(0, 10) === today).length,
    revenue: r2(d.payments.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount, 0)),
    pending_payouts: d.payouts.filter((p) => ['pending', 'under_review', 'processing'].includes(p.status)).length
  });
});

admin.get('/users', (req, res) => {
  res.json(db.data.users.map((u) => Object.assign(publicUser(u), {
    accounts: db.data.trading_accounts.filter((a) => a.user_id === u.id).length,
    last_login: u.last_login || null
  })));
});
admin.put('/users/:id', (req, res) => {
  const u = db.byId('users', req.params.id);
  if (!u) throw httpError(404, 'User not found');
  if (u.role === 'admin') throw httpError(400, 'Admin users cannot be changed here');
  if (!['active', 'suspended'].includes(req.body.status)) throw httpError(400, 'Status must be active or suspended');
  u.status = req.body.status;
  db.save();
  res.json(publicUser(u));
});
admin.delete('/users/:id', (req, res) => {
  const u = db.byId('users', req.params.id);
  if (!u) throw httpError(404, 'User not found');
  if (u.role === 'admin') throw httpError(400, 'Admin users cannot be deleted');
  deleteUserCascade(u);
  res.json({ ok: true });
});

admin.get('/accounts', (req, res) => {
  res.json(db.data.trading_accounts.slice().sort((a, b) => b.id - a.id).map((a) => {
    const u = db.byId('users', a.user_id);
    return Object.assign(engine.accountView(a), { user_email: u ? u.email : '(deleted)' });
  }));
});

function challengeInput(b) {
  const type = ['1-step', '2-step', 'instant'].includes(b.type) ? b.type : null;
  const c = {
    name: clean(b.name, 40), type,
    account_size: num(b.account_size), price: num(b.price),
    profit_target: num(b.profit_target), profit_target_2: b.profit_target_2 === '' || b.profit_target_2 == null ? 0 : num(b.profit_target_2),
    daily_loss: num(b.daily_loss), max_drawdown: num(b.max_drawdown),
    leverage: num(b.leverage), profit_split: num(b.profit_split),
    min_days: b.min_days === '' || b.min_days == null ? 0 : num(b.min_days),
    active: b.active !== false && b.active !== 'false'
  };
  const bad = (m) => { throw httpError(400, m); };
  if (c.name.length < 2) bad('Name is required');
  if (!c.type) bad('Choose a challenge type');
  if (!(c.account_size >= 1000 && c.account_size <= 2000000)) bad('Account size must be between 1,000 and 2,000,000');
  if (!(c.price >= 0 && c.price <= 100000)) bad('Price must be between 0 and 100,000');
  if (!(c.profit_target >= 0 && c.profit_target <= 50)) bad('Profit target must be 0-50 %');
  if (!(c.profit_target_2 >= 0 && c.profit_target_2 <= 50)) bad('Phase 2 target must be 0-50 %');
  if (c.type !== 'instant' && c.profit_target <= 0) bad('Profit target must be above 0 for evaluation challenges');
  if (!(c.daily_loss > 0 && c.daily_loss <= 20)) bad('Daily loss must be above 0 and at most 20 %');
  if (!(c.max_drawdown > 0 && c.max_drawdown <= 50)) bad('Max drawdown must be above 0 and at most 50 %');
  if (c.max_drawdown < c.daily_loss) bad('Max drawdown should not be smaller than the daily loss limit');
  if (!(c.leverage >= 1 && c.leverage <= 500)) bad('Leverage must be between 1 and 500');
  if (!(c.profit_split >= 10 && c.profit_split <= 100)) bad('Profit split must be 10-100 %');
  if (!(c.min_days >= 0 && c.min_days <= 60)) bad('Minimum trading days must be 0-60');
  return c;
}
admin.get('/challenges', (req, res) => res.json(db.data.challenges.slice().sort((a, b) => a.account_size - b.account_size)));
admin.post('/challenges', (req, res) => res.status(201).json(db.insert('challenges', challengeInput(req.body || {}))));
admin.put('/challenges/:id', (req, res) => {
  const c = db.byId('challenges', req.params.id);
  if (!c) throw httpError(404, 'Challenge not found');
  Object.assign(c, challengeInput(req.body || {}));
  db.save();
  res.json(c);
});
admin.delete('/challenges/:id', (req, res) => {
  if (!db.remove('challenges', req.params.id)) throw httpError(404, 'Challenge not found');
  res.json({ ok: true });
});

function couponInput(b) {
  const c = {
    code: clean(b.code, 20).toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
    type: b.type === 'fixed' ? 'fixed' : 'percent', value: num(b.value),
    max_uses: b.max_uses === '' || b.max_uses == null ? 0 : num(b.max_uses),
    expires_at: b.expires_at ? new Date(b.expires_at).toISOString() : null,
    challenge_id: b.challenge_id ? Number(b.challenge_id) : null,
    active: b.active !== false && b.active !== 'false'
  };
  if (c.code.length < 3) throw httpError(400, 'Coupon code needs at least 3 letters/numbers');
  if (!(c.value > 0) || (c.type === 'percent' && c.value > 100)) throw httpError(400, 'Discount value is invalid');
  if (!(c.max_uses >= 0)) throw httpError(400, 'Max uses is invalid');
  return c;
}
admin.get('/coupons', (req, res) => res.json(db.data.coupons));
admin.post('/coupons', (req, res) => {
  const c = couponInput(req.body || {});
  if (db.data.coupons.some((x) => x.code === c.code)) throw httpError(409, 'That coupon code already exists');
  res.status(201).json(db.insert('coupons', Object.assign(c, { used: 0 })));
});
admin.put('/coupons/:id', (req, res) => {
  const c = db.byId('coupons', req.params.id);
  if (!c) throw httpError(404, 'Coupon not found');
  const n = couponInput(req.body || {});
  if (db.data.coupons.some((x) => x.code === n.code && x.id !== c.id)) throw httpError(409, 'That coupon code already exists');
  Object.assign(c, n);
  db.save();
  res.json(c);
});
admin.delete('/coupons/:id', (req, res) => {
  if (!db.remove('coupons', req.params.id)) throw httpError(404, 'Coupon not found');
  res.json({ ok: true });
});

admin.get('/payments', (req, res) => {
  res.json(db.data.payments.slice().sort((a, b) => b.id - a.id).map((p) => {
    const u = db.byId('users', p.user_id);
    const c = db.byId('challenges', p.challenge_id);
    return Object.assign({}, p, { user_email: u ? u.email : '(deleted)', plan_name: c ? c.name : 'Challenge' });
  }));
});

admin.get('/payouts', (req, res) => {
  res.json(db.data.payouts.slice().sort((a, b) => b.id - a.id).map((p) => {
    const u = db.byId('users', p.user_id);
    return Object.assign({}, p, { user_email: u ? u.email : '(deleted)' });
  }));
});
admin.put('/payouts/:id', (req, res) => {
  const p = db.byId('payouts', req.params.id);
  if (!p) throw httpError(404, 'Payout not found');
  const status = req.body.status;
  if (!['pending', 'under_review', 'processing', 'paid', 'rejected'].includes(status)) throw httpError(400, 'Unknown status');
  if (['paid', 'rejected'].includes(p.status)) throw httpError(400, 'This payout is already ' + p.status);
  if (status === 'rejected') {
    const a = db.byId('trading_accounts', p.account_id);
    if (a) a.balance = r2(a.balance + p.gross);           // give the reserved profit back
    ledgerService.recordEntry({
      user_id: p.user_id, account_id: p.account_id, type: 'PAYOUT_RELEASE',
      amount: p.gross, currency: 'USD', provider: 'internal',
      reference_id: 'PAYOUT-' + p.id, idempotency_key: 'payout_reject_' + p.id
    });
  } else if (status === 'paid') {
    ledgerService.recordEntry({
      user_id: p.user_id, account_id: p.account_id, type: 'PAYOUT_PAID',
      amount: p.amount, currency: 'USD', provider: 'internal',
      reference_id: 'PAYOUT-' + p.id, idempotency_key: 'payout_paid_' + p.id
    });
  }
  p.status = status;
  p.updated_at = new Date().toISOString();
  const text = { paid: 'was paid', rejected: 'was rejected (the amount returned to your account)', processing: 'is being processed', under_review: 'is under review', pending: 'is pending' }[status];
  engine.notify(p.user_id, 'payout', 'Payout update', 'Your $' + p.amount.toFixed(2) + ' payout ' + text + '.');
  db.save();
  res.json(p);
});

admin.get('/ledger', (req, res) => {
  res.json(db.data.financial_ledger.slice().sort((a, b) => b.id - a.id));
});

admin.get('/platform-settings', (req, res) => {
  const row = db.data.platform_settings[0] || {
    branding: { name: 'PropEdge', tagline: 'Institutional Prop Trading' },
    features: { live_trading: false, cashfree_enabled: false, kyc_required_for_payout: true, cnn_analytics: true },
    providers: {
      cashfree_app_id: process.env.CASHFREE_APP_ID ? '****' + process.env.CASHFREE_APP_ID.slice(-4) : '',
      smtp_host: process.env.EMAIL_HOST || '',
      news_provider: 'sandbox',
      calendar_provider: 'sandbox'
    }
  };
  res.json(row);
});

admin.put('/platform-settings', (req, res) => {
  const b = req.body || {};
  let row = db.data.platform_settings[0];
  if (!row) {
    row = db.insert('platform_settings', { branding: {}, features: {}, providers: {}, updated_at: new Date().toISOString() });
  }
  if (b.branding) row.branding = Object.assign({}, row.branding, b.branding);
  if (b.features) row.features = Object.assign({}, row.features, b.features);
  if (b.providers) row.providers = Object.assign({}, row.providers, b.providers);
  row.updated_at = new Date().toISOString();
  db.insert('audit_logs', { adminId: req.user.id, action: 'UPDATE_PLATFORM_SETTINGS', target: 'Platform Settings', timestamp: row.updated_at });
  db.save();
  res.json(row);
});

admin.post('/backup', (req, res) => {
  db.saveNow();
  const backupDir = path.join(db.DATA_DIR, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const fileName = 'db-backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
  const dest = path.join(backupDir, fileName);
  fs.copyFileSync(db.FILE, dest);
  db.insert('audit_logs', { adminId: req.user.id, action: 'DATABASE_BACKUP', target: fileName, timestamp: new Date().toISOString() });
  res.json({ ok: true, file: fileName, timestamp: new Date().toISOString() });
});

/* ------------------------------------------------------------- MT5 admin */
admin.get('/mt5/status', ah(async (req, res) => {
  res.json(accountService.getIntegrationStats());
}));

admin.get('/mt5/overview', ah(async (req, res) => {
  res.json(accountService.getIntegrationStats());
}));

admin.get('/mt5/configuration', ah(async (req, res) => {
  res.json(accountService.getPublicConfig());
}));

admin.post('/mt5/configuration', ah(async (req, res) => {
  const updated = accountService.saveConfig(req.body, req.user.id);
  res.json({ ok: true, config: updated });
}));

admin.put('/mt5/configuration', ah(async (req, res) => {
  const updated = accountService.saveConfig(req.body, req.user.id);
  res.json({ ok: true, config: updated });
}));

admin.post('/mt5/test-connection', ah(async (req, res) => {
  const result = await accountService.testConnection(req.body, req.user.id);
  res.json(result);
}));

admin.post('/mt5/activate', ah(async (req, res) => {
  const updated = accountService.activateIntegration(req.body || {}, req.user.id);
  res.json({ ok: true, config: updated });
}));

admin.post('/mt5/deactivate', ah(async (req, res) => {
  const updated = accountService.deactivateIntegration(req.user.id);
  res.json({ ok: true, config: updated });
}));

admin.post('/mt5/disconnect', ah(async (req, res) => {
  const updated = accountService.disconnectIntegration(req.user.id);
  res.json({ ok: true, config: updated });
}));

admin.get('/mt5/logs', ah(async (req, res) => {
  const mt5Logs = (db.data.mt5_logs || []).slice(-50).reverse();
  const syncLogs = (db.data.synchronization_logs || []).slice(-50).reverse();
  res.json({ mt5Logs, syncLogs });
}));

admin.get('/mt5/sync-logs', ah(async (req, res) => {
  const logs = (db.data.mt5_logs || []).slice(-50).reverse();
  res.json(logs);
}));

admin.get('/mt5/accounts', ah(async (req, res) => {
  const list = (db.data.trading_accounts || []).map((a) => {
    const u = db.byId('users', a.user_id);
    return Object.assign({}, engine.accountView(a), {
      user_email: u ? u.email : '',
      health: dataSyncService.checkConnectionHealth(a)
    });
  });
  res.json(list);
}));

admin.post('/mt5/accounts/provision', ah(async (req, res) => {
  const { userId, challengeId } = req.body || {};
  const user = db.byId('users', userId);
  const challenge = db.byId('challenges', challengeId);
  if (!user || !challenge) throw httpError(404, 'User or challenge not found');
  const account = await accountService.provisionAccountForChallenge(user, challenge, null);
  res.status(201).json({ ok: true, account: engine.accountView(account) });
}));

admin.post('/mt5/sync/:id', ah(async (req, res) => {
  const a = db.byId('trading_accounts', req.params.id);
  if (!a) throw httpError(404, 'Trading account not found');
  const result = await dataSyncService.syncAccount(a, {});
  res.json(result);
}));

admin.get('/mt5/provisioning-jobs', ah(async (req, res) => {
  res.json((db.data.account_provisioning_jobs || []).slice(-50).reverse());
}));

/* ------------------------------------------------------------- KYC admin */
admin.get('/kyc/verifications', ah(async (req, res) => {
  const list = (db.data.kyc_verifications || []).map((k) => {
    const u = db.byId('users', k.userId);
    return Object.assign({}, k, { traderName: u ? u.name : '', country: k.documentCountry || (u ? u.country : '') });
  });
  res.json(list);
}));

admin.post('/kyc/verifications/:id/action', ah(async (req, res) => {
  const { action, reason } = req.body || {};
  const updated = kycService.adminAction(req.params.id, action, reason, req.user.id);
  res.json({ ok: true, verification: updated });
}));

admin.get('/kyc/settings', ah(async (req, res) => {
  res.json(kycService.getPublicSettings());
}));

admin.post('/kyc/settings', ah(async (req, res) => {
  res.json({ ok: true, settings: kycService.saveSettings(req.body || {}, req.user.id) });
}));

admin.put('/kyc/settings', ah(async (req, res) => {
  res.json({ ok: true, settings: kycService.saveSettings(req.body || {}, req.user.id) });
}));

admin.post('/kyc/test-connection', ah(async (req, res) => {
  const result = await kycService.testProviderConnection(req.body || {}, req.user.id);
  res.json(result);
}));

admin.get('/kyc/fraud-alerts', ah(async (req, res) => {
  res.json((db.data.fraud_alerts || []).slice().reverse());
}));

admin.post('/kyc/fraud-alerts/:id/resolve', ah(async (req, res) => {
  const { status, note } = req.body || {};
  const alert = fraudEngine.resolveAlert(req.params.id, status, note, req.user.id);
  res.json({ ok: true, alert });
}));

admin.get('/kyc/audit-logs', ah(async (req, res) => {
  res.json((db.data.kyc_audit_logs || []).slice(-100).reverse());
}));

admin.post('/kyc/purge-expired', ah(async (req, res) => {
  res.json(kycService.purgeExpiredKycData(req.user.id));
}));

admin.get('/audit-logs', ah(async (req, res) => {
  const logs = (db.data.audit_logs || []).slice(-50).reverse();
  res.json(logs);
}));

admin.post('/trading-accounts/:id/assign-demo', ah(async (req, res) => {
  const { login, server, password } = req.body || {};
  if (!login || !server) throw httpError(400, 'MT5 Login ID and Server are required');
  const account = accountService.assignDemoAccount(req.params.id, login, server, password, req.user.id);
  res.json({ ok: true, account: engine.accountView(account) });
}));

admin.post('/trading-accounts/:id/suspend', ah(async (req, res) => {
  const a = db.byId('trading_accounts', req.params.id);
  if (!a) throw httpError(404, 'Trading account not found');
  a.status = 'suspended';
  db.insert('audit_logs', {
    adminId: req.user.id,
    action: 'SUSPEND_ACCOUNT',
    target: `Account #${a.id} (${a.login})`,
    timestamp: new Date().toISOString()
  });
  db.save();
  res.json({ ok: true, account: engine.accountView(a) });
}));

admin.post('/trading-accounts/:id/resume', ah(async (req, res) => {
  const a = db.byId('trading_accounts', req.params.id);
  if (!a) throw httpError(404, 'Trading account not found');
  a.status = 'active';
  db.insert('audit_logs', {
    adminId: req.user.id,
    action: 'RESUME_ACCOUNT',
    target: `Account #${a.id} (${a.login})`,
    timestamp: new Date().toISOString()
  });
  db.save();
  res.json({ ok: true, account: engine.accountView(a) });
}));

app.use('/api/admin', admin);

/* -------------------------------------------------------- static + errors */
app.use('/uploads', express.static(db.UPLOAD_DIR, { index: false, dotfiles: 'deny' }));
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {  // eslint-disable-line no-unused-vars
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large' });
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Something went wrong on the server' : err.message });
});

/* ------------------------------------------------------------- start up */
prices.start();
const GRACE_UNTIL = Date.now() + 6000;        // let the live feed settle before judging any rule
setInterval(() => { if (Date.now() > GRACE_UNTIL) { try { engine.tick(); } catch (e) { console.error('tick error', e); } } }, 2000).unref();

if (require.main === module) {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const urlObj = new URL(req.url, 'http://localhost');
    const token = urlObj.searchParams.get('token');
    let user = null;
    if (token) {
      try {
        const payload = jwt.verify(token, JWT_SECRET);
        user = db.byId('users', payload.id);
      } catch (e) {
        ws.close(4001, 'Invalid or expired token');
        return;
      }
    }
    ws.userId = user ? user.id : null;
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.send(JSON.stringify({ type: 'welcome', authenticated: !!user, ts: Date.now(), prices: prices.all() }));
  });

  const wsBroadcastTimer = setInterval(() => {
    if (!wss.clients.size) return;
    const payload = JSON.stringify({ type: 'prices', ts: Date.now(), prices: prices.all(), health: prices.health() });
    wss.clients.forEach((client) => {
      if (!client.isAlive) return client.terminate();
      client.isAlive = false;
      client.ping();
      if (client.readyState === 1) client.send(payload);
    });
  }, 1500);
  wsBroadcastTimer.unref();

  server.listen(PORT, () => {
    console.log('==============================================');
    console.log('  PropEdge is running  ->  http://localhost:' + PORT);
    console.log('  Demo trader : demo@propfirm.local  / Demo@123');
    console.log('  Admin       : admin@propfirm.local / Admin@123');
    console.log('==============================================');
  });
  const bye = () => { clearInterval(wsBroadcastTimer); db.saveNow(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 500).unref(); };
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
}
module.exports = app;
