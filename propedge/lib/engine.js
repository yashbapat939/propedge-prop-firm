/**
 * engine.js - trading + rule engine.
 *
 *   Trade opened -> calculate equity -> daily loss -> max drawdown
 *   -> check rules -> Safe / Warning / Violation
 *
 * Runs every 2 seconds (see server.js) and also right after a trader opens or
 * closes a trade. Rules (all measured on the ACCOUNT SIZE, like most prop firms):
 *   - Max daily loss : start-of-day equity - current equity  >= daily_loss % of size
 *   - Max drawdown   : size - current equity                 >= max_drawdown % of size  (static)
 *   - Profit target  : closed balance - size                 >= profit_target % of size
 *   - Min days       : trading days (days with a closed trade) >= min_days
 * Day boundary = 00:00 UTC.
 */
const db = require('./db');
const prices = require('./prices');

const SYMBOLS = prices.SYMBOLS;
const WARN_AT = 80;          // % of a limit used before a warning is raised
const MAX_OPEN_TRADES = 20;

const r2 = (n) => Math.round(n * 100) / 100;
const utcDay = (ts) => new Date(ts).toISOString().slice(0, 10);

class RuleError extends Error {
  constructor(message, status) { super(message); this.status = status || 400; }
}

function notify(userId, type, title, message) {
  db.insert('notifications', {
    user_id: userId, type, title, message, read: false, created_at: new Date().toISOString()
  });
}

/* ---------------------------------------------------------------- trades */

function pnl(sym, dir, vol, entry, price) {
  const d = dir === 'BUY' ? 1 : -1;
  return r2((price - entry) * d * vol * SYMBOLS[sym].contract);
}

function openTradesOf(accountId) {
  return db.data.trades.filter((t) => t.account_id === accountId && t.status === 'open');
}

function tradeView(t) {
  const v = Object.assign({}, t);
  if (t.status === 'open') {
    const p = prices.get(t.symbol);
    v.current_price = p;
    v.floating = pnl(t.symbol, t.direction, t.volume, t.entry, p);
  }
  return v;
}

function closeTrade(t, price, reason) {
  if (t.status !== 'open') return t;
  const a = db.byId('trading_accounts', t.account_id);
  t.exit = Number(price.toFixed(SYMBOLS[t.symbol].digits));
  t.profit = pnl(t.symbol, t.direction, t.volume, t.entry, t.exit);
  t.status = 'closed';
  t.closed_at = new Date().toISOString();
  t.close_reason = reason || 'MANUAL';
  if (a) a.balance = r2(a.balance + t.profit);
  db.save();
  return t;
}

function checkLevels(dir, price, sl, tp) {
  if (dir === 'BUY') {
    if (sl != null && sl >= price) throw new RuleError('Stop loss must be BELOW the current price for a BUY');
    if (tp != null && tp <= price) throw new RuleError('Take profit must be ABOVE the current price for a BUY');
  } else {
    if (sl != null && sl <= price) throw new RuleError('Stop loss must be ABOVE the current price for a SELL');
    if (tp != null && tp >= price) throw new RuleError('Take profit must be BELOW the current price for a SELL');
  }
}

