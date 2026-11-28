/**
 * metrics-service.js - TradingMetricsService
 * Computes and stores trading metrics snapshots for accounts.
 */

const db = require('../db');

function getAccountMetrics(account) {
  const history = (db.data.trading_metrics || []).filter((m) => m.accountId === account.id);
  const trades = (db.data.trades || []).filter((t) => t.account_id === account.id);
  const closed = trades.filter((t) => t.status === 'closed');
  const wins = closed.filter((t) => t.pnl > 0);
  const losses = closed.filter((t) => t.pnl < 0);
  const grossProfit = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));

  const initial = Number(account.account_size || 10000);
  const equity = Number(account.equity || initial);
  const balance = Number(account.balance || initial);
  const drawdownPct = initial > 0 ? Number(Math.max(0, ((initial - Math.min(balance, equity)) / initial) * 100).toFixed(2)) : 0;

  return {
    accountId: account.id,
    login: account.login,
    provider: account.provider || 'mock',
    isMock: (account.provider || 'mock') === 'mock',
    balance,
    equity,
    initialBalance: initial,
    profitLoss: Number((balance - initial).toFixed(2)),
    drawdownPct,
    totalTrades: closed.length,
    openTrades: trades.filter((t) => t.status === 'open').length,
    winRate: closed.length ? Number(((wins.length / closed.length) * 100).toFixed(2)) : 0,
    profitFactor: grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : (grossProfit > 0 ? 99 : 0),
    lastSyncAt: account.last_sync_at || null,
    snapshotsCount: history.length,
    recentSnapshots: history.slice(-20)
  };
}

module.exports = { getAccountMetrics };
