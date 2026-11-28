/**
 * prices.js - the server-side price feed used by the trading engine.
 *
 *  - BTC, ETH and Gold (via the PAXG gold-backed token) come LIVE from Binance's
 *    public market-data API (no key needed) every few seconds.
 *  - Silver comes LIVE from gold-api.com (free, no key) every 15 seconds.
 *  - Forex pairs have no free real-time API, so the server takes a real reference
 *    rate (open.er-api.com, refreshed hourly) and moves it with a small random
 *    walk. These are flagged source:"sim" so the UI can say so.
 *  - If the internet is unreachable, everything falls back to a simulated walk
 *    so the platform keeps working offline (great for a classroom demo).
 *
 * The charts on the Markets page are real, live TradingView charts.
 * The trading engine always uses THIS feed, so a trader can never send a price.
 *
 * Base prices below = offline/startup fallback, synced to market on 28 Sep 2026.
 */

const SYMBOLS = {
  BTCUSD: { name: 'Bitcoin',  cat: 'Crypto', digits: 2, contract: 1,      maxLot: 10,  base: 83150, vol: 0.00035, binance: 'BTCUSDT',  tv: 'BITSTAMP:BTCUSD' },
  ETHUSD: { name: 'Ethereum', cat: 'Crypto', digits: 2, contract: 1,      maxLot: 100, base: 2650,  vol: 0.00045, binance: 'ETHUSDT',  tv: 'BITSTAMP:ETHUSD' },
  XAUUSD: { name: 'Gold',     cat: 'Metals', digits: 2, contract: 100,    maxLot: 20,  base: 4150,  vol: 0.00012, binance: 'PAXGUSDT', tv: 'OANDA:XAUUSD' },
  XAGUSD: { name: 'Silver',   cat: 'Metals', digits: 3, contract: 5000,   maxLot: 10,  base: 63,    vol: 0.00025, rate: 'XAG', goldapi: 'XAG', tv: 'OANDA:XAGUSD' },
  EURUSD: { name: 'Euro / US Dollar',          cat: 'Forex', digits: 5, contract: 100000, maxLot: 50, base: 1.14, vol: 0.00003, rate: 'EUR', tv: 'FX:EURUSD' },
  GBPUSD: { name: 'British Pound / US Dollar', cat: 'Forex', digits: 5, contract: 100000, maxLot: 50, base: 1.33, vol: 0.00003, rate: 'GBP', tv: 'FX:GBPUSD' },
  AUDUSD: { name: 'Australian Dollar / US Dollar', cat: 'Forex', digits: 5, contract: 100000, maxLot: 50, base: 0.70, vol: 0.00003, rate: 'AUD', tv: 'FX:AUDUSD' }
};

const state = {};   // symbol -> { price, ref, source, dayOpen, dayKey, ts }
let binanceFailures = 0;
let timers = [];
let running = false;

Object.keys(SYMBOLS).forEach((s) => {
  state[s] = { price: SYMBOLS[s].base, ref: SYMBOLS[s].base, source: 'sim', dayOpen: SYMBOLS[s].base, dayKey: utcDay(), ts: Date.now() };
});

function utcDay() { return new Date().toISOString().slice(0, 10); }
function gauss() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function round(sym, p) { return Number(p.toFixed(SYMBOLS[sym].digits)); }

