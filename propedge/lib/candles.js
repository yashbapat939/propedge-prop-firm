/**
 * candles.js - Professional historical OHLCV candle & market data service for PropEdge.
 * 
 * Supports:
 *   - Instruments: XAUUSD, XAGUSD, BTCUSD, ETHUSD, EURUSD, GBPUSD
 *   - Timeframes: M1, M5, M15, M30, H1, H4, D1
 *   - Live providers:
 *       * Binance Public Klines (BTCUSDT, ETHUSDT, PAXGUSDT for Gold)
 *       * Yahoo Finance Chart API (EURUSD=X, GBPUSD=X, SI=F for Silver)
 *   - Clear data attribution: live_binance, live_yahoo, or demo_fallback
 *   - In-memory caching with TTL to respect provider rate limits
 *   - Market status (24/7 Crypto, Forex/Metals session hours)
 */

const prices = require('./prices');

const INSTRUMENTS = {
  BTCUSD: {
    symbol: 'BTCUSD',
    name: 'Bitcoin',
    cat: 'Crypto',
    digits: 2,
    binanceSymbol: 'BTCUSDT',
    yahooSymbol: 'BTC-USD',
    is24x7: true,
    base: 73000
  },
  ETHUSD: {
    symbol: 'ETHUSD',
    name: 'Ethereum',
    cat: 'Crypto',
    digits: 2,
    binanceSymbol: 'ETHUSDT',
    yahooSymbol: 'ETH-USD',
    is24x7: true,
    base: 2050
  },
  XAUUSD: {
    symbol: 'XAUUSD',
    name: 'Gold (XAU/USD)',
    cat: 'Metals',
    digits: 2,
    binanceSymbol: 'PAXGUSDT', // 1:1 Paxos physical gold backed
    yahooSymbol: 'GC=F',
    is24x7: false,
    base: 3940
  },
  XAGUSD: {
    symbol: 'XAGUSD',
    name: 'Silver (XAG/USD)',
    cat: 'Metals',
    digits: 3,
    binanceSymbol: null,
    yahooSymbol: 'SI=F',
    is24x7: false,
    base: 51.2
  },
  EURUSD: {
    symbol: 'EURUSD',
    name: 'Euro / US Dollar',
    cat: 'Forex',
    digits: 5,
    binanceSymbol: null,
    yahooSymbol: 'EURUSD=X',
    is24x7: false,
    base: 1.109
  },
  GBPUSD: {
    symbol: 'GBPUSD',
    name: 'British Pound / US Dollar',
    cat: 'Forex',
    digits: 5,
    binanceSymbol: null,
    yahooSymbol: 'GBPUSD=X',
    is24x7: false,
    base: 1.327
  }
};

const TIMEFRAMES = {
  M1:  { label: '1m',  binance: '1m',  yahoo: '1m',  yahooRange: '1d',  seconds: 60,      ttlMs: 8000 },
  M5:  { label: '5m',  binance: '5m',  yahoo: '5m',  yahooRange: '2d',  seconds: 300,     ttlMs: 15000 },
  M15: { label: '15m', binance: '15m', yahoo: '15m', yahooRange: '5d',  seconds: 900,     ttlMs: 30000 },
  M30: { label: '30m', binance: '30m', yahoo: '30m', yahooRange: '5d',  seconds: 1800,    ttlMs: 45000 },
  H1:  { label: '1h',  binance: '1h',  yahoo: '60m', yahooRange: '1mo', seconds: 3600,    ttlMs: 60000 },
  H4:  { label: '4h',  binance: '4h',  yahoo: '60m', yahooRange: '3mo', seconds: 14400,   ttlMs: 120000, aggregateFromH1: true },
  D1:  { label: '1d',  binance: '1d',  yahoo: '1d',  yahooRange: '1y',  seconds: 86400,   ttlMs: 300000 }
};