function openTrade(a, input) {
  if (a.status === 'failed') throw new RuleError('This account has failed and can no longer trade');
  const sym = String(input.symbol || '').toUpperCase();
  const cfg = SYMBOLS[sym];
  if (!cfg) throw new RuleError('Unknown symbol');
  if (Array.isArray(a.rules && a.rules.allowed_instruments) && a.rules.allowed_instruments.length > 0) {
    if (!a.rules.allowed_instruments.includes(sym)) {
      throw new RuleError('Instrument ' + sym + ' is not allowed on this challenge plan');
    }
  }
  const dir = String(input.direction || '').toUpperCase();
  if (dir !== 'BUY' && dir !== 'SELL') throw new RuleError('Direction must be BUY or SELL');
  const vol = Number(input.volume);
  const maxLot = (a.rules && a.rules.max_lot > 0) ? Math.min(cfg.maxLot, Number(a.rules.max_lot)) : cfg.maxLot;
  if (!(vol >= 0.01) || vol > maxLot) throw new RuleError('Volume must be between 0.01 and ' + maxLot + ' lots');
  if (Math.abs(vol * 100 - Math.round(vol * 100)) > 1e-9) throw new RuleError('Volume step is 0.01 lot');
  if (openTradesOf(a.id).length >= MAX_OPEN_TRADES) throw new RuleError('Maximum ' + MAX_OPEN_TRADES + ' open trades per account');

  const price = prices.get(sym);
  const sl = input.sl === '' || input.sl == null ? null : Number(input.sl);
  const tp = input.tp === '' || input.tp == null ? null : Number(input.tp);
  if ((sl != null && !(sl > 0)) || (tp != null && !(tp > 0))) throw new RuleError('Stop loss / take profit must be positive numbers');
  checkLevels(dir, price, sl, tp);

  const m = metrics(a);
  const margin = r2(price * vol * cfg.contract / a.rules.leverage);
  if (margin > m.free_margin) throw new RuleError('Not enough free margin. Needed $' + margin.toFixed(2) + ', free $' + m.free_margin.toFixed(2));

  const now = new Date().toISOString();
  const t = db.insert('trades', {
    account_id: a.id, user_id: a.user_id, symbol: sym, direction: dir, volume: Number(vol.toFixed(2)),
    entry: price, exit: null, profit: 0, sl, tp, margin, status: 'open', phase: a.phase,
    note: String(input.note || '').slice(0, 300), timestamp: now, opened_at: now, closed_at: null, close_reason: null
  });
  evaluate(a);
  return t;
}

function updateTrade(t, input) {
  if (t.status === 'open') {
    const price = prices.get(t.symbol);
    const sl = input.sl === '' || input.sl == null ? null : Number(input.sl);
    const tp = input.tp === '' || input.tp == null ? null : Number(input.tp);
    if ((sl != null && !(sl > 0)) || (tp != null && !(tp > 0))) throw new RuleError('Stop loss / take profit must be positive numbers');
    checkLevels(t.direction, price, sl, tp);
    t.sl = sl;
    t.tp = tp;
  }
  if (input.note !== undefined) t.note = String(input.note).slice(0, 300);
  db.save();
  return t;
}

/* --------------------------------------------------------------- metrics */

function targetPctFor(a) {
  if (a.status === 'funded' || a.steps === 0) return 0;
  if (a.phase === 2) return a.rules.profit_target_2 || a.rules.profit_target;
  return a.rules.profit_target;
}

function phaseLabel(a) {
  if (a.status === 'failed') return 'Failed';
  if (a.status === 'funded') return a.steps === 0 ? 'Instant funded' : 'Funded';
  if (a.steps === 2) return 'Phase ' + a.phase + ' of 2';
  return 'Evaluation';
}

