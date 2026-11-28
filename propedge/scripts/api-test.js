/**
 * npm test  -> end-to-end API test. Uses a throw-away data folder, never touches your real data.
 */
const os = require('os');
const fs = require('fs');
const path = require('path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'propedge-test-'));

const app = require('../server');
const db = require('../lib/db');
const prices = require('../lib/prices');
const engine = require('../lib/engine');

let base, passed = 0, failed = 0;
function ok(cond, msg) { if (cond) { passed++; } else { failed++; console.log('  FAIL: ' + msg); } }
async function call(method, url, body, token) {
  const res = await fetch(base + url, {
    method, headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null;
  try { json = await res.json(); } catch (e) { /* no body */ }
  return { status: res.status, json };
}
const setPrice = (sym, p) => { prices.state[sym].price = p; prices.state[sym].source = 'live'; prices.state[sym].ts = Date.now() + 3600000; };
function section(t) { console.log('\n# ' + t); }

(async () => {
  const server = app.listen(0);
  base = 'http://127.0.0.1:' + server.address().port;
  // freeze the feed so the simulator cannot move prices during the test
  prices.stop();
  Object.keys(prices.state).forEach((s) => setPrice(s, prices.state[s].price));

  section('public');
  let r = await call('GET', '/api/health'); ok(r.status === 200, 'health');
  r = await call('GET', '/api/challenges'); ok(r.status === 200 && r.json.length === 12, '12 seeded challenges');
  r = await call('GET', '/api/prices'); ok(r.json.prices.BTCUSD && r.json.prices.EURUSD, 'prices present');
  r = await call('GET', '/api/accounts'); ok(r.status === 401, 'accounts need login');

  section('auth');
  r = await call('POST', '/api/auth/register', { name: 'A', email: 'bad', password: 'x' }); ok(r.status === 400, 'register validation');
  r = await call('POST', '/api/auth/register', { name: 'Test Trader', email: 'T@Example.com', phone: '+91 98765 43210', country: 'India', password: 'Passw0rd!', confirm: 'Passw0rd!', terms: true });
  ok(r.status === 201 && r.json.token, 'register ok'); const T = r.json.token; const uid = r.json.user.id;
  ok(r.json.user.password_hash === undefined, 'no hash leaked');
  r = await call('POST', '/api/auth/register', { name: 'Test Trader', email: 't@example.com', country: 'India', password: 'Passw0rd!', terms: true }); ok(r.status === 409, 'duplicate email');
  r = await call('POST', '/api/auth/login', { email: 't@example.com', password: 'nope' }); ok(r.status === 401, 'wrong password');
  r = await call('POST', '/api/auth/login', { email: 't@example.com', password: 'Passw0rd!' }); ok(r.status === 200, 'login ok');
  r = await call('GET', '/api/auth/me', null, T); ok(r.json.email === 't@example.com', 'me');
  r = await call('PUT', '/api/auth/me', { name: 'Test Trader 2', phone: '', country: 'India' }, T); ok(r.json.name === 'Test Trader 2', 'profile update');

  section('checkout');
  const plans = (await call('GET', '/api/challenges')).json;
  const std = plans.find((p) => p.name === 'Standard 10K');
  r = await call('POST', '/api/coupons/validate', { challenge_id: std.id, coupon: 'NOPE' }, T); ok(r.status === 400, 'bad coupon');
  r = await call('POST', '/api/coupons/validate', { challenge_id: std.id, coupon: 'welcome10' }, T); ok(r.json.total === 71.1, 'coupon 10% -> 71.10 (got ' + (r.json && r.json.total) + ')');
  r = await call('POST', '/api/checkout', { challenge_id: std.id, gateway: 'card', last4: '0002', terms: true }, T); ok(r.status === 402, 'declined test card');
  r = await call('POST', '/api/checkout', { challenge_id: std.id, gateway: 'card', last4: '4242', terms: false }, T); ok(r.status === 400, 'terms required');
  r = await call('POST', '/api/checkout', { challenge_id: std.id, gateway: 'upi', reference: 'bad', terms: true }, T); ok(r.status === 400, 'upi validation');
  r = await call('POST', '/api/checkout', { challenge_id: std.id, gateway: 'card', last4: '4242', coupon: 'WELCOME10', terms: true }, T);
  ok(r.status === 201 && r.json.account.status === 'active' && r.json.payment.amount === 71.1, 'checkout ok'); const A = r.json.account.id;
  r = await call('GET', '/api/payments', null, T); ok(r.json.length === 2 && r.json.some((p) => p.status === 'failed'), 'payments list has failed+paid');
  r = await call('GET', '/api/accounts', null, T); ok(r.json.length === 1 && r.json[0].balance === 10000, 'account created with 10k');

  section('trading');
  setPrice('EURUSD', 1.1600);
  r = await call('POST', '/api/accounts/' + A + '/trades', { symbol: 'EURUSD', direction: 'BUY', volume: 0.1, sl: 1.17 }, T); ok(r.status === 400, 'BUY stop above price rejected');
  r = await call('POST', '/api/accounts/' + A + '/trades', { symbol: 'XAUUSD', direction: 'BUY', volume: 20 }, T); ok(r.status === 400 && /margin/i.test(r.json.error), 'margin check');
  r = await call('POST', '/api/accounts/' + A + '/trades', { symbol: 'EURUSD', direction: 'BUY', volume: 0.123 }, T); ok(r.status === 400, 'volume step');
  r = await call('POST', '/api/accounts/' + A + '/trades', { symbol: 'EURUSD', direction: 'BUY', volume: 0.5, sl: 1.155, tp: 1.17, note: 'test' }, T);
  ok(r.status === 201 && r.json.trade.entry === 1.16, 'open trade'); const T1 = r.json.trade.id;
  setPrice('EURUSD', 1.1620);
  r = await call('GET', '/api/accounts/' + A + '/trades?status=open', null, T); ok(r.json.length === 1 && r.json[0].floating === 100, 'floating P/L = $100 (got ' + (r.json[0] && r.json[0].floating) + ')');
  r = await call('PUT', '/api/trades/' + T1, { sl: 1.158, tp: 1.17, note: 'moved stop to break-even+' }, T); ok(r.status === 200 && r.json.sl === 1.158, 'update SL/TP');
  r = await call('PUT', '/api/trades/' + T1, { sl: 1.163, tp: 1.17 }, T); ok(r.status === 400, 'cannot put stop above price');
  r = await call('POST', '/api/trades/' + T1 + '/close', null, T); ok(r.status === 200 && r.json.trade.profit === 100 && r.json.account.balance === 10100, 'manual close -> balance 10100');
  // take profit via engine tick
  r = await call('POST', '/api/accounts/' + A + '/trades', { symbol: 'EURUSD', direction: 'BUY', volume: 0.2, tp: 1.1650, sl: 1.1600 }, T); const T2 = r.json.trade.id;
  setPrice('EURUSD', 1.1655); engine.tick();
  r = await call('GET', '/api/accounts/' + A + '/trades?status=closed', null, T);
  const tp = r.json.find((t) => t.id === T2); ok(tp && tp.close_reason === 'TP' && tp.exit === 1.165 && tp.profit === 60, 'take profit fired at 1.1650 (+$60)');
  // stop loss on a sell
  setPrice('XAUUSD', 4000);
  r = await call('POST', '/api/accounts/' + A + '/trades', { symbol: 'XAUUSD', direction: 'SELL', volume: 0.1, sl: 4004 }, T); const T3 = r.json.trade.id;
  setPrice('XAUUSD', 4005); engine.tick();
  r = await call('GET', '/api/accounts/' + A + '/trades?status=closed', null, T);
  const sl = r.json.find((t) => t.id === T3); ok(sl && sl.close_reason === 'SL' && sl.profit === -40, 'sell stop loss fired (-$40)');
  r = await call('GET', '/api/accounts/' + A + '/analytics', null, T); ok(r.json.total_trades === 3 && r.json.wins === 2 && r.json.win_rate > 66, 'analytics');

  section('rule engine');
  r = await call('GET', '/api/accounts/' + A, null, T);
  ok(r.json.daily_loss_limit === 500 && r.json.drawdown_limit === 1000, 'limits: 5% daily / 10% dd of 10k');
  setPrice('EURUSD', 1.1600);
  r = await call('POST', '/api/accounts/' + A + '/trades', { symbol: 'EURUSD', direction: 'BUY', volume: 2 }, T); const T4 = r.json.trade.id;
  setPrice('EURUSD', 1.1573); engine.tick();      // -$540 floating -> equity 9580, $420 of the $500 daily limit used (84%)
  r = await call('GET', '/api/accounts/' + A, null, T); ok(r.json.risk_status === 'warning' && r.json.status === 'active', 'warning at 80% of daily loss');
  r = await call('GET', '/api/notifications', null, T); ok(r.json.items.some((n) => n.type === 'warning'), 'warning notification');
  setPrice('EURUSD', 1.1568); engine.tick();      // -$640 -> equity 9480, beyond the daily limit
  r = await call('GET', '/api/accounts/' + A, null, T);
  ok(r.json.status === 'failed' && /daily loss/i.test(r.json.fail_reason), 'account failed on daily loss');
  r = await call('GET', '/api/accounts/' + A + '/trades?status=open', null, T); ok(r.json.length === 0, 'open trades force-closed');
  r = await call('POST', '/api/accounts/' + A + '/trades', { symbol: 'EURUSD', direction: 'BUY', volume: 0.1 }, T); ok(r.status === 400, 'failed account cannot trade');
  r = await call('GET', '/api/notifications', null, T); ok(r.json.items.some((n) => n.type === 'violation'), 'violation notification');

  section('pass -> funded -> payout');
  r = await call('POST', '/api/checkout', { challenge_id: std.id, gateway: 'paypal', reference: 'me@example.com', terms: true }, T); const B = r.json.account.id;
  const acct = db.byId('trading_accounts', B);
  for (let i = 0; i < 4; i++) {          // 4 trading days worth of closed trades in phase 1: +$820
    db.insert('trades', { account_id: B, user_id: uid, symbol: 'EURUSD', direction: 'BUY', volume: 1, entry: 1, exit: 1, profit: 205, sl: null, tp: null, margin: 0, status: 'closed', phase: 1, note: '', timestamp: new Date(Date.now() - i * 86400000).toISOString(), opened_at: new Date(Date.now() - i * 86400000).toISOString(), closed_at: new Date(Date.now() - i * 86400000).toISOString() });
    acct.balance += 205;
  }
  engine.tick();
  r = await call('GET', '/api/accounts/' + B, null, T); ok(r.json.phase === 2 && r.json.balance === 10000 && r.json.status === 'active', 'phase 1 passed -> phase 2 on fresh balance');
  for (let i = 0; i < 4; i++) {
    db.insert('trades', { account_id: B, user_id: uid, symbol: 'EURUSD', direction: 'BUY', volume: 1, entry: 1, exit: 1, profit: 130, sl: null, tp: null, margin: 0, status: 'closed', phase: 2, note: '', timestamp: new Date(Date.now() - i * 86400000).toISOString(), opened_at: new Date(Date.now() - i * 86400000).toISOString(), closed_at: new Date(Date.now() - i * 86400000).toISOString() });
    acct.balance += 130;
  }
  engine.tick();
  r = await call('GET', '/api/accounts/' + B, null, T); ok(r.json.status === 'funded', 'phase 2 passed -> funded');
  r = await call('GET', '/api/accounts/' + A + '/payout-info', null, T); ok(r.json.eligible_amount === 0, 'failed account has nothing to withdraw');
  acct.balance = 10500; db.save();                                   // $500 profit on funded account
  r = await call('GET', '/api/accounts/' + B + '/payout-info', null, T); ok(r.json.available_profit === 500 && r.json.eligible_amount === 400, '80% split of $500 = $400');
  r = await call('POST', '/api/payouts', { account_id: B, amount: 450, method: 'upi', details: 'me@upi' }, T); ok(r.status === 400, 'cannot exceed eligible amount');
  r = await call('POST', '/api/payouts', { account_id: B, amount: 200, method: 'upi', details: 'me@upi' }, T); ok(r.status === 201 && r.json.gross === 250, 'payout request (gross 250)'); const P1 = r.json.id;
  ok(db.byId('trading_accounts', B).balance === 10250, 'profit reserved while payout is open');
  r = await call('PUT', '/api/payouts/' + P1, { amount: 100, method: 'paypal', details: 'me@example.com' }, T); ok(r.status === 200 && r.json.gross === 125, 'edit pending payout');
  ok(db.byId('trading_accounts', B).balance === 10375, 'reservation adjusted');
  r = await call('DELETE', '/api/payouts/' + P1, null, T); ok(r.status === 200 && db.byId('trading_accounts', B).balance === 10500, 'cancel refunds the reservation');
  r = await call('POST', '/api/payouts', { account_id: B, amount: 100, method: 'bank', details: 'HDFC 1234' }, T); const P2 = r.json.id;

  section('journal');
  r = await call('POST', '/api/journal', { title: 'x', notes: '' }, T); ok(r.status === 400, 'journal validation');
  r = await call('POST', '/api/journal', { title: 'London session', tag: 'Disciplined', notes: 'Waited for the sweep.', account_id: A, trade_id: T1 }, T); ok(r.status === 201, 'journal create'); const J = r.json.id;
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  r = await call('POST', '/api/uploads', { data_url: png }, T); ok(r.status === 201 && /^\/uploads\//.test(r.json.url), 'upload'); const img = r.json.url;
  r = await fetch(base + img); ok(r.status === 200, 'uploaded image served');
  r = await call('PUT', '/api/journal/' + J, { title: 'London session (edited)', tag: 'Lesson', notes: 'Updated.', screenshot: img }, T); ok(r.json.tag === 'Lesson' && r.json.screenshot === img, 'journal update + screenshot');
  r = await call('GET', '/api/journal?q=edited', null, T); ok(r.json.length === 1 && r.json[0].trade.symbol === 'EURUSD', 'journal search + trade link');
  r = await call('DELETE', '/api/journal/' + J, null, T); ok(r.status === 200, 'journal delete');
  r = await call('GET', '/api/journal', null, T); ok(r.json.length === 0, 'journal empty');

  section('notifications');
  r = await call('GET', '/api/notifications/count', null, T); ok(r.json.unread > 0, 'unread count');
  r = await call('POST', '/api/notifications/read-all', null, T); r = await call('GET', '/api/notifications/count', null, T); ok(r.json.unread === 0, 'mark all read');

  section('admin');
  r = await call('GET', '/api/admin/stats', null, T); ok(r.status === 403, 'user blocked from admin');
  r = await call('POST', '/api/auth/login', { email: 'admin@propfirm.local', password: 'Admin@123' }); const AD = r.json.token; ok(!!AD, 'admin login');
  r = await call('GET', '/api/admin/stats', null, AD); ok(r.status === 200 && r.json.funded_accounts >= 1 && r.json.failed_accounts >= 1, 'admin stats');
  r = await call('PUT', '/api/admin/payouts/' + P2, { status: 'paid' }, AD); ok(r.status === 200 && r.json.status === 'paid', 'admin marks payout paid');
  r = await call('PUT', '/api/admin/payouts/' + P2, { status: 'rejected' }, AD); ok(r.status === 400, 'paid payout is final');
  r = await call('POST', '/api/admin/challenges', { name: 'Test 15K', type: '2-step', account_size: 15000, price: 120, profit_target: 8, profit_target_2: 5, daily_loss: 5, max_drawdown: 10, leverage: 100, profit_split: 80, min_days: 4 }, AD); ok(r.status === 201, 'challenge create'); const C = r.json.id;
  r = await call('POST', '/api/admin/challenges', { name: 'Bad', type: '2-step', account_size: 15000, price: 120, profit_target: 8, daily_loss: 12, max_drawdown: 10, leverage: 100, profit_split: 80 }, AD); ok(r.status === 400, 'challenge validation');
  r = await call('PUT', '/api/admin/challenges/' + C, { name: 'Test 15K v2', type: '2-step', account_size: 15000, price: 130, profit_target: 8, profit_target_2: 5, daily_loss: 5, max_drawdown: 10, leverage: 100, profit_split: 80, min_days: 4, active: false }, AD); ok(r.json.price === 130 && r.json.active === false, 'challenge update');
  r = await call('GET', '/api/challenges'); ok(!r.json.some((c) => c.id === C), 'inactive challenge hidden from shop');
  r = await call('DELETE', '/api/admin/challenges/' + C, null, AD); ok(r.status === 200, 'challenge delete');
  r = await call('POST', '/api/admin/coupons', { code: 'test50', type: 'percent', value: 50, max_uses: 5 }, AD); ok(r.status === 201 && r.json.code === 'TEST50', 'coupon create'); const CP = r.json.id;
  r = await call('PUT', '/api/admin/coupons/' + CP, { code: 'TEST50', type: 'fixed', value: 10, max_uses: 5 }, AD); ok(r.json.type === 'fixed', 'coupon update');
  r = await call('DELETE', '/api/admin/coupons/' + CP, null, AD); ok(r.status === 200, 'coupon delete');
  r = await call('PUT', '/api/admin/users/' + uid, { status: 'suspended' }, AD); ok(r.json.status === 'suspended', 'suspend user');
  r = await call('GET', '/api/accounts', null, T); ok(r.status === 403, 'suspended user is locked out');
  r = await call('PUT', '/api/admin/users/' + uid, { status: 'active' }, AD); ok(r.json.status === 'active', 'reactivate user');
  r = await call('GET', '/api/admin/accounts', null, AD); ok(r.json.length >= 3, 'admin accounts list');

  section('account CRUD + cleanup');
  r = await call('PUT', '/api/accounts/' + B, { label: 'Funded one' }, T); ok(r.json.label === 'Funded one', 'rename account');
  r = await call('DELETE', '/api/accounts/' + A, null, T); ok(r.status === 200, 'delete failed account');
  r = await call('GET', '/api/accounts/' + A, null, T); ok(r.status === 404, 'deleted account is gone');
  r = await call('PUT', '/api/auth/password', { current: 'Passw0rd!', password: 'NewPassw0rd1' }, T); ok(r.status === 200, 'change password');
  r = await call('POST', '/api/auth/login', { email: 't@example.com', password: 'NewPassw0rd1' }); ok(r.status === 200, 'login with new password');
  r = await call('DELETE', '/api/auth/me', { password: 'wrong' }, T); ok(r.status === 400, 'delete profile needs password');
  r = await call('DELETE', '/api/auth/me', { password: 'NewPassw0rd1' }, T); ok(r.status === 200, 'delete profile');
  ok(db.data.trading_accounts.every((a) => a.user_id !== uid) && db.data.trades.every((t) => t.user_id !== uid), 'cascade delete removed accounts + trades');

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  server.close();
  db.saveNow();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