const EXTENDED_TIMEFRAMES = {
  S1:  { label: '1s',  seconds: 1,       ttlMs: 2000,   subMinute: true },
  S5:  { label: '5s',  seconds: 5,       ttlMs: 3000,   subMinute: true },
  S15: { label: '15s', seconds: 15,      ttlMs: 5000,   subMinute: true },
  S30: { label: '30s', seconds: 30,      ttlMs: 6000,   subMinute: true },
  M3:  { label: '3m',  binance: '3m',    yahoo: '1m',   yahooRange: '1d',  seconds: 180,     ttlMs: 12000, aggregateSeconds: 180, aggregateBase: 'M1' },
  M45: { label: '45m', binance: '15m',   yahoo: '15m',  yahooRange: '5d',  seconds: 2700,    ttlMs: 45000, aggregateSeconds: 2700, aggregateBase: 'M15' },
  H2:  { label: '2h',  binance: '2h',    yahoo: '60m',  yahooRange: '1mo', seconds: 7200,    ttlMs: 90000, aggregateSeconds: 7200, aggregateBase: 'H1' },
  H3:  { label: '3h',  binance: '1h',    yahoo: '60m',  yahooRange: '2mo', seconds: 10800,   ttlMs: 90000, aggregateSeconds: 10800, aggregateBase: 'H1' },
  W1:  { label: '1W',  binance: '1w',    yahoo: '1wk',  yahooRange: '2y',  seconds: 604800,  ttlMs: 600000 },
  MN1: { label: '1M',  binance: '1M',    yahoo: '1mo',  yahooRange: '5y',  seconds: 2592000, ttlMs: 900000 }
};

const ALL_TIMEFRAMES = Object.assign({}, TIMEFRAMES, EXTENDED_TIMEFRAMES);

const TF_ALIASES = {
  '1S': 'S1', '5S': 'S5', '15S': 'S15', '30S': 'S30',
  '1M': 'M1', '3M': 'M3', '5M': 'M5', '15M': 'M15', '30M': 'M30', '45M': 'M45',
  '1H': 'H1', '2H': 'H2', '3H': 'H3', '4H': 'H4', '1D': 'D1', '1W': 'W1', '1MO': 'MN1'
};

function resolveTimeframe(rawTf) {
  const key = String(rawTf || 'M15').trim();
  if (ALL_TIMEFRAMES[key]) return { key, cfg: ALL_TIMEFRAMES[key] };
  const upper = key.toUpperCase();
  if (ALL_TIMEFRAMES[upper]) return { key: upper, cfg: ALL_TIMEFRAMES[upper] };
  if (TF_ALIASES[upper]) return { key: TF_ALIASES[upper], cfg: ALL_TIMEFRAMES[TF_ALIASES[upper]] };
  return { key: 'M15', cfg: TIMEFRAMES.M15 };
}

// In-memory cache: key = `${symbol}_${timeframe}` -> { candles, meta, expiresAt }
const cache = new Map();

/**
 * Check if the financial market for this asset is open or closed (weekends).
 */
function getMarketStatus(inst) {
  if (inst.is24x7) {
    return { status: 'OPEN', label: '24/7 Market Active', isOpen: true };
  }
  const now = new Date();
  const day = now.getUTCDay(); // 0 is Sunday, 6 is Saturday
  const hour = now.getUTCHours();

  // Forex & Metals close Friday 21:00/22:00 UTC and reopen Sunday 21:00/22:00 UTC
  const isWeekend = (day === 6) || (day === 5 && hour >= 22) || (day === 0 && hour < 21);
  if (isWeekend) {
    return { status: 'CLOSED', label: 'Weekend Market Closed', isOpen: false };
  }
  return { status: 'OPEN', label: 'Market Open', isOpen: true };
}

/**
 * Fetch JSON helper with timeout and browser-compatible User-Agent.
 */
async function fetchJson(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(6000),
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) PropEdge/2.0',
      'Accept': 'application/json'
    }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * Fetch OHLCV from Binance Public Klines.
 */
async function fetchFromBinance(binanceSymbol, binanceInterval, limit = 200) {
  const hosts = ['https://api.binance.com', 'https://data-api.binance.vision'];
  let data = null;
  for (const h of hosts) {
    try {
      data = await fetchJson(`${h}/api/v3/klines?symbol=${binanceSymbol}&interval=${binanceInterval}&limit=${limit}`);
      if (Array.isArray(data) && data.length > 0) break;
    } catch (e) {
      // try next host
    }
  }
  if (!data || !Array.isArray(data) || data.length === 0) {
    throw new Error('Binance feed unavailable');
  }

  return data.map((row) => ({
    time: Math.floor(row[0] / 1000), // seconds
    open: parseFloat(row[1]),
    high: parseFloat(row[2]),
    low: parseFloat(row[3]),
    close: parseFloat(row[4]),
    volume: parseFloat(row[5] || 0)
  }));
}

/**
 * Fetch OHLCV from Yahoo Finance Chart API.
 */