function metrics(a) {
  const size = a.account_size;
  const R = a.rules;
  const open = openTradesOf(a.id);
  let floating = 0, margin = 0, exposure = 0, openRisk = 0;
  open.forEach((t) => {
    const p = prices.get(t.symbol);
    const c = SYMBOLS[t.symbol].contract;
    floating += pnl(t.symbol, t.direction, t.volume, t.entry, p);
    margin += t.margin || 0;
    exposure += p * t.volume * c;
    if (t.sl != null) openRisk += Math.abs(t.entry - t.sl) * t.volume * c;
  });
  floating = r2(floating);
  const equity = r2(a.balance + floating);
  const dailyLimit = r2(size * R.daily_loss / 100);
  const ddLimit = r2(size * R.max_drawdown / 100);
  const dayStart = a.day_start_equity != null ? a.day_start_equity : size;
  const dailyUsed = Math.max(0, r2(dayStart - equity));
  const ddUsed = Math.max(0, r2(size - equity));
  const targetPct = targetPctFor(a);
  const targetAmt = r2(size * targetPct / 100);
  const profit = r2(a.balance - size);
  const days = new Set(
    db.data.trades.filter((t) => t.account_id === a.id && t.status === 'closed' && t.phase === a.phase)
      .map((t) => utcDay(t.closed_at))
  ).size;
  const dailyPct = dailyLimit ? Math.min(100, dailyUsed / dailyLimit * 100) : 0;
  const ddPct = ddLimit ? Math.min(100, ddUsed / ddLimit * 100) : 0;

  let risk = 'safe';
  if (a.status === 'failed') risk = 'violation';
  else if (dailyPct >= 100 || ddPct >= 100) risk = 'violation';
  else if (dailyPct >= WARN_AT || ddPct >= WARN_AT) risk = 'warning';

  return {
    equity, floating, profit,
    profit_pct: size ? r2(profit / size * 100) : 0,
    daily_loss_used: dailyUsed, daily_loss_limit: dailyLimit, daily_used_pct: r2(dailyPct),
    drawdown: ddUsed, drawdown_limit: ddLimit, drawdown_used_pct: r2(ddPct),
    target_pct: targetPct, target_amount: targetAmt,
    target_progress: targetAmt > 0 ? r2(Math.max(0, Math.min(100, profit / targetAmt * 100))) : 0,
    trading_days: days, min_days: R.min_days || 0,
    margin_used: r2(margin), free_margin: r2(equity - margin),
    exposure: r2(exposure), open_risk: r2(openRisk), open_trades: open.length,
    risk_status: risk, phase_label: phaseLabel(a)
  };
}

function accountView(a) {
  const m = metrics(a);
  return Object.assign({}, a, m, { balance: a.balance, steps: a.steps });
}

/* ----------------------------------------------------------- rule engine */

function failAccount(a, reason) {
  openTradesOf(a.id).forEach((t) => closeTrade(t, prices.get(t.symbol), 'VIOLATION'));
  a.status = 'failed';
  a.fail_reason = reason;
  a.failed_at = new Date().toISOString();
  a.equity = a.balance;
  a.drawdown = Math.max(0, r2(a.account_size - a.balance));
  notify(a.user_id, 'violation', 'Rule violation - account failed',
    'Account #' + a.id + ' (' + a.plan_name + ') was closed: ' + reason + '.');
  db.save();
}

function advance(a) {
  const size = a.account_size;
  a.balance = size;
  a.day_start_equity = size;
  a.flags = {};
  if (a.status === 'active' && a.phase < a.steps) {
    a.phase += 1;
    a.phase_started_at = new Date().toISOString();
    notify(a.user_id, 'pass', 'Phase passed', 'Account #' + a.id + ' passed Phase ' + (a.phase - 1) + '. Phase ' + a.phase + ' has started on a fresh balance.');
  } else {
    a.status = 'funded';
    a.funded_at = new Date().toISOString();
    notify(a.user_id, 'pass', 'Challenge passed - you are funded!',
      'Congratulations! Account #' + a.id + ' is now funded. You can request payouts from the Payouts page.');
  }
  db.save();
}

function warnOnce(a, key, title, message) {
  a.flags = a.flags || {};
  const token = key === 'daily' ? utcDay(Date.now()) : true;
  if (a.flags[key] === token) return;
  a.flags[key] = token;
  notify(a.user_id, 'warning', title, message);
  db.save();
}

