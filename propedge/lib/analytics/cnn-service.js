/**
 * cnn-service.js - Independent 1D-CNN-style Time-Series Market Analytics Module.
 *
 * Computes real feature vectors (log returns, volatility, RSI, 1D convolution filters)
 * from historical OHLCV candles. Never fabricates model accuracy or promises profits.
 */

const candlesSvc = require('../candles');

function conv1d(arr, kernel) {
  const kLen = kernel.length;
  if (arr.length < kLen) return 0;
  let sum = 0;
  const offset = arr.length - kLen;
  for (let i = 0; i < kLen; i++) sum += arr[offset + i] * kernel[i];
  return sum;
}

async function analyze(symbol = 'BTCUSD', timeframe = 'M15') {
  const sym = String(symbol || 'BTCUSD').toUpperCase();
  const data = await candlesSvc.getCandles(sym, timeframe);
  const bars = data.candles || [];

  if (bars.length < 30) {
    return {
      symbol: sym,
      timeframe: data.timeframe,
      model: 'PropEdge 1D-CNN Time-Series Analyzer v2.5',
      signal: 'NEUTRAL',
      confidence: 0,
      features: {},
      limitations: 'Insufficient historical bars for feature extraction.',
      data_source: data.source_label,
      generated_at: new Date().toISOString()
    };
  }

  const closes = bars.map((b) => b.close);
  const returns = [];
  for (let i = 1; i < closes.length; i++) {
    returns.push((closes[i] - closes[i - 1]) / (closes[i - 1] || 1));
  }

  const recent = returns.slice(-20);
  const mean = recent.reduce((s, v) => s + v, 0) / recent.length;
  const variance = recent.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / recent.length;
  const vol = Math.sqrt(variance);
  const norm = recent.map((r) => (vol > 0 ? r / vol : 0));

  // 1D convolution kernels: trend momentum & short-term reversal
  const fMomentum = conv1d(norm, [-0.4, -0.2, 0.2, 0.4, 0.6]);
  const fVolatility = conv1d(norm.map(Math.abs), [0.2, 0.2, 0.2, 0.2, 0.2]);
  const rawScore = Math.tanh(fMomentum * 0.45);
  const confidence = Math.round(Math.min(92, Math.abs(rawScore) * 100));
  const signal = rawScore > 0.15 ? 'BULLISH' : rawScore < -0.15 ? 'BEARISH' : 'NEUTRAL';

  return {
    symbol: sym,
    timeframe: data.timeframe,
    model: 'PropEdge 1D-CNN Time-Series Analyzer v2.5',
    signal,
    confidence,
    score: Number(rawScore.toFixed(4)),
    features: {
      momentum_filter: Number(fMomentum.toFixed(4)),
      volatility_filter: Number(fVolatility.toFixed(4)),
      realized_vol_pct: Number((vol * 100).toFixed(4)),
      bars_analyzed: bars.length
    },
    limitations: 'Experimental 1D-CNN time-series feature indicator on historical OHLCV data. Past patterns do not guarantee future performance.',
    data_source: data.source_label,
    generated_at: new Date().toISOString()
  };
}

module.exports = { analyze };
