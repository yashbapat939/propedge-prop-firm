/**
 * seed.js - first-run demo data (only runs when db.json does not exist yet).
 *
 *   admin@propfirm.local / Admin@123     -> admin panel
 *   demo@propfirm.local  / Demo@123      -> trader with a live challenge account
 *
 * NOTE: every fee / target / limit below is MOCK data for the assignment.
 */
const bcrypt = require('bcryptjs');
const db = require('./db');
const engine = require('./engine');

// name, type, size, price, target, target2, daily, dd, leverage, split, min days
const PLANS = [
  ['Starter 5K',   '2-step',    5000,   39,  8, 5, 5, 10, 100, 80, 4],
  ['Standard 10K', '2-step',   10000,   79,  8, 5, 5, 10, 100, 80, 4],
  ['Advanced 25K', '2-step',   25000,  169,  8, 5, 5, 10, 100, 80, 4],
  ['Pro 50K',      '2-step',   50000,  299,  8, 5, 5, 10, 100, 85, 4],
  ['Pro 100K',     '2-step',  100000,  499,  8, 5, 5, 10, 100, 85, 5],
  ['Elite 200K',   '2-step',  200000,  899,  8, 5, 5, 10, 100, 90, 5],
  ['Rapid 10K',    '1-step',   10000,   99, 10, 0, 4,  8,  50, 80, 3],
  ['Rapid 25K',    '1-step',   25000,  219, 10, 0, 4,  8,  50, 80, 3],
  ['Rapid 50K',    '1-step',   50000,  379, 10, 0, 4,  8,  50, 85, 3],
  ['Rapid 100K',   '1-step',  100000,  599, 10, 0, 4,  8,  50, 85, 5],
  ['Instant 5K',   'instant',   5000,   89,  0, 0, 3,  6,  30, 70, 0],
  ['Instant 10K',  'instant',  10000,  149,  0, 0, 3,  6,  30, 70, 0]
];

// daysAgo, symbol, dir, lots, entry, exit, note
const DEMO_TRADES = [
  [13, 'EURUSD', 'BUY',  0.50, 1.15200, 1.15550, 'London breakout, clean retest'],
  [12, 'XAUUSD', 'SELL', 0.10, 4010.0,  4004.5,  ''],
  [11, 'BTCUSD', 'BUY',  0.05, 96000,   97500,   ''],
  [10, 'GBPUSD', 'SELL', 0.40, 1.34000, 1.34380, 'Moved my stop - do not repeat'],
  [9,  'ETHUSD', 'BUY',  0.50, 3300,    3380,    ''],
  [7,  'XAGUSD', 'BUY',  0.05, 48.20,   48.55,   ''],
  [6,  'EURUSD', 'SELL', 0.60, 1.15900, 1.15620, 'Waited for the sweep'],
  [5,  'XAUUSD', 'BUY',  0.10, 4020.0,  4012.0,  'Entered too early'],
  [4,  'BTCUSD', 'SELL', 0.05, 97800,   98600,   ''],
  [3,  'GBPUSD', 'BUY',  0.40, 1.33200, 1.33620, ''],
  [2,  'EURUSD', 'BUY',  0.50, 1.15500, 1.15310, 'Revenge trade after the win'],
  [1,  'XAUUSD', 'SELL', 0.10, 4030.0,  4021.0,  'Followed the plan']
];

function run() {
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();

  // ---- challenges
  PLANS.forEach((p) => db.insert('challenges', {
    name: p[0], type: p[1], account_size: p[2], price: p[3],
    profit_target: p[4], profit_target_2: p[5], daily_loss: p[6], max_drawdown: p[7],
    leverage: p[8], profit_split: p[9], min_days: p[10], active: true
  }));

  // ---- users
  const admin = db.insert('users', {
    name: 'Admin', email: 'admin@propfirm.local', phone: '', country: 'India', role: 'admin',
    password_hash: bcrypt.hashSync('Admin@123', 10), status: 'active', created_at: iso(now - 30 * 86400000)
  });
  const demo = db.insert('users', {
    name: 'Demo Trader', email: 'demo@propfirm.local', phone: '+91 90000 00000', country: 'India', role: 'user',
    password_hash: bcrypt.hashSync('Demo@123', 10), status: 'active', created_at: iso(now - 14 * 86400000)
  });

  // ---- coupons
  db.insert('coupons', { code: 'WELCOME10', type: 'percent', value: 10, active: true, expires_at: null, max_uses: 1000, used: 0, challenge_id: null });
  db.insert('coupons', { code: 'LAUNCH20',  type: 'percent', value: 20, active: true, expires_at: null, max_uses: 100,  used: 0, challenge_id: null });
  db.insert('coupons', { code: 'FLAT25',    type: 'fixed',   value: 25, active: true, expires_at: null, max_uses: 50,   used: 0, challenge_id: null });

  // ---- demo trader: a Standard 10K account with 12 closed trades
  const plan = db.data.challenges.find((c) => c.name === 'Standard 10K');
  const acct = engine.createAccount(demo, plan, { label: 'My first challenge' });
  acct.created_at = iso(now - 14 * 86400000);
  DEMO_TRADES.forEach((t) => {
    const opened = new Date(now - t[0] * 86400000);
    opened.setUTCHours(9, 30, 0, 0);
    const closed = new Date(opened.getTime() + 2 * 3600000);
    const profit = engine.pnl(t[1], t[2], t[3], t[4], t[5]);
    db.insert('trades', {
      account_id: acct.id, user_id: demo.id, symbol: t[1], direction: t[2], volume: t[3],
      entry: t[4], exit: t[5], profit, sl: null, tp: null, margin: 0, status: 'closed', phase: 1,
      note: t[6], timestamp: opened.toISOString(), opened_at: opened.toISOString(),
      closed_at: closed.toISOString(), close_reason: 'MANUAL'
    });
    acct.balance = engine.r2(acct.balance + profit);
  });
  acct.equity = acct.balance;

  db.insert('payments', {
    user_id: demo.id, challenge_id: plan.id, account_id: acct.id, amount: plan.price, discount: 0,
    currency: 'USD', gateway: 'card', status: 'paid', coupon: null, last4: '4242',
    reference: 'PE-DEMO0001', created_at: iso(now - 14 * 86400000)
  });

  db.insert('journal', {
    user_id: demo.id, account_id: acct.id, trade_id: null, title: 'Stuck to the plan on gold',
    tag: 'Disciplined', screenshot: null, created_at: iso(now - 1 * 86400000), updated_at: iso(now - 1 * 86400000),
    notes: 'Waited for the London sweep before selling. Respected my stop and took profit at 1:2. This is the model trade I want to repeat.'
  });
  db.insert('journal', {
    user_id: demo.id, account_id: acct.id, trade_id: null, title: 'Revenge trade on EURUSD',
    tag: 'Mistake', screenshot: null, created_at: iso(now - 2 * 86400000), updated_at: iso(now - 2 * 86400000),
    notes: 'Took a second entry straight after a win without a setup. Rule for tomorrow: after two trades in a row, walk away for 30 minutes.'
  });

  engine.notify(demo.id, 'info', 'Welcome to PropEdge', 'Your Standard 10K challenge account is ready. Good luck!');
  db.saveNow();
  return { admin, demo };
}

module.exports = { run };