function evaluate(a) {
  if (a.status === 'failed') return;
  let m = metrics(a);

  // daily reset at 00:00 UTC
  const today = utcDay(Date.now());
  if (a.day_key !== today) {
    a.day_key = today;
    a.day_start_equity = m.equity;
    db.save();
    m = metrics(a);
  }
  a.equity = m.equity;
  a.drawdown = m.drawdown;

  if (m.drawdown >= m.drawdown_limit) {
    return failAccount(a, 'Maximum drawdown of ' + a.rules.max_drawdown + '% was reached');
  }
  if (m.daily_loss_used >= m.daily_loss_limit) {
    return failAccount(a, 'Maximum daily loss of ' + a.rules.daily_loss + '% was reached');
  }
  if (m.daily_used_pct >= WARN_AT) {
    warnOnce(a, 'daily', 'Daily loss warning', 'Account #' + a.id + ' has used ' + Math.round(m.daily_used_pct) + '% of its daily loss limit.');
  }
  if (m.drawdown_used_pct >= WARN_AT) {
    warnOnce(a, 'dd', 'Drawdown warning', 'Account #' + a.id + ' has used ' + Math.round(m.drawdown_used_pct) + '% of its maximum drawdown.');
  }

  // profit target (only judged when no trade is floating)
  if (a.status === 'active' && m.target_amount > 0 && m.open_trades === 0 && m.profit >= m.target_amount) {
    if (m.trading_days >= m.min_days) advance(a);
    else warnOnce(a, 'days', 'Profit target reached', 'Account #' + a.id + ' hit its target - trade on ' + (m.min_days - m.trading_days) + ' more day(s) to satisfy the minimum trading days.');
  }

  // max calendar trading days limit (when configured > 0)
  if (a.status === 'active' && a.rules && a.rules.max_days > 0 && a.created_at) {
    const elapsedDays = Math.floor((Date.now() - new Date(a.created_at).getTime()) / 86400000);
    if (elapsedDays > a.rules.max_days && m.profit < m.target_amount) {
      return failAccount(a, 'Maximum trading period of ' + a.rules.max_days + ' days exceeded');
    }
  }
}

/** Reconcile local account state against an external BrokerProvider snapshot without silent mutation. */
function reconcileAccount(a, brokerSnapshot = {}) {
  const m = metrics(a);
  const extBalance = brokerSnapshot.balance != null ? r2(Number(brokerSnapshot.balance)) : null;
  const extEquity = brokerSnapshot.equity != null ? r2(Number(brokerSnapshot.equity)) : null;
  const balanceDiff = extBalance != null ? r2(extBalance - a.balance) : 0;
  const equityDiff = extEquity != null ? r2(extEquity - m.equity) : 0;
  const matched = Math.abs(balanceDiff) < 0.01 && Math.abs(equityDiff) < 0.01;
  const entry = db.insert('synchronization_logs', {
    account_id: a.id,
    type: 'RECONCILIATION',
    matched,
    local_balance: a.balance,
    broker_balance: extBalance,
    balance_diff: balanceDiff,
    local_equity: m.equity,
    broker_equity: extEquity,
    equity_diff: equityDiff,
    timestamp: new Date().toISOString()
  });
  return entry;
}

/** Pending orders: LIMIT / STOP execution when live price crosses trigger_price. */
function placePendingOrder(a, input) {
  if (a.status === 'failed') throw new RuleError('This account has failed and can no longer trade');
  const sym = String(input.symbol || '').toUpperCase();
  const cfg = SYMBOLS[sym];
  if (!cfg) throw new RuleError('Unknown symbol');
  const dir = String(input.direction || '').toUpperCase();
  if (dir !== 'BUY' && dir !== 'SELL') throw new RuleError('Direction must be BUY or SELL');
  const orderType = String(input.order_type || 'LIMIT').toUpperCase();
  if (orderType !== 'LIMIT' && orderType !== 'STOP') throw new RuleError('Order type must be LIMIT or STOP');
  const vol = Number(input.volume);
  if (!(vol >= 0.01) || vol > cfg.maxLot) throw new RuleError('Volume must be between 0.01 and ' + cfg.maxLot + ' lots');
  const triggerPrice = Number(input.trigger_price);
  if (!(triggerPrice > 0)) throw new RuleError('Trigger price must be positive');
  const sl = input.sl === '' || input.sl == null ? null : Number(input.sl);
  const tp = input.tp === '' || input.tp == null ? null : Number(input.tp);
  checkLevels(dir, triggerPrice, sl, tp);

  const now = new Date().toISOString();
  return db.insert('pending_orders', {
    account_id: a.id, user_id: a.user_id, symbol: sym, direction: dir,
    order_type: orderType, volume: Number(vol.toFixed(2)),
    trigger_price: Number(triggerPrice.toFixed(cfg.digits)),
    sl, tp, status: 'pending', created_at: now, filled_at: null
  });
}