async function fetchFromYahoo(yahooSymbol, yahooInterval, yahooRange) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${yahooSymbol}?interval=${yahooInterval}&range=${yahooRange}`;
  const data = await fetchJson(url);
  const result = data?.chart?.result?.[0];
  if (!result || !result.timestamp || !result.indicators?.quote?.[0]) {
    throw new Error('Yahoo Finance feed empty');
  }

  const timestamps = result.timestamp;
  const quote = result.indicators.quote[0];
  const candles = [];

  for (let i = 0; i < timestamps.length; i++) {
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    const v = quote.volume?.[i] || 0;

    // Filter out nulls from market halts / weekends
    if (o != null && h != null && l != null && c != null && !isNaN(c)) {
      candles.push({
        time: timestamps[i],
        open: Number(o.toFixed(5)),
        high: Number(h.toFixed(5)),
        low: Number(l.toFixed(5)),
        close: Number(c.toFixed(5)),
        volume: Number(v) || 0
      });
    }
  }

  if (candles.length === 0) {
    throw new Error('No valid candles in Yahoo Finance result');
  }

  return candles;
}

/**
 * Aggregate lower-timeframe candles into larger bucketSeconds intervals.
 */
function aggregateCandles(baseCandles, bucketSeconds) {
  if (!baseCandles || baseCandles.length === 0) return [];
  const out = [];
  let cur = null;

  for (const c of baseCandles) {
    const blockTime = Math.floor(c.time / bucketSeconds) * bucketSeconds;
    if (!cur || cur.time !== blockTime) {
      if (cur) out.push(cur);
      cur = {
        time: blockTime,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume || 0
      };
    } else {
      cur.high = Math.max(cur.high, c.high);
      cur.low = Math.min(cur.low, c.low);
      cur.close = c.close;
      cur.volume = (cur.volume || 0) + (c.volume || 0);
    }
  }
  if (cur) out.push(cur);
  return out;
}

function aggregateToH4(h1Candles) {
  return aggregateCandles(h1Candles, 14400);
}

/**
 * Generate synthetic realistic demo candles when offline or all providers fail.
 * Explicitly labeled as 'demo_fallback' / 'Demo Data'.
 */
function generateDemoCandles(inst, tfKey, count = 100) {
  const { cfg: tf } = resolveTimeframe(tfKey);
  const currentPrice = (prices.state[inst.symbol] && prices.state[inst.symbol].price) || inst.base;
  const nowSec = Math.floor(Date.now() / 1000);
  const candles = [];
  let p = currentPrice;
  const scale = Math.min(1, Math.sqrt(tf.seconds / 900));
  const baseVol = (inst.cat === 'Crypto' ? 0.003 : inst.cat === 'Metals' ? 0.0015 : 0.0006);
  const vol = Math.max(baseVol * scale, baseVol * 0.15);

  for (let i = count - 1; i >= 0; i--) {
    const t = Math.floor((nowSec - i * tf.seconds) / tf.seconds) * tf.seconds;
    const delta = (Math.random() - 0.49) * 2 * vol * p;
    const open = p;
    const close = p + delta;
    const high = Math.max(open, close) + Math.random() * Math.abs(delta) * 0.8;
    const low = Math.min(open, close) - Math.random() * Math.abs(delta) * 0.8;
    const d = inst.digits;

    candles.push({
      time: t,
      open: Number(open.toFixed(d)),
      high: Number(high.toFixed(d)),
      low: Number(low.toFixed(d)),
      close: Number(close.toFixed(d)),
      volume: Math.floor(Math.random() * 500 + 50)
    });
    p = close;
  }
  return candles;
}

/**
 * Main function to retrieve candles for any instrument and timeframe.
 */
async function getCandles(sym, rawTfKey) {
  const symbol = String(sym || 'BTCUSD').toUpperCase();
  const inst = INSTRUMENTS[symbol] || INSTRUMENTS.BTCUSD;
  const { key: tfKey, cfg: tf } = resolveTimeframe(rawTfKey);
  const cacheKey = `${inst.symbol}_${tfKey}`;

  // Check in-memory cache
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let candles = null;
  let source = 'demo_fallback';
  let sourceLabel = 'Demo / Simulated Data';

  // 0. Sub-minute timeframes (1s, 5s, 15s, 30s) use synthetic micro-bars anchored to live price
  if (tf.subMinute) {
    candles = generateDemoCandles(inst, tfKey, 120);
    const liveSt = prices.state[inst.symbol];
    if (liveSt && liveSt.source === 'live' && candles.length) {
      const last = candles[candles.length - 1];
      last.close = liveSt.price;
      last.high = Math.max(last.high, liveSt.price);
      last.low = Math.min(last.low, liveSt.price);
    }
    source = 'demo_fallback';
    sourceLabel = 'Simulated Sub-Minute Feed';
  }

  // 1. Try Binance for crypto or gold
  if (!candles && inst.binanceSymbol && tf.binance) {
    try {
      const raw = await fetchFromBinance(inst.binanceSymbol, tf.binance, 250);
      candles = tf.aggregateSeconds && tf.binance !== tf.label ? aggregateCandles(raw, tf.aggregateSeconds) : raw;
      source = 'live_binance';
      sourceLabel = 'Live (Binance Feed)';
    } catch (e) {
      // Fall through to Yahoo
    }
  }

  // 2. Try Yahoo Finance for Forex, Metals, or if Binance failed
  if (!candles && inst.yahooSymbol && tf.yahoo) {
    try {
      if (tf.aggregateFromH1) {
        const h1 = await fetchFromYahoo(inst.yahooSymbol, '60m', '1mo');
        candles = aggregateToH4(h1);
      } else if (tf.aggregateSeconds) {
        const base = await fetchFromYahoo(inst.yahooSymbol, tf.yahoo, tf.yahooRange);
        candles = aggregateCandles(base, tf.aggregateSeconds);
      } else {
        candles = await fetchFromYahoo(inst.yahooSymbol, tf.yahoo, tf.yahooRange);
      }
      source = 'live_yahoo';
      sourceLabel = 'Live (Yahoo Market Feed)';
    } catch (e) {
      // Fall through to fallback
    }
  }

  // 3. If live feeds failed or offline, generate demo data and clearly tag it
  if (!candles || candles.length === 0) {
    candles = generateDemoCandles(inst, tfKey, 120);
    source = 'demo_fallback';
    sourceLabel = 'Demo Data (Feed Offline)';
  }

  // Calculate 24h stats from candles
  const latest = candles[candles.length - 1];
  const first = candles[0];
  const currentPrice = latest ? latest.close : inst.base;
  const prevPrice = first ? first.open : currentPrice;
  const change = Number((currentPrice - prevPrice).toFixed(inst.digits));
  const changePct = Number(((change / prevPrice) * 100).toFixed(2));

  let high24 = currentPrice;
  let low24 = currentPrice;
  candles.slice(-96).forEach((c) => {
    if (c.high > high24) high24 = c.high;
    if (c.low < low24) low24 = c.low;
  });

  const mkt = getMarketStatus(inst);

  const payload = {
    symbol: inst.symbol,
    name: inst.name,
    category: inst.cat,
    digits: inst.digits,
    timeframe: tfKey,
    interval_seconds: tf.seconds,
    source,
    source_label: sourceLabel,
    market_status: mkt.status,
    market_status_label: mkt.label,
    is_market_open: mkt.isOpen,
    current_price: currentPrice,
    change,
    change_pct: changePct,
    high_24h: high24,
    low_24h: low24,
    last_updated: new Date().toISOString(),
    candles
  };

  // Cache response
  cache.set(cacheKey, {
    data: payload,
    expiresAt: Date.now() + tf.ttlMs
  });

  return payload;
}

/**
 * Returns a high-level summary of all 6 instruments for the Market Watch sidebar.
 */
async function getMarketsSummary() {
  const list = [];
  for (const sym of Object.keys(INSTRUMENTS)) {
    const inst = INSTRUMENTS[sym];
    const liveSt = prices.state[sym] || {};
    const price = liveSt.price || inst.base;
    const ref = liveSt.ref || price;
    const change = Number((price - ref).toFixed(inst.digits));
    const changePct = Number(((change / (ref || 1)) * 100).toFixed(2));
    const mkt = getMarketStatus(inst);

    list.push({
      symbol: inst.symbol,
      name: inst.name,
      category: inst.cat,
      digits: inst.digits,
      price,
      change,
      change_pct: changePct,
      source: liveSt.source || 'sim',
      source_label: liveSt.source === 'live' ? 'Live' : 'Market',
      market_status: mkt.status,
      market_status_label: mkt.label,
      is_market_open: mkt.isOpen,
      last_updated: new Date(liveSt.ts || Date.now()).toISOString()
    });
  }
  return list;
}

/**
 * Returns overall provider and feed health status.
 */
function getStatus() {
  return {
    ok: true,
    time: new Date().toISOString(),
    symbols_supported: Object.keys(INSTRUMENTS),
    timeframes_supported: Object.keys(TIMEFRAMES),
    extended_timeframes_supported: Object.keys(ALL_TIMEFRAMES),
    providers: {
      binance: { active: true, symbols: ['BTCUSD', 'ETHUSD', 'XAUUSD'] },
      yahoo: { active: true, symbols: ['EURUSD', 'GBPUSD', 'XAGUSD'] }
    },
    cached_entries: cache.size
  };
}

module.exports = {
  INSTRUMENTS,
  TIMEFRAMES,
  EXTENDED_TIMEFRAMES,
  ALL_TIMEFRAMES,
  resolveTimeframe,
  getCandles,
  getMarketsSummary,
  getStatus
};