function setPrice(sym, p, source) {
  const st = state[sym];
  const today = utcDay();
  if (st.dayKey !== today) { st.dayKey = today; st.dayOpen = p; }
  if (source === 'live' && !st.liveSeen) { st.liveSeen = true; st.dayOpen = p; st.ref = p; }
  st.price = round(sym, p);
  st.source = source;
  st.ts = Date.now();
}

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(4000), headers: { 'accept': 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function pullBinance() {
  if (!running) return;
  const map = {};
  Object.keys(SYMBOLS).forEach((s) => { if (SYMBOLS[s].binance) map[SYMBOLS[s].binance] = s; });
  const list = encodeURIComponent(JSON.stringify(Object.keys(map)));
  const hosts = ['https://data-api.binance.vision', 'https://api.binance.com'];
  let rows = null;
  for (const h of hosts) {
    try { rows = await fetchJson(h + '/api/v3/ticker/price?symbols=' + list); break; } catch (e) { /* try next host */ }
  }
  if (!running || !rows) { binanceFailures++; return; }
  binanceFailures = 0;
  rows.forEach((r) => {
    if (!running) return;
    const sym = map[r.symbol];
    if (sym && Number(r.price) > 0) setPrice(sym, Number(r.price), 'live');
  });
}

async function pullRates() {
  if (!running) return;
  try {
    const data = await fetchJson('https://open.er-api.com/v6/latest/USD');
    if (!running) return;
    const rates = data && data.rates;
    if (!rates) return;
    Object.keys(SYMBOLS).forEach((s) => {
      if (!running) return;
      const code = SYMBOLS[s].rate;
      if (code && rates[code] > 0) {
        const st = state[s];
        st.ref = 1 / rates[code];
        if (!st.refSeen) { st.refSeen = true; st.price = round(s, st.ref); st.dayOpen = st.price; }
      }
    });
  } catch (e) { /* offline - keep the previous reference */ }
}

/** Silver: real spot price from gold-api.com (free, no key). Falls back to the simulation if it fails. */
async function pullMetals() {
  if (!running) return;
  const targets = Object.keys(SYMBOLS).filter((s) => SYMBOLS[s].goldapi);
  for (const s of targets) {
    if (!running) return;
    try {
      const d = await fetchJson('https://api.gold-api.com/price/' + SYMBOLS[s].goldapi);
      if (!running) return;
      if (d && Number(d.price) > 0) setPrice(s, Number(d.price), 'live');
    } catch (e) { /* keep simulating */ }
  }
}

/** Once per second: random-walk every symbol that is not being fed live. */
function simulate() {
  if (!running) return;
  Object.keys(SYMBOLS).forEach((s) => {
    const cfg = SYMBOLS[s];
    const st = state[s];
    const fresh = st.source === 'live' && Date.now() - st.ts < (cfg.binance ? 15000 : 40000);
    const liveNow = fresh && (!cfg.binance || binanceFailures < 3);
    if (liveNow) return;
    // gentle pull toward the reference price + random noise
    let p = st.price + (st.ref - st.price) * 0.01;
    p = p * (1 + gauss() * cfg.vol);
    // if a live symbol lost its feed, its "reference" follows the last real price
    if (cfg.binance) st.ref = st.ref * 0.999 + p * 0.001;
    setPrice(s, p, 'sim');
  });
}

function start() {
  running = true;
  pullRates();
  pullBinance();
  pullMetals();
  timers.push(setInterval(pullBinance, 3000));
  timers.push(setInterval(pullMetals, 15000));
  timers.push(setInterval(pullRates, 60 * 60 * 1000));
  timers.push(setInterval(simulate, 1000));
  timers.forEach((t) => t.unref && t.unref());
}

function stop() {
  running = false;
  timers.forEach(clearInterval);
  timers = [];
}

const STALE_MS = 20000;
const listeners = new Set();
function onTick(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function get(sym) { return state[sym] ? state[sym].price : null; }

function getBidAsk(sym) {
  const st = state[sym];
  const c = SYMBOLS[sym];
  if (!st || !c) return null;
  const spreadPips = c.cat === 'Crypto' ? 2 : c.cat === 'Metals' ? 2 : 1.2;
  const spread = Number((spreadPips * Math.pow(10, -c.digits)).toFixed(c.digits));
  const bid = st.price;
  const ask = Number((bid + spread).toFixed(c.digits));
  return {
    symbol: sym, bid, ask, spread, source: st.source,
    stale: Date.now() - st.ts > STALE_MS, ts: st.ts
  };
}

function health() {
  const now = Date.now();
  const symbols = {};
  let staleCount = 0;
  Object.keys(SYMBOLS).forEach((s) => {
    const st = state[s];
    const stale = now - st.ts > STALE_MS;
    if (stale) staleCount++;
    symbols[s] = { source: st.source, stale, age_ms: now - st.ts };
  });
  return { ok: true, running, binance_failures: binanceFailures, stale_count: staleCount, symbols };
}

function all() {
  const out = {};
  const now = Date.now();
  Object.keys(SYMBOLS).forEach((s) => {
    const st = state[s];
    const c = SYMBOLS[s];
    const ba = getBidAsk(s);
    out[s] = {
      symbol: s, name: c.name, cat: c.cat, digits: c.digits, tv: c.tv,
      price: st.price, bid: ba.bid, ask: ba.ask, spread: ba.spread,
      source: st.source, stale: now - st.ts > STALE_MS,
      change: st.dayOpen ? Number((((st.price / st.dayOpen) - 1) * 100).toFixed(3)) : 0,
      contract: c.contract, maxLot: c.maxLot
    };
  });
  return out;
}

module.exports = { SYMBOLS, start, stop, get, getBidAsk, health, all, state, onTick };