function cancelPendingOrder(o) {
  if (o.status !== 'pending') throw new RuleError('Only pending orders can be cancelled');
  o.status = 'cancelled';
  o.cancelled_at = new Date().toISOString();
  db.save();
  return o;
}

function shouldTriggerPending(o, price) {
  if (o.direction === 'BUY') {
    return o.order_type === 'LIMIT' ? price <= o.trigger_price : price >= o.trigger_price;
  }
  return o.order_type === 'LIMIT' ? price >= o.trigger_price : price <= o.trigger_price;
}

/** Called every 2 s: stop loss / take profit, pending orders, alerts, then every rule for every account. */
function tick() {
  // 1. Trigger pending orders
  db.data.pending_orders.filter((o) => o.status === 'pending').forEach((o) => {
    const p = prices.get(o.symbol);
    if (!shouldTriggerPending(o, p)) return;
    const a = db.byId('trading_accounts', o.account_id);
    if (!a || a.status === 'failed') { o.status = 'rejected'; return; }
    try {
      const trade = openTrade(a, { symbol: o.symbol, direction: o.direction, volume: o.volume, sl: o.sl, tp: o.tp, note: o.order_type + ' @ ' + o.trigger_price });
      o.status = 'filled';
      o.trade_id = trade.id;
      o.filled_at = new Date().toISOString();
      notify(a.user_id, 'info', 'Pending order filled', o.direction + ' ' + o.order_type + ' ' + o.volume + ' ' + o.symbol + ' filled at ' + trade.entry);
    } catch (err) {
      o.status = 'rejected';
      o.reject_reason = err.message;
    }
    db.save();
  });

  // 2. Trigger price alerts
  db.data.price_alerts.filter((al) => al.status === 'active').forEach((al) => {
    const p = prices.get(al.symbol);
    const hit = al.condition === 'above' ? p >= al.target_price : p <= al.target_price;
    if (hit) {
      al.status = 'triggered';
      al.triggered_at = new Date().toISOString();
      al.triggered_price = p;
      notify(al.user_id, 'info', 'Price Alert: ' + al.symbol, al.symbol + ' reached ' + p + ' (' + al.condition + ' ' + al.target_price + ')');
      db.save();
    }
  });

  // 3. Stop loss / take profit
  db.data.trades.filter((t) => t.status === 'open').forEach((t) => {
    const p = prices.get(t.symbol);
    if (t.direction === 'BUY') {
      if (t.sl != null && p <= t.sl) closeTrade(t, t.sl, 'SL');
      else if (t.tp != null && p >= t.tp) closeTrade(t, t.tp, 'TP');
    } else {
      if (t.sl != null && p >= t.sl) closeTrade(t, t.sl, 'SL');
      else if (t.tp != null && p <= t.tp) closeTrade(t, t.tp, 'TP');
    }
  });
  db.data.trading_accounts.forEach((a) => { if (a.status !== 'failed') evaluate(a); });
}

/* -------------------------------------------------------------- accounts */

function createAccount(user, challenge, opts) {
  opts = opts || {};
  const steps = challenge.type === '2-step' ? 2 : challenge.type === '1-step' ? 1 : 0;
  const size = challenge.account_size;
  const now = new Date().toISOString();
  const a = db.insert('trading_accounts', {
    user_id: user.id, challenge_id: challenge.id,
    label: opts.label || challenge.name,
    login: 'PE' + (100000 + Math.floor(Math.random() * 899999)),
    plan_name: challenge.name, type: challenge.type, steps,
    account_size: size, balance: size, equity: size, drawdown: 0,
    status: steps === 0 ? 'funded' : 'active',
    phase: steps === 0 ? 0 : 1,
    rules: {
      profit_target: challenge.profit_target, profit_target_2: challenge.profit_target_2 || challenge.profit_target,
      daily_loss: challenge.daily_loss, max_drawdown: challenge.max_drawdown,
      leverage: challenge.leverage, profit_split: challenge.profit_split, min_days: challenge.min_days || 0
    },
    day_key: utcDay(Date.now()), day_start_equity: size, flags: {},
    fail_reason: null, created_at: now
  });
  if (steps === 0) a.funded_at = now;
  return a;
}

