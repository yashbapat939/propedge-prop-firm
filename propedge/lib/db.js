/**
 * db.js - tiny local JSON "database".
 *
 * Everything lives in memory (fast) and is written to data/db.json after each
 * change (atomic write: temp file + rename, so a crash never corrupts the file).
 * Collections mirror the tables of the requirements document:
 *   users, challenges, trading_accounts, trades, payments, payouts
 * plus journal, coupons and notifications used by the extra features.
 */
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'db.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const COLLECTIONS = [
  'users', 'challenges', 'trading_accounts', 'trades',
  'payments', 'payouts', 'journal', 'coupons', 'notifications',
  'provider_configs', 'breach_events', 'audit_logs', 'mt5_logs',
  'account_provisioning_jobs', 'trading_metrics', 'trading_events', 'synchronization_logs',
  'kyc_verifications', 'kyc_audit_logs', 'kyc_configs', 'fraud_alerts', 'kyc_consents',
  'pending_orders', 'price_alerts', 'financial_ledger', 'platform_settings', 'password_resets'
];

let db = null;
let saveTimer = null;

function load() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    try {
      db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    } catch (err) {
      const bad = FILE + '.corrupt-' + Date.now();
      fs.renameSync(FILE, bad);
      console.error('db.json was unreadable, moved to ' + bad + ' - starting fresh');
      db = null;
    }
  }
  const fresh = !db;
  if (!db) db = {};
  if (!db.meta) db.meta = { seq: {} };
  if (!db.meta.seq) db.meta.seq = {};
  COLLECTIONS.forEach((c) => { if (!Array.isArray(db[c])) db[c] = []; });
  return fresh;
}

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}

/** Debounced save - many changes in a burst produce one disk write. */
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(saveNow, 150);
}

function nextId(col) {
  db.meta.seq[col] = (db.meta.seq[col] || 0) + 1;
  return db.meta.seq[col];
}

function insert(col, obj) {
  const row = Object.assign({ id: nextId(col) }, obj);
  db[col].push(row);
  save();
  return row;
}

function byId(col, id) {
  id = Number(id);
  return db[col].find((r) => r.id === id) || null;
}

function remove(col, id) {
  id = Number(id);
  const i = db[col].findIndex((r) => r.id === id);
  if (i === -1) return false;
  db[col].splice(i, 1);
  save();
  return true;
}

function removeWhere(col, pred) {
  const before = db[col].length;
  db[col] = db[col].filter((r) => !pred(r));
  if (db[col].length !== before) save();
  return before - db[col].length;
}

module.exports = {
  load, save, saveNow, insert, byId, remove, removeWhere, nextId,
  get data() { return db; },
  DATA_DIR, UPLOAD_DIR, FILE
};
