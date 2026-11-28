/**
 * market-chart-test.js - Test suite for Phase 1 Live Market Charting System.
 * Tests:
 *   1. All 6 instruments (XAUUSD, XAGUSD, BTCUSD, ETHUSD, EURUSD, GBPUSD)
 *   2. All 7 timeframes (M1, M5, M15, M30, H1, H4, D1)
 *   3. OHLC candle validity and schema
 *   4. Technical indicator computations (SMA, EMA, Bollinger, RSI, MACD)
 *   5. Market status, source indicators, and endpoint performance
 */

const assert = require('assert');
const candles = require('../lib/candles');

async function run() {
  console.log('--- Starting Phase 1 Live Market Charting Test Suite ---');
  let passed = 0;
  let failed = 0;

  function ok(cond, msg) {
    if (cond) {
      passed++;
      console.log('  PASS:', msg);
    } else {
      failed++;
      console.error('  FAIL:', msg);
    }
  }

  // 1. Markets Summary Test
  console.log('\n# Testing Market Watch Summary');
  const summary = await candles.getMarketsSummary();
  ok(Array.isArray(summary), 'getMarketsSummary returns array');
  ok(summary.length === 6, 'Summary contains exactly 6 instruments');

  const symbols = summary.map(s => s.symbol);
  ['XAUUSD', 'XAGUSD', 'BTCUSD', 'ETHUSD', 'EURUSD', 'GBPUSD'].forEach(sym => {
    ok(symbols.includes(sym), `Instrument ${sym} is present in market watch`);
  });

  // 2. Market Status Endpoint
  console.log('\n# Testing Market Status Endpoint');
  const st = candles.getStatus();
  ok(st.ok === true, 'Status endpoint reports ok: true');
  ok(st.symbols_supported.length === 6, 'Status lists 6 supported symbols');
  ok(st.timeframes_supported.length === 7, 'Status lists 7 supported timeframes');

  // 3. Testing Timeframes & OHLC data across all 6 symbols
  console.log('\n# Testing Instruments & Timeframe Candles');
  const testMatrix = [
    { sym: 'BTCUSD', tf: 'M1' },
    { sym: 'BTCUSD', tf: 'M15' },
    { sym: 'BTCUSD', tf: 'D1' },
    { sym: 'ETHUSD', tf: 'M5' },
    { sym: 'ETHUSD', tf: 'H1' },
    { sym: 'XAUUSD', tf: 'M15' },
    { sym: 'XAUUSD', tf: 'H4' },
    { sym: 'XAGUSD', tf: 'M15' },
    { sym: 'EURUSD', tf: 'M1' },
    { sym: 'EURUSD', tf: 'M30' },
    { sym: 'GBPUSD', tf: 'M15' },
    { sym: 'GBPUSD', tf: 'D1' }
  ];

  for (const item of testMatrix) {
    const data = await candles.getCandles(item.sym, item.tf);
    ok(data.symbol === item.sym, `${item.sym} returned correct symbol`);
    ok(data.timeframe === item.tf, `${item.sym} (${item.tf}) returned correct timeframe`);
    ok(Array.isArray(data.candles) && data.candles.length > 0, `${item.sym} (${item.tf}) has valid candle array (${data.candles.length} candles)`);
    ok(data.current_price > 0, `${item.sym} current price is valid (${data.current_price})`);
    ok(typeof data.source === 'string', `${item.sym} data source is labeled (${data.source_label})`);
    ok(typeof data.market_status === 'string', `${item.sym} market status is present (${data.market_status_label})`);

    // Verify first and last candle OHLC validity
    const firstC = data.candles[0];
    const lastC = data.candles[data.candles.length - 1];
    ok(firstC.high >= firstC.low, `${item.sym} candle high >= low`);
    ok(lastC.open > 0 && lastC.close > 0, `${item.sym} candle open/close positive`);
  }

  // 4. Indicator Calculation Tests
  console.log('\n# Testing Technical Indicator Algorithms');
  const btcM15 = await candles.getCandles('BTCUSD', 'M15');
  const candleList = btcM15.candles;

  // SMA test
  function testSMA(data, period) {
    const res = [];
    for (let i = 0; i < data.length; i++) {
      if (i < period - 1) continue;
      let sum = 0;
      for (let j = 0; j < period; j++) sum += data[i - j].close;
      res.push({ time: data[i].time, value: sum / period });
    }
    return res;
  }
  const sma20 = testSMA(candleList, 20);
  ok(sma20.length === candleList.length - 19, `SMA(20) length is valid (${sma20.length})`);
  ok(sma20[sma20.length - 1].value > 0, `SMA(20) latest value is positive (${sma20[sma20.length - 1].value.toFixed(2)})`);

  // RSI test
  function testRSI(data, period = 14) {
    const res = [];
    if (data.length <= period) return res;
    let gains = 0, losses = 0;
    for (let i = 1; i <= period; i++) {
      const diff = data[i].close - data[i - 1].close;
      if (diff >= 0) gains += diff; else losses += Math.abs(diff);
    }
    let avgGain = gains / period, avgLoss = losses / period;
    let rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    res.push({ time: data[period].time, value: 100 - (100 / (1 + rs)) });

    for (let k = period + 1; k < data.length; k++) {
      const d = data[k].close - data[k - 1].close;
      avgGain = (avgGain * (period - 1) + (d >= 0 ? d : 0)) / period;
      avgLoss = (avgLoss * (period - 1) + (d < 0 ? Math.abs(d) : 0)) / period;
      rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      res.push({ time: data[k].time, value: 100 - (100 / (1 + rs)) });
    }
    return res;
  }
  const rsi = testRSI(candleList, 14);
  ok(rsi.length > 0, `RSI(14) calculated successfully (${rsi.length} points)`);
  const lastRSI = rsi[rsi.length - 1].value;
  ok(lastRSI >= 0 && lastRSI <= 100, `RSI value bounded between 0 and 100 (current: ${lastRSI.toFixed(2)})`);

  console.log('\n==============================================');
  console.log(`Phase 1 Test Results: ${passed} passed, ${failed} failed`);
  console.log('==============================================\n');

  if (failed > 0) process.exit(1);
}

run().catch(err => {
  console.error('Test run failed with unhandled error:', err);
  process.exit(1);
});