/* ------------------------------------------------------------- analytics */

function analytics(a) {
  const closed = db.data.trades
    .filter((t) => t.account_id === a.id && t.status === 'closed')
    .sort((x, y) => new Date(x.closed_at) - new Date(y.closed_at));
  const wins = closed.filter((t) => t.profit > 0);
  const losses = closed.filter((t) => t.profit < 0);
  const sum = (arr) => arr.reduce((s, t) => s + t.profit, 0);
  const grossWin = sum(wins);
  const grossLoss = Math.abs(sum(losses));
  const winRate = closed.length ? wins.length / closed.length : 0;
  const avgWin = wins.length ? grossWin / wins.length : 0;
  const avgLoss = losses.length ? grossLoss / losses.length : 0;

  const curve = [{ t: a.created_at, v: a.account_size }];
  let run = a.account_size, peak = run, maxDd = 0;
  closed.forEach((t) => {
    run = r2(run + t.profit);
    curve.push({ t: t.closed_at, v: run });
    peak = Math.max(peak, run);
    maxDd = Math.max(maxDd, peak - run);
  });

  const daily = {};
  const bySymbol = {};
  let durTotal = 0;
  closed.forEach((t) => {
    const d = utcDay(t.closed_at);
    daily[d] = daily[d] || { pnl: 0, trades: 0 };
    daily[d].pnl = r2(daily[d].pnl + t.profit);
    daily[d].trades += 1;
    bySymbol[t.symbol] = bySymbol[t.symbol] || { symbol: t.symbol, pnl: 0, trades: 0 };
    bySymbol[t.symbol].pnl = r2(bySymbol[t.symbol].pnl + t.profit);
    bySymbol[t.symbol].trades += 1;
    durTotal += new Date(t.closed_at) - new Date(t.opened_at);
  });
  const days = Object.keys(daily).map((d) => ({ date: d, pnl: daily[d].pnl }));
  const best = days.length ? days.reduce((x, y) => (y.pnl > x.pnl ? y : x)) : null;
  const worst = days.length ? days.reduce((x, y) => (y.pnl < x.pnl ? y : x)) : null;

  return {
    total_trades: closed.length, wins: wins.length, losses: losses.length,
    win_rate: r2(winRate * 100), avg_win: r2(avgWin), avg_loss: r2(avgLoss),
    risk_reward: avgLoss ? r2(avgWin / avgLoss) : null,
    profit_factor: grossLoss ? r2(grossWin / grossLoss) : (grossWin > 0 ? null : 0),
    expectancy: r2(winRate * avgWin - (1 - winRate) * avgLoss),
    net_profit: r2(sum(closed)),
    best_trade: closed.length ? Math.max.apply(null, closed.map((t) => t.profit)) : 0,
    worst_trade: closed.length ? Math.min.apply(null, closed.map((t) => t.profit)) : 0,
    best_day: best, worst_day: worst,
    max_drawdown: r2(maxDd), max_drawdown_pct: a.account_size ? r2(maxDd / a.account_size * 100) : 0,
    avg_duration_min: closed.length ? Math.round(durTotal / closed.length / 60000) : 0,
    equity_curve: curve, by_symbol: Object.values(bySymbol), daily
  };
}

module.exports = {
  RuleError, r2, utcDay, pnl, notify, metrics, accountView, tradeView, openTradesOf,
  openTrade, updateTrade, closeTrade, placePendingOrder, cancelPendingOrder,
  evaluate, tick, createAccount, analytics, advance, failAccount, reconcileAccount
};
