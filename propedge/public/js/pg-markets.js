/* pg-markets.js - Professional Live Market Terminal for PropEdge
   Powered by TradingView Lightweight Charts
   Features:
     - 6 Instruments: XAUUSD, XAGUSD, BTCUSD, ETHUSD, EURUSD, GBPUSD
     - 7 Timeframes: M1, M5, M15, M30, H1, H4, D1
     - Real OHLCV Candlesticks & Volume Histogram
     - Technical Indicators: SMA (20,50,200), EMA (9,21,50), Bollinger Bands (20,2)
     - Separate Synchronized Sub-panels: RSI (14), MACD (12,26,9)
     - Interactive Drawing Tools Canvas Overlay (Trendline, Horizontal Line, Vertical Line, Rectangle, Price Marker)
     - Market Watch Sidebar with Live Price Sync
     - Persistence for Drawings per Instrument
*/
(function (window, $, App) {
  'use strict';

  var curSym = 'BTCUSD';
  var curTf = 'M15';
  var curChartType = 'candlestick';
  var compareSym = '';
  var liveSyncTimer = null;
  var chart = null;
  var rsiChart = null;
  var macdChart = null;
  var atrChart = null;
  var stochChart = null;
  var adxChart = null;
  var secChart = null;
  var secSeries = null;
  var multiChartActive = false;

  // Series references
  var candleSeries = null;
  var compareSeries = null;
  var volumeSeries = null;
  var sma20Series = null;
  var sma50Series = null;
  var sma200Series = null;
  var ema9Series = null;
  var ema21Series = null;
  var ema50Series = null;
  var vwapSeries = null;
  var bollUpperSeries = null;
  var bollMidSeries = null;
  var bollLowerSeries = null;
  var ichimokuTenkan = null;
  var ichimokuKijun = null;
  var ichimokuSpanA = null;
  var ichimokuSpanB = null;
  var supertrendSeries = null;
  var rsiSeries = null;
  var macdLineSeries = null;
  var macdSignalSeries = null;
  var macdHistSeries = null;
  var atrSeries = null;
  var stochKSeries = null;
  var stochDSeries = null;
  var adxSeries = null;
  var activePriceLines = [];

  // Current loaded candle data
  var rawCandles = [];
  var currentMeta = {};

  // Watchlist search & favorites
  var watchQuery = '';
  var watchFavOnly = false;
  var watchFavs = (function () {
    try { return JSON.parse(localStorage.getItem('pe_watchlist_favs') || '[]'); } catch (e) { return []; }
  })();

  // Chart customization config
  var chartCfg = (function () {
    try {
      return Object.assign({ theme: 'auto', showGrid: true, upColor: '#00d084', downColor: '#ef4444', autoScale: true },
        JSON.parse(localStorage.getItem('pe_chart_cfg') || '{}'));
    } catch (e) {
      return { theme: 'auto', showGrid: true, upColor: '#00d084', downColor: '#ef4444', autoScale: true };
    }
  })();

  // Indicators toggle state
  var indicators = {
    vol: true,
    sma20: true,
    sma50: false,
    sma200: false,
    ema9: true,
    ema21: false,
    ema50: false,
    vwap: false,
    boll: false,
    ichimoku: false,
    supertrend: false,
    volProfile: false,
    mktStruct: false,
    rsi: true,
    macd: true,
    atr: false,
    stoch: false,
    adx: false
  };

  // Drawing tools state
  var curTool = 'cursor';
  var drawings = [];
  var activeDrawing = null;
  var isDrawing = false;
  var drawingsLocked = false;
  var drawingsHidden = false;

  // Bar Replay state
  var replay = { active: false, playing: false, index: 30, timer: null, fullCandles: [] };

  /* ------------------------------------------------------------- Math & Indicator Helpers */

  function calcSMA(candles, period) {
    var res = [];
    for (var i = 0; i < candles.length; i++) {
      if (i < period - 1) continue;
      var sum = 0;
      for (var j = 0; j < period; j++) {
        sum += candles[i - j].close;
      }
      res.push({ time: candles[i].time, value: Number((sum / period).toFixed(5)) });
    }
    return res;
  }

  function calcEMA(candles, period) {
    var res = [];
    if (candles.length < period) return res;
    var k = 2 / (period + 1);
    var sum = 0;
    for (var i = 0; i < period; i++) sum += candles[i].close;
    var prevEma = sum / period;
    res.push({ time: candles[period - 1].time, value: Number(prevEma.toFixed(5)) });

    for (var m = period; m < candles.length; m++) {
      var curEma = candles[m].close * k + prevEma * (1 - k);
      res.push({ time: candles[m].time, value: Number(curEma.toFixed(5)) });
      prevEma = curEma;
    }
    return res;
  }

  function calcBollinger(candles, period, stdDevMultiplier) {
    period = period || 20;
    stdDevMultiplier = stdDevMultiplier || 2;
    var upper = [], mid = [], lower = [];

    for (var i = 0; i < candles.length; i++) {
      if (i < period - 1) continue;
      var sum = 0;
      for (var j = 0; j < period; j++) sum += candles[i - j].close;
      var mean = sum / period;

      var varianceSum = 0;
      for (var k = 0; k < period; k++) {
        var diff = candles[i - k].close - mean;
        varianceSum += diff * diff;
      }
      var stdDev = Math.sqrt(varianceSum / period);
      var t = candles[i].time;

      mid.push({ time: t, value: Number(mean.toFixed(5)) });
      upper.push({ time: t, value: Number((mean + stdDevMultiplier * stdDev).toFixed(5)) });
      lower.push({ time: t, value: Number((mean - stdDevMultiplier * stdDev).toFixed(5)) });
    }
    return { upper: upper, mid: mid, lower: lower };
  }

  function calcRSI(candles, period) {
    period = period || 14;
    var res = [];
    if (candles.length <= period) return res;

    var gains = 0, losses = 0;
    for (var i = 1; i <= period; i++) {
      var diff = candles[i].close - candles[i - 1].close;
      if (diff >= 0) gains += diff;
      else losses += Math.abs(diff);
    }
    var avgGain = gains / period;
    var avgLoss = losses / period;
    var rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    var rsi = 100 - (100 / (1 + rs));
    res.push({ time: candles[period].time, value: Number(rsi.toFixed(2)) });

    for (var k = period + 1; k < candles.length; k++) {
      var d = candles[k].close - candles[k - 1].close;
      var gain = d >= 0 ? d : 0;
      var loss = d < 0 ? Math.abs(d) : 0;

      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
      rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      rsi = 100 - (100 / (1 + rs));
      res.push({ time: candles[k].time, value: Number(rsi.toFixed(2)) });
    }
    return res;
  }

  function calcMACD(candles, fastP, slowP, signalP) {
    fastP = fastP || 12;
    slowP = slowP || 26;
    signalP = signalP || 9;

    var fastEMA = calcEMA(candles, fastP);
    var slowEMA = calcEMA(candles, slowP);
    if (!fastEMA.length || !slowEMA.length) return { macd: [], signal: [], hist: [] };

    var fastMap = {};
    fastEMA.forEach(function (pt) { fastMap[pt.time] = pt.value; });

    var macdLine = [];
    slowEMA.forEach(function (pt) {
      if (fastMap[pt.time] != null) {
        macdLine.push({ time: pt.time, close: fastMap[pt.time] - pt.value });
      }
    });

    var signalEMA = calcEMA(macdLine, signalP);
    var signalMap = {};
    signalEMA.forEach(function (pt) { signalMap[pt.time] = pt.value; });

    var lineRes = [], sigRes = [], histRes = [];
    macdLine.forEach(function (pt) {
      lineRes.push({ time: pt.time, value: Number(pt.close.toFixed(5)) });
      if (signalMap[pt.time] != null) {
        var sigVal = signalMap[pt.time];
        sigRes.push({ time: pt.time, value: Number(sigVal.toFixed(5)) });
        var hVal = pt.close - sigVal;
        histRes.push({
          time: pt.time,
          value: Number(hVal.toFixed(5)),
          color: hVal >= 0 ? '#00d084' : '#ef4444'
        });
      }
    });

    return { macd: lineRes, signal: sigRes, hist: histRes };
  }

  function calcHeikinAshi(candles) {
    var res = [];
    var prevHaOpen = null, prevHaClose = null;
    for (var i = 0; i < candles.length; i++) {
      var c = candles[i];
      var haClose = (c.open + c.high + c.low + c.close) / 4;
      var haOpen = prevHaOpen == null ? (c.open + c.close) / 2 : (prevHaOpen + prevHaClose) / 2;
      var haHigh = Math.max(c.high, haOpen, haClose);
      var haLow = Math.min(c.low, haOpen, haClose);
      res.push({ time: c.time, open: haOpen, high: haHigh, low: haLow, close: haClose });
      prevHaOpen = haOpen;
      prevHaClose = haClose;
    }
    return res;
  }

  function calcVWAP(candles) {
    var res = [];
    var cumPV = 0, cumVol = 0, curDay = '';
    for (var i = 0; i < candles.length; i++) {
      var c = candles[i];
      var day = new Date(c.time * 1000).toISOString().slice(0, 10);
      if (day !== curDay) { cumPV = 0; cumVol = 0; curDay = day; }
      var tp = (c.high + c.low + c.close) / 3;
      var v = c.volume || 1;
      cumPV += tp * v;
      cumVol += v;
      res.push({ time: c.time, value: Number((cumPV / (cumVol || 1)).toFixed(5)) });
    }
    return res;
  }

  function calcATR(candles, period) {
    period = period || 14;
    var res = [];
    if (candles.length <= period) return res;
    var trs = [];
    for (var i = 1; i < candles.length; i++) {
      var c = candles[i], p = candles[i - 1];
      var tr = Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
      trs.push({ time: c.time, tr: tr });
    }
    var sum = 0;
    for (var j = 0; j < period; j++) sum += trs[j].tr;
    var atr = sum / period;
    res.push({ time: trs[period - 1].time, value: Number(atr.toFixed(5)) });
    for (var k = period; k < trs.length; k++) {
      atr = (atr * (period - 1) + trs[k].tr) / period;
      res.push({ time: trs[k].time, value: Number(atr.toFixed(5)) });
    }
    return res;
  }

  function midHL(candles, idx, period) {
    var hi = -Infinity, lo = Infinity;
    for (var j = 0; j < period; j++) {
      var c = candles[idx - j];
      if (c.high > hi) hi = c.high;
      if (c.low < lo) lo = c.low;
    }
    return (hi + lo) / 2;
  }

  function calcIchimoku(candles) {
    var tenkan = [], kijun = [], spanA = [], spanB = [];
    for (var i = 0; i < candles.length; i++) {
      var t = candles[i].time;
      var tVal = i >= 8 ? midHL(candles, i, 9) : null;
      var kVal = i >= 25 ? midHL(candles, i, 26) : null;
      var bVal = i >= 51 ? midHL(candles, i, 52) : null;
      if (tVal != null) tenkan.push({ time: t, value: Number(tVal.toFixed(5)) });
      if (kVal != null) kijun.push({ time: t, value: Number(kVal.toFixed(5)) });
      if (tVal != null && kVal != null) spanA.push({ time: t, value: Number(((tVal + kVal) / 2).toFixed(5)) });
      if (bVal != null) spanB.push({ time: t, value: Number(bVal.toFixed(5)) });
    }
    return { tenkan: tenkan, kijun: kijun, spanA: spanA, spanB: spanB };
  }

  function calcSupertrend(candles, period, mult) {
    period = period || 10; mult = mult || 3;
    var atrArr = calcATR(candles, period);
    var atrMap = {};
    atrArr.forEach(function (a) { atrMap[a.time] = a.value; });
    var res = [], upper = 0, lower = 0, dir = 1;
    for (var i = 1; i < candles.length; i++) {
      var c = candles[i], atr = atrMap[c.time];
      if (atr == null) continue;
      var hl2 = (c.high + c.low) / 2;
      var bu = hl2 + mult * atr, bl = hl2 - mult * atr;
      upper = (!upper || bu < upper || candles[i - 1].close > upper) ? bu : upper;
      lower = (!lower || bl > lower || candles[i - 1].close < lower) ? bl : lower;
      dir = c.close > upper ? 1 : (c.close < lower ? -1 : dir);
      res.push({ time: c.time, value: Number((dir === 1 ? lower : upper).toFixed(5)), color: dir === 1 ? '#00d084' : '#ef4444' });
    }
    return res;
  }

  function calcStochastic(candles, kP, dP) {
    kP = kP || 14; dP = dP || 3;
    var kArr = [], dArr = [];
    for (var i = kP - 1; i < candles.length; i++) {
      var hi = -Infinity, lo = Infinity;
      for (var j = 0; j < kP; j++) {
        if (candles[i - j].high > hi) hi = candles[i - j].high;
        if (candles[i - j].low < lo) lo = candles[i - j].low;
      }
      var k = hi === lo ? 50 : ((candles[i].close - lo) / (hi - lo)) * 100;
      kArr.push({ time: candles[i].time, value: Number(k.toFixed(2)) });
    }
    for (var m = dP - 1; m < kArr.length; m++) {
      var s = 0;
      for (var n = 0; n < dP; n++) s += kArr[m - n].value;
      dArr.push({ time: kArr[m].time, value: Number((s / dP).toFixed(2)) });
    }
    return { k: kArr, d: dArr };
  }

  function calcADX(candles, period) {
    period = period || 14;
    var res = [];
    if (candles.length <= period * 2) return res;
    var trs = [], pdms = [], ndms = [];
    for (var i = 1; i < candles.length; i++) {
      var c = candles[i], p = candles[i - 1];
      trs.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
      var up = c.high - p.high, dn = p.low - c.low;
      pdms.push(up > dn && up > 0 ? up : 0);
      ndms.push(dn > up && dn > 0 ? dn : 0);
    }
    var dxArr = [];
    for (var k = period - 1; k < trs.length; k++) {
      var sTr = 0, sP = 0, sN = 0;
      for (var j = 0; j < period; j++) { sTr += trs[k - j]; sP += pdms[k - j]; sN += ndms[k - j]; }
      var pdi = sTr ? (sP / sTr) * 100 : 0;
      var ndi = sTr ? (sN / sTr) * 100 : 0;
      var dx = (pdi + ndi) ? (Math.abs(pdi - ndi) / (pdi + ndi)) * 100 : 0;
      dxArr.push({ time: candles[k + 1].time, dx: dx });
    }
    for (var m = period - 1; m < dxArr.length; m++) {
      var sumDx = 0;
      for (var n = 0; n < period; n++) sumDx += dxArr[m - n].dx;
      res.push({ time: dxArr[m].time, value: Number((sumDx / period).toFixed(2)) });
    }
    return res;
  }

  /* ------------------------------------------------------------- Chart Creation & Theming */

  function getThemeColors() {
    var t = chartCfg.theme === 'auto' ? App.theme() : chartCfg.theme;
    var isMidnight = t === 'midnight';
    var isObsidian = t === 'obsidian';
    var isLight = t === 'light';
    var bg = isMidnight ? '#0b1120' : isObsidian ? '#09090b' : isLight ? '#ffffff' : '#151f32';
    var grid = !chartCfg.showGrid ? 'transparent' : (isLight ? '#f1f5f9' : isMidnight ? '#172554' : '#1f2b40');
    return {
      bg: bg,
      text: isLight ? '#64748b' : '#94a3b8',
      border: isLight ? '#e2e8f0' : '#263449',
      grid: grid,
      crosshair: isLight ? '#94a3b8' : '#64748b',
      up: chartCfg.upColor || '#00d084',
      down: chartCfg.downColor || '#ef4444'
    };
  }

  function createMainSeries(col) {
    if (!chart) return null;
    if (candleSeries) {
      try { chart.removeSeries(candleSeries); } catch (e) {}
      candleSeries = null;
    }
    if (curChartType === 'hollow') {
      candleSeries = chart.addCandlestickSeries({
        upColor: 'transparent', downColor: col.down,
        borderUpColor: col.up, borderDownColor: col.down,
        wickUpColor: col.up, wickDownColor: col.down
      });
    } else if (curChartType === 'bar') {
      candleSeries = chart.addBarSeries({ upColor: col.up, downColor: col.down, thinBars: false });
    } else if (curChartType === 'line') {
      candleSeries = chart.addLineSeries({ color: col.up, lineWidth: 2 });
    } else if (curChartType === 'area') {
      candleSeries = chart.addAreaSeries({
        lineColor: col.up, topColor: 'rgba(0, 208, 132, 0.32)', bottomColor: 'rgba(0, 208, 132, 0.02)', lineWidth: 2
      });
    } else if (curChartType === 'baseline') {
      var baseVal = rawCandles.length ? rawCandles[0].close : 0;
      candleSeries = chart.addBaselineSeries({
        baseValue: { type: 'price', price: baseVal },
        topLineColor: col.up, topFillColor1: 'rgba(0, 208, 132, 0.28)', topFillColor2: 'rgba(0, 208, 132, 0.02)',
        bottomLineColor: col.down, bottomFillColor1: 'rgba(239, 68, 68, 0.02)', bottomFillColor2: 'rgba(239, 68, 68, 0.28)'
      });
    } else {
      candleSeries = chart.addCandlestickSeries({
        upColor: col.up, downColor: col.down,
        borderUpColor: col.up, borderDownColor: col.down,
        wickUpColor: col.up, wickDownColor: col.down
      });
    }
    return candleSeries;
  }

  function initLightweightCharts($p) {
    if (!window.LightweightCharts) {
      console.warn('LightweightCharts library not loaded yet');
      return;
    }

    var col = getThemeColors();
    var $mainTarget = $p.find('#mktLwcContainer');
    var $rsiTarget = $p.find('#mktRsiContainer');
    var $macdTarget = $p.find('#mktMacdContainer');
    var $atrTarget = $p.find('#mktAtrContainer');
    var $stochTarget = $p.find('#mktStochContainer');
    var $adxTarget = $p.find('#mktAdxContainer');

    $mainTarget.empty();
    $rsiTarget.empty();
    $macdTarget.empty();
    $atrTarget.empty();
    $stochTarget.empty();
    $adxTarget.empty();

    // 1. Main Candlestick Chart
    chart = window.LightweightCharts.createChart($mainTarget[0], {
      width: $mainTarget.width() || 800,
      height: 460,
      layout: {
        background: { type: 'solid', color: col.bg },
        textColor: col.text,
        fontSize: 11,
        fontFamily: 'Inter, sans-serif'
      },
      grid: {
        vertLines: { color: col.grid },
        horzLines: { color: col.grid }
      },
      crosshair: {
        mode: window.LightweightCharts.CrosshairMode.Normal,
        vertLine: { color: col.crosshair, width: 1, style: 2 },
        horzLine: { color: col.crosshair, width: 1, style: 2 }
      },
      timeScale: {
        borderColor: col.border,
        timeVisible: true,
        secondsVisible: curTf.indexOf('S') === 0
      },
      leftPriceScale: {
        visible: !!compareSym,
        borderColor: col.border
      },
      rightPriceScale: {
        borderColor: col.border,
        autoScale: chartCfg.autoScale !== false,
        scaleMargins: { top: 0.08, bottom: 0.15 }
      }
    });

    // Volume histogram on main chart
    volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume_scale'
    });
    chart.priceScale('volume_scale').applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 }
    });

    // Primary price series (Candlestick / Hollow / Heikin Ashi / Bar / Line / Area / Baseline)
    candleSeries = null;
    createMainSeries(col);

    // Compare overlay series on left price scale
    compareSeries = chart.addLineSeries({
      color: '#a855f7',
      lineWidth: 2,
      priceScaleId: 'left',
      title: compareSym ? compareSym + ' %' : ''
    });

    // Moving average & VWAP overlays
    sma20Series = chart.addLineSeries({ color: '#eab308', lineWidth: 2, title: 'SMA 20' });
    sma50Series = chart.addLineSeries({ color: '#3b82f6', lineWidth: 2, title: 'SMA 50' });
    sma200Series = chart.addLineSeries({ color: '#a855f7', lineWidth: 2, title: 'SMA 200' });
    ema9Series = chart.addLineSeries({ color: '#06b6d4', lineWidth: 2, title: 'EMA 9' });
    ema21Series = chart.addLineSeries({ color: '#f97316', lineWidth: 2, title: 'EMA 21' });
    ema50Series = chart.addLineSeries({ color: '#ec4899', lineWidth: 2, title: 'EMA 50' });
    vwapSeries = chart.addLineSeries({ color: '#facc15', lineWidth: 2, lineStyle: 1, title: 'VWAP' });
    ichimokuTenkan = chart.addLineSeries({ color: '#06b6d4', lineWidth: 1, title: 'Tenkan' });
    ichimokuKijun = chart.addLineSeries({ color: '#ef4444', lineWidth: 1, title: 'Kijun' });
    ichimokuSpanA = chart.addLineSeries({ color: 'rgba(0,208,132,0.55)', lineWidth: 1, title: 'Senkou A' });
    ichimokuSpanB = chart.addLineSeries({ color: 'rgba(239,68,68,0.55)', lineWidth: 1, title: 'Senkou B' });
    supertrendSeries = chart.addLineSeries({ lineWidth: 2, title: 'Supertrend' });

    bollUpperSeries = chart.addLineSeries({ color: '#38bdf8', lineWidth: 1, lineStyle: 2, title: 'BOLL Upper' });
    bollMidSeries = chart.addLineSeries({ color: '#38bdf8', lineWidth: 1, title: 'BOLL Mid' });
    bollLowerSeries = chart.addLineSeries({ color: '#38bdf8', lineWidth: 1, lineStyle: 2, title: 'BOLL Lower' });

    // 2. RSI (14) Sub-panel Chart
    rsiChart = window.LightweightCharts.createChart($rsiTarget[0], {
      width: $rsiTarget.width() || 800,
      height: 120,
      layout: {
        background: { type: 'solid', color: col.bg },
        textColor: col.text,
        fontSize: 10
      },
      grid: { vertLines: { color: col.grid }, horzLines: { color: col.grid } },
      timeScale: { visible: false, borderColor: col.border },
      rightPriceScale: { borderColor: col.border, scaleMargins: { top: 0.1, bottom: 0.1 } }
    });

    rsiSeries = rsiChart.addLineSeries({ color: '#818cf8', lineWidth: 2, title: 'RSI 14' });
    // Overbought 70 & Oversold 30 horizontal lines
    var rsi70 = rsiChart.addLineSeries({ color: '#ef4444', lineWidth: 1, lineStyle: 2 });
    var rsi30 = rsiChart.addLineSeries({ color: '#00d084', lineWidth: 1, lineStyle: 2 });

    // 3. MACD Sub-panel Chart
    macdChart = window.LightweightCharts.createChart($macdTarget[0], {
      width: $macdTarget.width() || 800,
      height: 130,
      layout: {
        background: { type: 'solid', color: col.bg },
        textColor: col.text,
        fontSize: 10
      },
      grid: { vertLines: { color: col.grid }, horzLines: { color: col.grid } },
      timeScale: { visible: false, borderColor: col.border },
      rightPriceScale: { borderColor: col.border, scaleMargins: { top: 0.1, bottom: 0.1 } }
    });

    macdHistSeries = macdChart.addHistogramSeries({ title: 'Histogram' });
    macdLineSeries = macdChart.addLineSeries({ color: '#3b82f6', lineWidth: 2, title: 'MACD' });
    macdSignalSeries = macdChart.addLineSeries({ color: '#f97316', lineWidth: 2, title: 'Signal' });

    // 4. ATR (14) Sub-panel Chart
    if ($atrTarget.length) {
      atrChart = window.LightweightCharts.createChart($atrTarget[0], {
        width: $atrTarget.width() || 800,
        height: 110,
        layout: { background: { type: 'solid', color: col.bg }, textColor: col.text, fontSize: 10 },
        grid: { vertLines: { color: col.grid }, horzLines: { color: col.grid } },
        timeScale: { visible: false, borderColor: col.border },
        rightPriceScale: { borderColor: col.border, scaleMargins: { top: 0.1, bottom: 0.1 } }
      });
      atrSeries = atrChart.addLineSeries({ color: '#f59e0b', lineWidth: 2, title: 'ATR 14' });
    }

    // 5. Stochastic (14,3,3) Sub-panel Chart
    if ($stochTarget.length) {
      stochChart = window.LightweightCharts.createChart($stochTarget[0], {
        width: $stochTarget.width() || 800,
        height: 110,
        layout: { background: { type: 'solid', color: col.bg }, textColor: col.text, fontSize: 10 },
        grid: { vertLines: { color: col.grid }, horzLines: { color: col.grid } },
        timeScale: { visible: false, borderColor: col.border },
        rightPriceScale: { borderColor: col.border, scaleMargins: { top: 0.1, bottom: 0.1 } }
      });
      stochKSeries = stochChart.addLineSeries({ color: '#3b82f6', lineWidth: 2, title: '%K' });
      stochDSeries = stochChart.addLineSeries({ color: '#f97316', lineWidth: 2, title: '%D' });
    }

    // 6. ADX (14) Sub-panel Chart
    if ($adxTarget.length) {
      adxChart = window.LightweightCharts.createChart($adxTarget[0], {
        width: $adxTarget.width() || 800,
        height: 110,
        layout: { background: { type: 'solid', color: col.bg }, textColor: col.text, fontSize: 10 },
        grid: { vertLines: { color: col.grid }, horzLines: { color: col.grid } },
        timeScale: { visible: false, borderColor: col.border },
        rightPriceScale: { borderColor: col.border, scaleMargins: { top: 0.1, bottom: 0.1 } }
      });
      adxSeries = adxChart.addLineSeries({ color: '#a855f7', lineWidth: 2, title: 'ADX 14' });
    }

    // Synchronize visible time range across main and all sub-panels safely
    function syncSubChartRange(subChart, enabled, range) {
      if (!subChart || !enabled || !range || range.from == null || range.to == null) return;
      try {
        subChart.timeScale().setVisibleRange(range);
      } catch (_) {
        // Sub-chart may not have data populated yet during initial load/switch
      }
    }

    chart.timeScale().subscribeVisibleTimeRangeChange(function (range) {
      if (!range || range.from == null || range.to == null) return;
      syncSubChartRange(rsiChart, indicators.rsi, range);
      syncSubChartRange(macdChart, indicators.macd, range);
      syncSubChartRange(atrChart, indicators.atr, range);
      syncSubChartRange(stochChart, indicators.stoch, range);
      syncSubChartRange(adxChart, indicators.adx, range);
      redrawDrawings();
    });

    // Crosshair tooltips update
    chart.subscribeCrosshairMove(function (param) {
      if (!param || !param.time || !param.seriesData || !param.seriesData.get(candleSeries)) {
        return;
      }
      var c = param.seriesData.get(candleSeries);
      var v = param.seriesData.get(volumeSeries);
      var d = currentMeta.digits != null ? currentMeta.digits : 2;
      var valClose = c.close != null ? c.close : c.value;

      $p.find('#legSym').text(curSym);
      $p.find('#legO').text(c.open != null ? c.open.toFixed(d) : (valClose != null ? valClose.toFixed(d) : '--'));
      $p.find('#legH').text(c.high != null ? c.high.toFixed(d) : '--');
      $p.find('#legL').text(c.low != null ? c.low.toFixed(d) : '--');
      $p.find('#legC').text(valClose != null ? valClose.toFixed(d) : '--');
      $p.find('#legV').text(v && v.value != null ? v.value.toLocaleString() : '--');

      if (compareSeries && compareSym) {
        var cmpPt = param.seriesData.get(compareSeries);
        $p.find('#legCmp').text(cmpPt && cmpPt.value != null ? cmpPt.value.toFixed(2) + '%' : '--');
      }

      if (rsiSeries && rsiChart) {
        var rVal = param.seriesData.get(rsiSeries);
        $p.find('#rsiVal').text(rVal && rVal.value != null ? rVal.value.toFixed(1) : '--');
      }
      if (macdLineSeries && macdChart) {
        var mLine = param.seriesData.get(macdLineSeries);
        var mSig = param.seriesData.get(macdSignalSeries);
        var mHist = param.seriesData.get(macdHistSeries);
        $p.find('#macdVal').text(mLine && mLine.value != null ? mLine.value.toFixed(2) : '--');
        $p.find('#macdSigVal').text(mSig && mSig.value != null ? mSig.value.toFixed(2) : '--');
        $p.find('#macdHistVal').text(mHist && mHist.value != null ? mHist.value.toFixed(2) : '--');
      }
      if (atrSeries && atrChart) {
        var aVal = param.seriesData.get(atrSeries);
        $p.find('#atrVal').text(aVal && aVal.value != null ? aVal.value.toFixed(d) : '--');
      }
    });

    // Auto resize on window or container change
    function doResize() {
      var w = $mainTarget.width();
      if (w > 0) {
        if (chart) chart.applyOptions({ width: w });
        if (rsiChart) rsiChart.applyOptions({ width: w });
        if (macdChart) macdChart.applyOptions({ width: w });
        if (atrChart) atrChart.applyOptions({ width: w });
        if (stochChart) stochChart.applyOptions({ width: w });
        if (adxChart) adxChart.applyOptions({ width: w });
        if (secChart && $('#mktLwcSecondary').width() > 0) secChart.applyOptions({ width: $('#mktLwcSecondary').width() });
        resizeCanvas();
        redrawDrawings();
      }
    }
    $(window).off('resize.mktCharts').on('resize.mktCharts', doResize);
    if (typeof ResizeObserver !== 'undefined' && $mainTarget[0]) {
      var ro = new ResizeObserver(function () { doResize(); });
      ro.observe($mainTarget[0]);
    }

    initDrawingCanvas($p);
  }

  /* ------------------------------------------------------------- Data Loading & Indicator Binding */

  function formatMainSeriesData(candles) {
    if (curChartType === 'heikin_ashi') {
      return calcHeikinAshi(candles);
    }
    if (curChartType === 'line' || curChartType === 'area' || curChartType === 'baseline') {
      return candles.map(function (c) { return { time: c.time, value: c.close }; });
    }
    return candles.map(function (c) {
      return { time: c.time, open: c.open, high: c.high, low: c.low, close: c.close };
    });
  }

  function loadCompareOverlay() {
    if (!compareSeries || !chart) return;
    if (!compareSym || compareSym === curSym) {
      compareSeries.setData([]);
      chart.applyOptions({ leftPriceScale: { visible: false } });
      $('#legCmpWrap').hide();
      return;
    }
    chart.applyOptions({ leftPriceScale: { visible: true } });
    $('#legCmpWrap').show();
    App.api('GET', '/markets/' + compareSym + '/candles?timeframe=' + curTf).then(function (cmpData) {
      var arr = (cmpData && cmpData.candles) || [];
      if (!arr.length) { compareSeries.setData([]); return; }
      var base = arr[0].close || 1;
      compareSeries.applyOptions({ title: compareSym + ' (%)' });
      compareSeries.setData(arr.map(function (c) {
        return { time: c.time, value: Number((((c.close - base) / base) * 100).toFixed(2)) };
      }));
    });
  }

  function applyDataToChart(data) {
    if (!chart || !candleSeries) return;
    currentMeta = data;
    rawCandles = data.candles || [];

    if (!rawCandles.length) return;

    // 1. Primary series (Candlestick / Hollow / Heikin Ashi / Bar / Line / Area / Baseline)
    candleSeries.setData(formatMainSeriesData(rawCandles));

    // 2. Volume series
    if (indicators.vol) {
      var volData = rawCandles.map(function (c) {
        return {
          time: c.time,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(0, 208, 132, 0.45)' : 'rgba(239, 68, 68, 0.45)'
        };
      });
      volumeSeries.setData(volData);
    } else {
      volumeSeries.setData([]);
    }

    // 3. Overlays (SMA, EMA, VWAP, Bollinger)
    sma20Series.setData(indicators.sma20 ? calcSMA(rawCandles, 20) : []);
    sma50Series.setData(indicators.sma50 ? calcSMA(rawCandles, 50) : []);
    sma200Series.setData(indicators.sma200 ? calcSMA(rawCandles, 200) : []);

    ema9Series.setData(indicators.ema9 ? calcEMA(rawCandles, 9) : []);
    ema21Series.setData(indicators.ema21 ? calcEMA(rawCandles, 21) : []);
    ema50Series.setData(indicators.ema50 ? calcEMA(rawCandles, 50) : []);
    if (vwapSeries) vwapSeries.setData(indicators.vwap ? calcVWAP(rawCandles) : []);

    if (ichimokuTenkan) {
      if (indicators.ichimoku) {
        var ich = calcIchimoku(rawCandles);
        ichimokuTenkan.setData(ich.tenkan);
        ichimokuKijun.setData(ich.kijun);
        ichimokuSpanA.setData(ich.spanA);
        ichimokuSpanB.setData(ich.spanB);
      } else {
        ichimokuTenkan.setData([]); ichimokuKijun.setData([]); ichimokuSpanA.setData([]); ichimokuSpanB.setData([]);
      }
    }
    if (supertrendSeries) supertrendSeries.setData(indicators.supertrend ? calcSupertrend(rawCandles, 10, 3) : []);

    if (indicators.boll) {
      var b = calcBollinger(rawCandles, 20, 2);
      bollUpperSeries.setData(b.upper);
      bollMidSeries.setData(b.mid);
      bollLowerSeries.setData(b.lower);
    } else {
      bollUpperSeries.setData([]);
      bollMidSeries.setData([]);
      bollLowerSeries.setData([]);
    }

    // 4. RSI Sub-panel
    var $rsiPanel = $('#mktRsiPanel');
    if (indicators.rsi && rsiChart && rsiSeries) {
      $rsiPanel.removeClass('hidden');
      var rsiData = calcRSI(rawCandles, 14);
      rsiSeries.setData(rsiData);

      // set reference lines 70 & 30
      var ref70 = rawCandles.map(function (c) { return { time: c.time, value: 70 }; });
      var ref30 = rawCandles.map(function (c) { return { time: c.time, value: 30 }; });
      // rsiChart automatically scales to 0-100
      if (rsiData.length) {
        var lastRsi = rsiData[rsiData.length - 1].value;
        $('#rsiVal').text(lastRsi.toFixed(1));
      }
    } else {
      $rsiPanel.addClass('hidden');
    }

    // 5. MACD Sub-panel
    var $macdPanel = $('#mktMacdPanel');
    if (indicators.macd && macdChart && macdHistSeries) {
      $macdPanel.removeClass('hidden');
      var m = calcMACD(rawCandles, 12, 26, 9);
      macdHistSeries.setData(m.hist);
      macdLineSeries.setData(m.macd);
      macdSignalSeries.setData(m.signal);
      if (m.hist.length) {
        var lastH = m.hist[m.hist.length - 1].value;
        var lastL = m.macd[m.macd.length - 1].value;
        var lastS = m.signal[m.signal.length - 1].value;
        $('#macdVal').text(lastL.toFixed(2));
        $('#macdSigVal').text(lastS.toFixed(2));
        $('#macdHistVal').text(lastH.toFixed(2));
      }
    } else {
      $macdPanel.addClass('hidden');
    }

    // 6. ATR Sub-panel
    var $atrPanel = $('#mktAtrPanel');
    if (indicators.atr && atrChart && atrSeries) {
      $atrPanel.removeClass('hidden');
      var atrData = calcATR(rawCandles, 14);
      atrSeries.setData(atrData);
      if (atrData.length) {
        var d = currentMeta.digits != null ? currentMeta.digits : 2;
        $('#atrVal').text(atrData[atrData.length - 1].value.toFixed(d));
      }
    } else {
      $atrPanel.addClass('hidden');
    }

    // 7. Stochastic Sub-panel
    var $stochPanel = $('#mktStochPanel');
    if (indicators.stoch && stochChart && stochKSeries) {
      $stochPanel.removeClass('hidden');
      var st = calcStochastic(rawCandles, 14, 3);
      stochKSeries.setData(st.k);
      stochDSeries.setData(st.d);
      if (st.k.length) $('#stochKVal').text('%K: ' + st.k[st.k.length - 1].value.toFixed(1));
      if (st.d.length) $('#stochDVal').text('%D: ' + st.d[st.d.length - 1].value.toFixed(1));
    } else {
      $stochPanel.addClass('hidden');
    }

    // 8. ADX Sub-panel
    var $adxPanel = $('#mktAdxPanel');
    if (indicators.adx && adxChart && adxSeries) {
      $adxPanel.removeClass('hidden');
      var adxData = calcADX(rawCandles, 14);
      adxSeries.setData(adxData);
      if (adxData.length) $('#adxVal').text(adxData[adxData.length - 1].value.toFixed(1));
    } else {
      $adxPanel.addClass('hidden');
    }

    loadCompareOverlay();
    chart.timeScale().fitContent();
    redrawDrawings();
  }

  function loadSymbolCandles($p) {
    var symbol = curSym;
    var tf = curTf;
    $p.find('#mktSyncText').text('Loading ' + symbol + ' (' + tf + ')...');

    App.api('GET', '/markets/' + symbol + '/candles?timeframe=' + tf).then(function (data) {
      updateTopBar(data);
      applyDataToChart(data);
      $p.find('#mktSyncText').text('Live Active');
    }).fail(function (err) {
      console.error('Error fetching candles:', err);
      $p.find('#mktSyncText').text('Connection error');
    });
  }

  function updateTopBar(meta) {
    var d = meta.digits != null ? meta.digits : 2;
    var curP = Number(meta.current_price) || 0;
    var chg = Number(meta.change) || 0;
    var chgPct = Number(meta.change_pct) || 0;

    $('#mktCurName').text(meta.name || curSym);
    $('#mktCurSym').text(meta.symbol || curSym);
    $('#mktCurCat').text(meta.category || 'Asset');
    $('#mktCurStatus').text(meta.market_status_label || 'Market Open');
    if (meta.is_market_open === false) {
      $('#mktCurStatus').addClass('closed');
    } else {
      $('#mktCurStatus').removeClass('closed');
    }

    var sign = chg >= 0 ? '+' : '';
    $('#mktPrice').text('$' + curP.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
    $('#mktChange')
      .text(sign + chgPct.toFixed(2) + '% (' + sign + '$' + Math.abs(chg).toFixed(d) + ')')
      .removeClass('pf-pos pf-neg')
      .addClass(chg >= 0 ? 'pf-pos' : 'pf-neg');

    $('#mktHigh').text('$' + (meta.high_24h ? meta.high_24h.toLocaleString('en-US', { minimumFractionDigits: d }) : '--'));
    $('#mktLow').text('$' + (meta.low_24h ? meta.low_24h.toLocaleString('en-US', { minimumFractionDigits: d }) : '--'));

    var $source = $('#mktSource');
    $source.text(meta.source_label || 'Market Feed');
    if (meta.source === 'demo_fallback') {
      $source.addClass('demo');
    } else {
      $source.removeClass('demo');
    }

    // Update in-terminal buy/sell action buttons
    $('#mktDockSym').text(curSym);
    var spr = (meta.spread || 1) * Math.pow(10, -d);
    var bid = curP;
    var ask = curP + spr;
    $('#mktBuyPrice').text('$' + ask.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
    $('#mktSellPrice').text('$' + bid.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
  }

  /* ------------------------------------------------------------- Terminal Account & Positions */

  function updateAccountMetrics($p) {
    var acct = App.account();
    if (!acct) {
      $p.find('#mktTermBalance').text('$10,000.00');
      $p.find('#mktTermEquity').text('$10,000.00');
      $p.find('#mktTermFloating').text('+$0.00').removeClass('pf-neg').addClass('pf-pos');
      $p.find('#mktTermUsed').text('$0.00');
      $p.find('#mktTermFree').text('$10,000.00');
      $p.find('#mktTermLev').text('1:100');
      return;
    }
    $p.find('#mktTermBalance').text(App.money(acct.balance));
    $p.find('#mktTermEquity').text(App.money(acct.equity != null ? acct.equity : acct.balance));
    var float = Number(acct.floating) || 0;
    $p.find('#mktTermFloating')
      .text(App.signed(float))
      .removeClass('pf-pos pf-neg')
      .addClass(float >= 0 ? 'pf-pos' : 'pf-neg');
    $p.find('#mktTermUsed').text(App.money(acct.used_margin || 0));
    $p.find('#mktTermFree').text(App.money(acct.free_margin != null ? acct.free_margin : acct.balance));
    $p.find('#mktTermLev').text('1:' + ((acct.rules && acct.rules.leverage) || 100));
  }

  function syncOrderLines(openTrades, pendingOrders) {
    if (!candleSeries) return;
    activePriceLines.forEach(function (pl) {
      try { candleSeries.removePriceLine(pl); } catch (e) {}
    });
    activePriceLines = [];

    (openTrades || []).forEach(function (t) {
      if (t.symbol !== curSym) return;
      activePriceLines.push(candleSeries.createPriceLine({
        price: t.entry, color: t.direction === 'BUY' ? '#00d084' : '#ef4444',
        lineWidth: 1, lineStyle: 0, axisLabelVisible: true,
        title: t.direction + ' ' + t.volume
      }));
      if (t.sl) activePriceLines.push(candleSeries.createPriceLine({ price: t.sl, color: '#ef4444', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: 'SL' }));
      if (t.tp) activePriceLines.push(candleSeries.createPriceLine({ price: t.tp, color: '#00d084', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: 'TP' }));
    });

    (pendingOrders || []).forEach(function (o) {
      if (o.symbol !== curSym || o.status !== 'pending') return;
      activePriceLines.push(candleSeries.createPriceLine({
        price: o.trigger_price, color: '#f59e0b', lineWidth: 1, lineStyle: 3, axisLabelVisible: true,
        title: o.direction + ' ' + o.order_type
      }));
    });
  }

  var cachedOpenTrades = [];
  var cachedPendingOrders = [];

  function loadTerminalPositions($p) {
    var acct = App.account();
    if (!acct) {
      $p.find('#mktPositionsBody').html('<tr><td colspan="7"><div class="pf-empty" style="padding:16px;">Select an active challenge account</div></td></tr>');
      $p.find('#mktPendingBody').html('<tr><td colspan="7"><div class="pf-empty" style="padding:16px;">No pending orders</div></td></tr>');
      $p.find('#mktPosCount').text('0');
      $p.find('#mktPendCount').text('0');
      return;
    }
    App.api('GET', '/accounts/' + acct.id + '/trades?status=open').done(function (list) {
      cachedOpenTrades = list || [];
      $p.find('#mktPosCount').text(cachedOpenTrades.length);
      syncOrderLines(cachedOpenTrades, cachedPendingOrders);
      if (!cachedOpenTrades.length) {
        $p.find('#mktPositionsBody').html('<tr><td colspan="7"><div class="pf-empty" style="padding:16px;">No open positions for this account</div></td></tr>');
        return;
      }
      var rows = cachedOpenTrades.map(function (t) {
        var cls = (t.floating || 0) >= 0 ? 'pf-pos' : 'pf-neg';
        return '<tr data-id="' + t.id + '">' +
          '<td><b>' + t.symbol + '</b></td>' +
          '<td>' + App.badge(t.direction, t.direction === 'BUY' ? 'buy' : 'sell') + '</td>' +
          '<td>' + t.volume + '</td>' +
          '<td>' + App.fmtPrice(t.symbol, t.entry) + '</td>' +
          '<td>' + App.fmtPrice(t.symbol, t.current_price) + '</td>' +
          '<td class="r ' + cls + '"><b>' + App.signed(t.floating) + '</b></td>' +
          '<td><button type="button" class="ui-btn ui-mini pf-danger ui-btn-inline mkt-pos-close" data-id="' + t.id + '">Close</button></td>' +
        '</tr>';
      }).join('');
      $p.find('#mktPositionsBody').html(rows);
    });

    App.api('GET', '/accounts/' + acct.id + '/orders?status=pending').done(function (orders) {
      cachedPendingOrders = orders || [];
      $p.find('#mktPendCount').text(cachedPendingOrders.length);
      syncOrderLines(cachedOpenTrades, cachedPendingOrders);
      if (!cachedPendingOrders.length) {
        $p.find('#mktPendingBody').html('<tr><td colspan="7"><div class="pf-empty" style="padding:16px;">No pending orders</div></td></tr>');
        return;
      }
      var pRows = cachedPendingOrders.map(function (o) {
        return '<tr>' +
          '<td><b>' + o.symbol + '</b></td>' +
          '<td>' + App.badge(o.direction + ' ' + o.order_type, o.direction === 'BUY' ? 'buy' : 'sell') + '</td>' +
          '<td>' + o.volume + '</td>' +
          '<td>' + App.fmtPrice(o.symbol, o.trigger_price) + '</td>' +
          '<td>' + (o.sl || '-') + ' / ' + (o.tp || '-') + '</td>' +
          '<td>' + o.status + '</td>' +
          '<td><button type="button" class="ui-btn ui-mini pf-danger ui-btn-inline mkt-ord-cancel" data-id="' + o.id + '">Cancel</button></td>' +
        '</tr>';
      }).join('');
      $p.find('#mktPendingBody').html(pRows);
    });
  }

  function placeTerminalOrder($p, dir) {
    var acct = App.account();
    if (!acct) {
      App.toast('Please select an active trading account first', 'err');
      return;
    }
    var orderType = $p.find('#mktOrderType').val() || 'MARKET';
    var vol = Number($p.find('#mktOrderVol').val()) || 0.10;
    var sl = $p.find('#mktOrderSl').val() || null;
    var tp = $p.find('#mktOrderTp').val() || null;
    $p.find('#mktOrderMsg').text('');

    if (orderType === 'MARKET') {
      App.api('POST', '/accounts/' + acct.id + '/trades', {
        symbol: curSym, direction: dir, volume: vol, sl: sl, tp: tp
      }).done(function () {
        App.toast(dir + ' order executed on ' + curSym, 'ok');
        $p.find('#mktOrderSl,#mktOrderTp').val('');
        loadTerminalPositions($p);
        App.loadAccounts().then(function () { updateAccountMetrics($p); });
      }).fail(function (err) {
        $p.find('#mktOrderMsg').text(err.message);
        App.toast(err.message, 'err');
      });
    } else {
      var trig = Number($p.find('#mktOrderTrigger').val());
      App.api('POST', '/accounts/' + acct.id + '/orders', {
        symbol: curSym, direction: dir, order_type: orderType, trigger_price: trig, volume: vol, sl: sl, tp: tp
      }).done(function () {
        App.toast(dir + ' ' + orderType + ' order placed on ' + curSym, 'ok');
        $p.find('#mktOrderTrigger,#mktOrderSl,#mktOrderTp').val('');
        loadTerminalPositions($p);
      }).fail(function (err) {
        $p.find('#mktOrderMsg').text(err.message);
        App.toast(err.message, 'err');
      });
    }
  }

  /* ------------------------------------------------------------- Market Watch Sidebar */

  function saveChartCfg() {
    try { localStorage.setItem('pe_chart_cfg', JSON.stringify(chartCfg)); } catch (e) {}
  }

  function saveWatchFavs() {
    try { localStorage.setItem('pe_watchlist_favs', JSON.stringify(watchFavs)); } catch (e) {}
  }

  function renderMarketWatch($p) {
    App.api('GET', '/markets').then(function (list) {
      var $list = $p.find('#mktWatchList');

      var q = watchQuery.trim().toLowerCase();
      var filtered = list.filter(function (inst) {
        if (watchFavOnly && watchFavs.indexOf(inst.symbol) === -1) return false;
        if (!q) return true;
        return inst.symbol.toLowerCase().indexOf(q) !== -1 ||
               inst.name.toLowerCase().indexOf(q) !== -1 ||
               (inst.category || '').toLowerCase().indexOf(q) !== -1;
      });
      $p.find('#mktWatchCount').text(filtered.length + ' Pairs');

      if (!filtered.length) {
        $list.html('<div class="pf-empty" style="padding:14px;font-size:.78rem;">No matching instruments</div>');
        return;
      }

      // Update in-place if the same symbols are already rendered to avoid detaching DOM nodes mid-click
      var existing = $list.children('.mkt-watch-item');
      var sameOrder = existing.length === filtered.length && filtered.every(function (inst, idx) {
        return existing.eq(idx).attr('data-sym') === inst.symbol;
      });

      if (sameOrder) {
        filtered.forEach(function (inst, idx) {
          var $row = existing.eq(idx);
          var isAct = inst.symbol === curSym;
          var isFav = watchFavs.indexOf(inst.symbol) !== -1;
          var d = inst.digits != null ? inst.digits : 2;
          var p = Number(inst.price) || 0;
          var chgPct = Number(inst.change_pct) || 0;
          var sign = chgPct >= 0 ? '+' : '';
          var cls = chgPct >= 0 ? 'pf-pos' : 'pf-neg';

          $row.toggleClass('active', isAct);
          $row.find('.mkt-fav-btn').toggleClass('active', isFav);
          $row.find('.mkt-item-price').text('$' + p.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
          $row.find('.mkt-item-chg').attr('class', 'mkt-item-chg ' + cls).text(sign + chgPct.toFixed(2) + '%');
        });
        return;
      }

      $list.empty();

      filtered.forEach(function (inst) {
        var isAct = inst.symbol === curSym;
        var isFav = watchFavs.indexOf(inst.symbol) !== -1;
        var d = inst.digits != null ? inst.digits : 2;
        var p = Number(inst.price) || 0;
        var chgPct = Number(inst.change_pct) || 0;
        var sign = chgPct >= 0 ? '+' : '';
        var cls = chgPct >= 0 ? 'pf-pos' : 'pf-neg';

        var $row = $('<div class="mkt-watch-item' + (isAct ? ' active' : '') + '" data-sym="' + inst.symbol + '">' +
          '<div class="mkt-item-left">' +
            '<div style="display:flex;align-items:center;">' +
              '<button type="button" class="mkt-fav-btn' + (isFav ? ' active' : '') + '" data-fav="' + inst.symbol + '" title="Toggle Favorite">★</button>' +
              '<span class="mkt-item-sym">' + inst.symbol + '</span>' +
            '</div>' +
            '<span class="mkt-item-name">' + inst.name + '</span>' +
          '</div>' +
          '<div class="mkt-item-right">' +
            '<span class="mkt-item-price">$' + p.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) + '</span>' +
            '<span class="mkt-item-chg ' + cls + '">' + sign + chgPct.toFixed(2) + '%</span>' +
          '</div>' +
        '</div>');

        $row.find('.mkt-fav-btn').on('click', function (e) {
          e.stopPropagation();
          var sym = $(this).data('fav');
          var idx = watchFavs.indexOf(sym);
          if (idx === -1) watchFavs.push(sym);
          else watchFavs.splice(idx, 1);
          saveWatchFavs();
          renderMarketWatch($p);
        });

        $row.on('click', function () {
          if (curSym === inst.symbol) return;
          curSym = inst.symbol;
          $p.find('.mkt-watch-item').removeClass('active');
          $(this).addClass('active');
          loadDrawingsForSymbol();
          loadSymbolCandles($p);
        });

        $list.append($row);
      });
    });
  }

  /* ------------------------------------------------------------- Interactive Drawing Tools Overlay */

  function loadDrawingsForSymbol() {
    try {
      var saved = localStorage.getItem('pe_drawings_' + curSym);
      drawings = saved ? JSON.parse(saved) : [];
    } catch (e) {
      drawings = [];
    }
    redrawDrawings();
  }

  function saveDrawingsForSymbol() {
    try {
      localStorage.setItem('pe_drawings_' + curSym, JSON.stringify(drawings));
    } catch (e) {
      // ignore storage fail
    }
  }

  function resizeCanvas() {
    var canvas = document.getElementById('mktDrawingCanvas');
    if (!canvas) return;
    var $viewport = $('#mktChartViewport');
    canvas.width = $viewport.width() || 800;
    canvas.height = $viewport.height() || 460;
  }

  function drawVolumeProfile(ctx) {
    if (!indicators.volProfile || !rawCandles.length || !candleSeries) return;
    var lo = Infinity, hi = -Infinity;
    rawCandles.forEach(function (c) { if (c.low < lo) lo = c.low; if (c.high > hi) hi = c.high; });
    if (!(hi > lo)) return;
    var bins = 20, step = (hi - lo) / bins, buckets = new Array(bins).fill(0);
    rawCandles.forEach(function (c) {
      var idx = Math.min(bins - 1, Math.max(0, Math.floor((c.close - lo) / step)));
      buckets[idx] += (c.volume || 1);
    });
    var maxV = Math.max.apply(null, buckets) || 1;
    ctx.save();
    for (var i = 0; i < bins; i++) {
      var p1 = lo + i * step, p2 = p1 + step;
      var y1 = candleSeries.priceToCoordinate(p1), y2 = candleSeries.priceToCoordinate(p2);
      if (y1 == null || y2 == null) continue;
      var w = (buckets[i] / maxV) * (ctx.canvas.width * 0.18);
      ctx.fillStyle = buckets[i] === maxV ? 'rgba(245, 158, 11, 0.38)' : 'rgba(59, 130, 246, 0.22)';
      ctx.fillRect(ctx.canvas.width - 70 - w, Math.min(y1, y2), w, Math.max(2, Math.abs(y1 - y2) - 1));
    }
    ctx.restore();
  }

  function drawMarketStructure(ctx, timeScale) {
    if (!indicators.mktStruct || rawCandles.length < 10 || !candleSeries) return;
    ctx.save();
    ctx.font = 'bold 10px Inter, sans-serif';
    var prevHigh = null, prevLow = null;
    for (var i = 2; i < rawCandles.length - 2; i++) {
      var c = rawCandles[i];
      var isSwHigh = c.high > rawCandles[i - 1].high && c.high > rawCandles[i - 2].high && c.high > rawCandles[i + 1].high && c.high > rawCandles[i + 2].high;
      var isSwLow = c.low < rawCandles[i - 1].low && c.low < rawCandles[i - 2].low && c.low < rawCandles[i + 1].low && c.low < rawCandles[i + 2].low;
      var x = timeScale.timeToCoordinate(c.time);
      if (x == null) continue;
      if (isSwHigh) {
        var yh = candleSeries.priceToCoordinate(c.high);
        if (yh != null) {
          var lblH = prevHigh == null ? 'SH' : (c.high > prevHigh ? 'HH' : 'LH');
          ctx.fillStyle = c.high > (prevHigh || 0) ? '#00d084' : '#f59e0b';
          ctx.fillText(lblH, x - 8, yh - 6);
          prevHigh = c.high;
        }
      }
      if (isSwLow) {
        var yl = candleSeries.priceToCoordinate(c.low);
        if (yl != null) {
          var lblL = prevLow == null ? 'SL' : (c.low > prevLow ? 'HL' : 'LL');
          ctx.fillStyle = c.low < (prevLow || Infinity) ? '#ef4444' : '#38bdf8';
          ctx.fillText(lblL, x - 8, yl + 12);
          prevLow = c.low;
        }
      }
      // Fair Value Gap (FVG) detection
      if (i >= 2 && rawCandles[i].low > rawCandles[i - 2].high) {
        var fy1 = candleSeries.priceToCoordinate(rawCandles[i].low), fy2 = candleSeries.priceToCoordinate(rawCandles[i - 2].high);
        if (fy1 != null && fy2 != null) {
          ctx.fillStyle = 'rgba(0, 208, 132, 0.12)';
          ctx.fillRect(x, Math.min(fy1, fy2), 45, Math.abs(fy1 - fy2));
        }
      }
    }
    ctx.restore();
  }

  function redrawDrawings() {
    var canvas = document.getElementById('mktDrawingCanvas');
    if (!canvas || !chart || !candleSeries) return;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    var timeScale = chart.timeScale();
    drawVolumeProfile(ctx);
    drawMarketStructure(ctx, timeScale);

    if (!drawingsHidden) {
      drawings.forEach(function (d) {
        drawSingleShape(ctx, d, timeScale, false);
      });
    }
    if (activeDrawing) {
      drawSingleShape(ctx, activeDrawing, timeScale, true);
    }
  }

  function drawSingleShape(ctx, shape, timeScale, inProgress) {
    ctx.save();
    ctx.lineWidth = inProgress ? 2 : 2;
    ctx.strokeStyle = inProgress ? '#f59e0b' : '#00d084';
    ctx.fillStyle = inProgress ? 'rgba(245, 158, 11, 0.2)' : 'rgba(0, 208, 132, 0.15)';

    if (shape.type === 'hline') {
      var y = candleSeries.priceToCoordinate(shape.price);
      if (y != null) {
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(ctx.canvas.width, y);
        ctx.stroke();

        // Price badge
        ctx.fillStyle = '#00d084';
        ctx.fillRect(ctx.canvas.width - 65, y - 10, 60, 20);
        ctx.fillStyle = '#ffffff';
        ctx.font = '10px Inter, sans-serif';
        ctx.fillText('$' + shape.price.toFixed(currentMeta.digits || 2), ctx.canvas.width - 60, y + 4);
      }
    } else if (shape.type === 'vline') {
      var x = timeScale.timeToCoordinate(shape.time);
      if (x != null) {
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, ctx.canvas.height);
        ctx.stroke();
      }
    } else if (shape.type === 'trendline') {
      var x1 = timeScale.timeToCoordinate(shape.t1);
      var y1 = candleSeries.priceToCoordinate(shape.p1);
      var x2 = timeScale.timeToCoordinate(shape.t2);
      var y2 = candleSeries.priceToCoordinate(shape.p2);

      if (x1 != null && y1 != null && x2 != null && y2 != null) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Control points
        ctx.fillStyle = '#00d084';
        ctx.beginPath(); ctx.arc(x1, y1, 4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x2, y2, 4, 0, Math.PI * 2); ctx.fill();
      }
    } else if (shape.type === 'rect') {
      var rx1 = timeScale.timeToCoordinate(shape.t1);
      var ry1 = candleSeries.priceToCoordinate(shape.p1);
      var rx2 = timeScale.timeToCoordinate(shape.t2);
      var ry2 = candleSeries.priceToCoordinate(shape.p2);

      if (rx1 != null && ry1 != null && rx2 != null && ry2 != null) {
        var minX = Math.min(rx1, rx2), minY = Math.min(ry1, ry2);
        var w = Math.abs(rx1 - rx2), h = Math.abs(ry1 - ry2);
        ctx.fillRect(minX, minY, w, h);
        ctx.strokeRect(minX, minY, w, h);
      }
    } else if (shape.type === 'price') {
      var py = candleSeries.priceToCoordinate(shape.price);
      var px = timeScale.timeToCoordinate(shape.time);
      if (py != null && px != null) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(ctx.canvas.width, py);
        ctx.stroke();

        ctx.fillStyle = '#00d084';
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillRect(ctx.canvas.width - 65, py - 10, 60, 20);
        ctx.fillStyle = '#ffffff';
        ctx.font = '10px Inter, sans-serif';
        ctx.fillText('$' + shape.price.toFixed(currentMeta.digits || 2), ctx.canvas.width - 60, py + 4);
      }
    } else if (shape.type === 'ray' || shape.type === 'extline') {
      var x1r = timeScale.timeToCoordinate(shape.t1), y1r = candleSeries.priceToCoordinate(shape.p1);
      var x2r = timeScale.timeToCoordinate(shape.t2), y2r = candleSeries.priceToCoordinate(shape.p2);
      if (x1r != null && y1r != null && x2r != null && y2r != null) {
        var dx = x2r - x1r, dy = y2r - y1r;
        var len = Math.hypot(dx, dy) || 1;
        var sx = shape.type === 'extline' ? x1r - (dx / len) * 2000 : x1r;
        var sy = shape.type === 'extline' ? y1r - (dy / len) * 2000 : y1r;
        var ex = x2r + (dx / len) * 2000, ey = y2r + (dy / len) * 2000;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      }
    } else if (shape.type === 'channel') {
      var cx1 = timeScale.timeToCoordinate(shape.t1), cy1 = candleSeries.priceToCoordinate(shape.p1);
      var cx2 = timeScale.timeToCoordinate(shape.t2), cy2 = candleSeries.priceToCoordinate(shape.p2);
      if (cx1 != null && cy1 != null && cx2 != null && cy2 != null) {
        var off = 36;
        ctx.beginPath(); ctx.moveTo(cx1, cy1); ctx.lineTo(cx2, cy2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx1, cy1 + off); ctx.lineTo(cx2, cy2 + off); ctx.stroke();
        ctx.fillStyle = 'rgba(0, 208, 132, 0.08)';
        ctx.beginPath(); ctx.moveTo(cx1, cy1); ctx.lineTo(cx2, cy2); ctx.lineTo(cx2, cy2 + off); ctx.lineTo(cx1, cy1 + off); ctx.closePath(); ctx.fill();
      }
    } else if (shape.type === 'fib_ret' || shape.type === 'fib_ext') {
      var fx1 = timeScale.timeToCoordinate(shape.t1), fy1 = candleSeries.priceToCoordinate(shape.p1);
      var fx2 = timeScale.timeToCoordinate(shape.t2), fy2 = candleSeries.priceToCoordinate(shape.p2);
      if (fx1 != null && fy1 != null && fx2 != null && fy2 != null) {
        var lvls = shape.type === 'fib_ret' ? [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] : [0, 0.618, 1, 1.272, 1.618];
        var leftX = Math.min(fx1, fx2), rightX = Math.max(fx1, fx2, leftX + 140);
        ctx.font = '10px Inter, sans-serif';
        lvls.forEach(function (lv) {
          var pLvl = shape.p1 + (shape.p2 - shape.p1) * lv;
          var yLvl = candleSeries.priceToCoordinate(pLvl);
          if (yLvl == null) return;
          ctx.beginPath(); ctx.moveTo(leftX, yLvl); ctx.lineTo(rightX, yLvl); ctx.stroke();
          ctx.fillStyle = '#f59e0b';
          ctx.fillText((lv * 100).toFixed(1) + '% (' + pLvl.toFixed(currentMeta.digits || 2) + ')', leftX + 4, yLvl - 3);
        });
      }
    } else if (shape.type === 'sr_zone') {
      var sx1 = timeScale.timeToCoordinate(shape.t1), sy1 = candleSeries.priceToCoordinate(shape.p1);
      var sy2 = candleSeries.priceToCoordinate(shape.p2);
      if (sx1 != null && sy1 != null && sy2 != null) {
        ctx.fillStyle = 'rgba(59, 130, 246, 0.18)';
        ctx.strokeStyle = '#3b82f6';
        ctx.fillRect(sx1, Math.min(sy1, sy2), ctx.canvas.width - sx1, Math.abs(sy1 - sy2));
        ctx.strokeRect(sx1, Math.min(sy1, sy2), ctx.canvas.width - sx1, Math.abs(sy1 - sy2));
      }
    } else if (shape.type === 'circle') {
      var ox1 = timeScale.timeToCoordinate(shape.t1), oy1 = candleSeries.priceToCoordinate(shape.p1);
      var ox2 = timeScale.timeToCoordinate(shape.t2), oy2 = candleSeries.priceToCoordinate(shape.p2);
      if (ox1 != null && oy1 != null && ox2 != null && oy2 != null) {
        var rad = Math.hypot(ox2 - ox1, oy2 - oy1);
        ctx.beginPath(); ctx.arc(ox1, oy1, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (shape.type === 'triangle') {
      var tx1 = timeScale.timeToCoordinate(shape.t1), ty1 = candleSeries.priceToCoordinate(shape.p1);
      var tx2 = timeScale.timeToCoordinate(shape.t2), ty2 = candleSeries.priceToCoordinate(shape.p2);
      if (tx1 != null && ty1 != null && tx2 != null && ty2 != null) {
        ctx.beginPath(); ctx.moveTo(tx1, ty2); ctx.lineTo((tx1 + tx2) / 2, ty1); ctx.lineTo(tx2, ty2); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    } else if (shape.type === 'arrow') {
      var ax1 = timeScale.timeToCoordinate(shape.t1), ay1 = candleSeries.priceToCoordinate(shape.p1);
      var ax2 = timeScale.timeToCoordinate(shape.t2), ay2 = candleSeries.priceToCoordinate(shape.p2);
      if (ax1 != null && ay1 != null && ax2 != null && ay2 != null) {
        var ang = Math.atan2(ay2 - ay1, ax2 - ax1);
        ctx.beginPath(); ctx.moveTo(ax1, ay1); ctx.lineTo(ax2, ay2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ax2, ay2);
        ctx.lineTo(ax2 - 10 * Math.cos(ang - Math.PI / 6), ay2 - 10 * Math.sin(ang - Math.PI / 6));
        ctx.lineTo(ax2 - 10 * Math.cos(ang + Math.PI / 6), ay2 - 10 * Math.sin(ang + Math.PI / 6));
        ctx.closePath(); ctx.fillStyle = ctx.strokeStyle; ctx.fill();
      }
    } else if (shape.type === 'brush' && shape.points && shape.points.length > 1) {
      ctx.beginPath();
      shape.points.forEach(function (pt, idx) {
        var bx = timeScale.timeToCoordinate(pt.t), by = candleSeries.priceToCoordinate(pt.p);
        if (bx != null && by != null) {
          if (idx === 0) ctx.moveTo(bx, by); else ctx.lineTo(bx, by);
        }
      });
      ctx.stroke();
    } else if (shape.type === 'long_pos' || shape.type === 'short_pos') {
      var px1 = timeScale.timeToCoordinate(shape.t1), py1 = candleSeries.priceToCoordinate(shape.p1);
      var px2 = timeScale.timeToCoordinate(shape.t2), py2 = candleSeries.priceToCoordinate(shape.p2);
      if (px1 != null && py1 != null && px2 != null && py2 != null) {
        var w = Math.max(80, Math.abs(px2 - px1));
        var isLong = shape.type === 'long_pos';
        var tpH = Math.abs(py2 - py1) || 40;
        var slH = Math.round(tpH * 0.5);
        ctx.fillStyle = 'rgba(0, 208, 132, 0.22)';
        ctx.fillRect(px1, isLong ? py1 - tpH : py1, w, tpH);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.fillRect(px1, isLong ? py1 : py1 - slH, w, slH);
        ctx.strokeStyle = '#94a3b8';
        ctx.beginPath(); ctx.moveTo(px1, py1); ctx.lineTo(px1 + w, py1); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 10px Inter, sans-serif';
        ctx.fillText((isLong ? 'LONG' : 'SHORT') + ' R:R 1:2.0', px1 + 6, py1 - 4);
      }
    } else if (shape.type === 'measure') {
      var mx1 = timeScale.timeToCoordinate(shape.t1), my1 = candleSeries.priceToCoordinate(shape.p1);
      var mx2 = timeScale.timeToCoordinate(shape.t2), my2 = candleSeries.priceToCoordinate(shape.p2);
      if (mx1 != null && my1 != null && mx2 != null && my2 != null) {
        ctx.fillStyle = 'rgba(59, 130, 246, 0.16)';
        ctx.strokeStyle = '#3b82f6';
        ctx.fillRect(Math.min(mx1, mx2), Math.min(my1, my2), Math.abs(mx2 - mx1), Math.abs(my2 - my1));
        ctx.strokeRect(Math.min(mx1, mx2), Math.min(my1, my2), Math.abs(mx2 - mx1), Math.abs(my2 - my1));
        var dp = shape.p2 - shape.p1;
        var pct = shape.p1 ? (dp / shape.p1) * 100 : 0;
        ctx.fillStyle = '#fff'; ctx.font = 'bold 10px Inter, sans-serif';
        ctx.fillText((dp >= 0 ? '+' : '') + dp.toFixed(currentMeta.digits || 2) + ' (' + pct.toFixed(2) + '%)', Math.min(mx1, mx2) + 6, Math.min(my1, my2) + 14);
      }
    }

    ctx.restore();
  }

  var TWO_PT_TOOLS = ['trendline', 'rect', 'ray', 'extline', 'channel', 'fib_ret', 'fib_ext', 'sr_zone', 'circle', 'triangle', 'arrow', 'long_pos', 'short_pos', 'measure'];

  function initDrawingCanvas($p) {
    var canvas = document.getElementById('mktDrawingCanvas');
    if (!canvas) return;
    resizeCanvas();

    var $canvas = $(canvas);

    $canvas.on('mousedown touchstart', function (e) {
      if (curTool === 'cursor' || drawingsLocked || !chart || !candleSeries) return;
      var rect = canvas.getBoundingClientRect();
      var clientX = e.clientX || (e.originalEvent.touches && e.originalEvent.touches[0].clientX);
      var clientY = e.clientY || (e.originalEvent.touches && e.originalEvent.touches[0].clientY);
      var x = clientX - rect.left;
      var y = clientY - rect.top;

      var t = chart.timeScale().coordinateToTime(x);
      var p = candleSeries.coordinateToPrice(y);
      if (t == null || p == null) return;

      isDrawing = true;

      if (curTool === 'hline') {
        drawings.push({ type: 'hline', price: p });
        saveDrawingsForSymbol();
        isDrawing = false;
        redrawDrawings();
      } else if (curTool === 'vline') {
        drawings.push({ type: 'vline', time: t });
        saveDrawingsForSymbol();
        isDrawing = false;
        redrawDrawings();
      } else if (curTool === 'price') {
        drawings.push({ type: 'price', time: t, price: p });
        saveDrawingsForSymbol();
        isDrawing = false;
        redrawDrawings();
      } else if (curTool === 'brush') {
        activeDrawing = { type: 'brush', points: [{ t: t, p: p }] };
      } else if (TWO_PT_TOOLS.indexOf(curTool) !== -1) {
        activeDrawing = { type: curTool, t1: t, p1: p, t2: t, p2: p };
      }
    });

    $canvas.on('mousemove touchmove', function (e) {
      if (!isDrawing || !activeDrawing || !chart || !candleSeries) return;
      var rect = canvas.getBoundingClientRect();
      var clientX = e.clientX || (e.originalEvent.touches && e.originalEvent.touches[0].clientX);
      var clientY = e.clientY || (e.originalEvent.touches && e.originalEvent.touches[0].clientY);
      var x = clientX - rect.left;
      var y = clientY - rect.top;

      var t = chart.timeScale().coordinateToTime(x);
      var p = candleSeries.coordinateToPrice(y);
      if (t != null && p != null) {
        if (activeDrawing.type === 'brush') {
          activeDrawing.points.push({ t: t, p: p });
        } else {
          activeDrawing.t2 = t;
          activeDrawing.p2 = p;
        }
        redrawDrawings();
      }
    });

    $canvas.on('mouseup touchend', function () {
      if (isDrawing && activeDrawing) {
        drawings.push(activeDrawing);
        saveDrawingsForSymbol();
        activeDrawing = null;
        isDrawing = false;
        redrawDrawings();
      }
    });
  }

  /* ------------------------------------------------------------- Page Controller Registration */

  App.page('markets', {
    init: function ($p) {
      // 1. Timeframe selection buttons & More TF dropdown
      $p.on('click', '#mktTfGroup .mkt-tb-btn', function (e) {
        e.preventDefault();
        $p.find('#mktTfGroup .mkt-tb-btn').removeClass('active');
        $(this).addClass('active');
        $p.find('#mktTfMore').val('');
        curTf = $(this).data('tf');
        if (chart) chart.applyOptions({ timeScale: { secondsVisible: curTf.indexOf('S') === 0 } });
        loadSymbolCandles($p);
      });

      $p.on('change', '#mktTfMore', function () {
        var val = $(this).val();
        if (!val) return;
        $p.find('#mktTfGroup .mkt-tb-btn').removeClass('active');
        curTf = val;
        if (chart) chart.applyOptions({ timeScale: { secondsVisible: curTf.indexOf('S') === 0 } });
        loadSymbolCandles($p);
      });

      // 1b. Chart Type & Symbol Compare
      $p.on('change', '#mktChartType', function () {
        curChartType = $(this).val() || 'candlestick';
        createMainSeries(getThemeColors());
        if (currentMeta.candles) applyDataToChart(currentMeta);
      });

      $p.on('change', '#mktCompareSel', function () {
        compareSym = $(this).val() || '';
        loadCompareOverlay();
      });

      // 1c. Market Watch Search & Favorites Filter
      $p.on('input', '#mktWatchSearch', function () {
        watchQuery = $(this).val() || '';
        renderMarketWatch($p);
      });

      $p.on('click', '#mktWatchFavOnly', function (e) {
        e.preventDefault();
        watchFavOnly = !watchFavOnly;
        $(this).toggleClass('active', watchFavOnly);
        renderMarketWatch($p);
      });

      // 2. Indicators Dropdown Menu Toggle
      $p.on('click', '#btnIndicatorMenu', function (e) {
        e.preventDefault();
        e.stopPropagation();
        $p.find('#mktThemeMenu').removeClass('show');
        $p.find('#mktIndMenu').toggleClass('show');
      });

      $p.on('click', '#btnChartTheme', function (e) {
        e.preventDefault();
        e.stopPropagation();
        $p.find('#mktIndMenu,#mktAlertsMenu,#mktTemplatesMenu').removeClass('show');
        $p.find('#mktThemeMenu').toggleClass('show');
      });

      $p.on('click', '#btnAlertsMenu', function (e) {
        e.preventDefault();
        e.stopPropagation();
        $p.find('#mktIndMenu,#mktThemeMenu,#mktTemplatesMenu').removeClass('show');
        $p.find('#mktAlertsMenu').toggleClass('show');
        renderAlertsList($p);
      });

      $p.on('click', '#btnTemplatesMenu', function (e) {
        e.preventDefault();
        e.stopPropagation();
        $p.find('#mktIndMenu,#mktThemeMenu,#mktAlertsMenu').removeClass('show');
        $p.find('#mktTemplatesMenu').toggleClass('show');
        renderTemplatesList($p);
      });

      $(document).on('click', function () {
        $('#mktIndMenu, #mktThemeMenu, #mktAlertsMenu, #mktTemplatesMenu').removeClass('show');
      });

      $p.find('#mktIndMenu, #mktThemeMenu, #mktAlertsMenu, #mktTemplatesMenu').on('click', function (e) {
        e.stopPropagation();
      });

      // 3. Indicator Checkboxes Change Handlers
      $p.on('change', '#mktIndMenu input[type="checkbox"]', function () {
        indicators.vol = $('#indVol').is(':checked');
        indicators.sma20 = $('#indSma20').is(':checked');
        indicators.sma50 = $('#indSma50').is(':checked');
        indicators.sma200 = $('#indSma200').is(':checked');
        indicators.ema9 = $('#indEma9').is(':checked');
        indicators.ema21 = $('#indEma21').is(':checked');
        indicators.ema50 = $('#indEma50').is(':checked');
        indicators.vwap = $('#indVwap').is(':checked');
        indicators.boll = $('#indBoll').is(':checked');
        indicators.ichimoku = $('#indIchimoku').is(':checked');
        indicators.supertrend = $('#indSupertrend').is(':checked');
        indicators.volProfile = $('#indVolProfile').is(':checked');
        indicators.mktStruct = $('#indMktStruct').is(':checked');
        indicators.rsi = $('#indRsi').is(':checked');
        indicators.macd = $('#indMacd').is(':checked');
        indicators.atr = $('#indAtr').is(':checked');
        indicators.stoch = $('#indStoch').is(':checked');
        indicators.adx = $('#indAdx').is(':checked');

        var count = 0;
        Object.keys(indicators).forEach(function (k) { if (indicators[k]) count++; });
        $('#mktIndCount').text(count);

        if (currentMeta.candles) {
          applyDataToChart(currentMeta);
        }
      });

      // 3b. Chart Appearance & Navigation Controls
      $p.on('change', '#cfgChartTheme, #cfgShowGrid, #cfgUpColor, #cfgDownColor', function () {
        chartCfg.theme = $p.find('#cfgChartTheme').val() || 'auto';
        chartCfg.showGrid = $p.find('#cfgShowGrid').is(':checked');
        chartCfg.upColor = $p.find('#cfgUpColor').val() || '#00d084';
        chartCfg.downColor = $p.find('#cfgDownColor').val() || '#ef4444';
        saveChartCfg();
        initLightweightCharts($p);
        if (currentMeta.candles) applyDataToChart(currentMeta);
      });

      $p.on('click', '#btnAutoScale', function (e) {
        e.preventDefault();
        chartCfg.autoScale = !chartCfg.autoScale;
        saveChartCfg();
        $(this).toggleClass('active', chartCfg.autoScale);
        if (chart) chart.priceScale('right').applyOptions({ autoScale: chartCfg.autoScale });
      });

      $p.on('click', '#btnResetChart', function (e) {
        e.preventDefault();
        chartCfg.autoScale = true;
        saveChartCfg();
        $p.find('#btnAutoScale').addClass('active');
        if (chart) {
          chart.priceScale('right').applyOptions({ autoScale: true });
          chart.timeScale().fitContent();
        }
        redrawDrawings();
      });

      // 4. Drawing Tools Selection
      $p.on('click', '#mktDrawGroup .mkt-tb-btn[data-tool]', function (e) {
        e.preventDefault();
        $p.find('#mktDrawGroup .mkt-tb-btn[data-tool]').removeClass('active');
        $(this).addClass('active');
        $p.find('#mktDrawMore').val('');
        curTool = $(this).data('tool');
        $p.find('#mktDrawingCanvas').toggleClass('active', curTool !== 'cursor');
      });

      $p.on('change', '#mktDrawMore', function () {
        var val = $(this).val();
        if (!val) return;
        $p.find('#mktDrawGroup .mkt-tb-btn[data-tool]').removeClass('active');
        curTool = val;
        $p.find('#mktDrawingCanvas').addClass('active');
      });

      $p.on('click', '#btnLockDrawings', function (e) {
        e.preventDefault();
        drawingsLocked = !drawingsLocked;
        $(this).toggleClass('active', drawingsLocked).text(drawingsLocked ? '🔒' : '🔓');
      });

      $p.on('click', '#btnHideDrawings', function (e) {
        e.preventDefault();
        drawingsHidden = !drawingsHidden;
        $(this).toggleClass('active', drawingsHidden);
        redrawDrawings();
      });

      $p.on('click', '#btnDupDrawing', function (e) {
        e.preventDefault();
        if (!drawings.length) return;
        var copy = JSON.parse(JSON.stringify(drawings[drawings.length - 1]));
        if (copy.price != null) copy.price += (copy.price * 0.002);
        if (copy.p1 != null) { copy.p1 += (copy.p1 * 0.002); copy.p2 += (copy.p2 * 0.002); }
        drawings.push(copy);
        saveDrawingsForSymbol();
        redrawDrawings();
      });

      // 4b. Price Alerts, Chart Templates, Bar Replay, Multi-Chart, Export
      function renderAlertsList($pg) {
        App.api('GET', '/alerts').done(function (list) {
          var $box = $pg.find('#mktAlertsList');
          if (!list.length) { $box.html('<div style="color:var(--muted);">No price alerts</div>'); return; }
          $box.html(list.slice(0, 10).map(function (a) {
            return '<div style="display:flex;justify-content:space-between;align-items:center;padding:3px 0;border-bottom:1px solid var(--border);">' +
              '<span><b>' + a.symbol + '</b> ' + a.condition + ' ' + a.target_price + ' (' + a.status + ')</span>' +
              '<button type="button" class="mkt-tb-btn mkt-del-alert" data-id="' + a.id + '" style="padding:1px 5px;">×</button>' +
            '</div>';
          }).join(''));
        });
      }

      $p.on('click', '#btnAddAlert', function (e) {
        e.preventDefault();
        var price = Number($p.find('#alertPrice').val());
        var cond = $p.find('#alertCond').val();
        if (!(price > 0)) { App.toast('Enter a valid alert price', 'err'); return; }
        App.api('POST', '/alerts', { symbol: curSym, target_price: price, condition: cond }).done(function () {
          App.toast('Price alert created for ' + curSym, 'ok');
          $p.find('#alertPrice').val('');
          renderAlertsList($p);
        }).fail(App.fail);
      });

      $p.on('click', '.mkt-del-alert', function (e) {
        e.preventDefault();
        App.api('DELETE', '/alerts/' + $(this).data('id')).done(function () { renderAlertsList($p); });
      });

      function renderTemplatesList($pg) {
        var tpls = [];
        try { tpls = JSON.parse(localStorage.getItem('pe_chart_templates') || '[]'); } catch (e) {}
        var $box = $pg.find('#mktTemplatesList');
        if (!tpls.length) { $box.html('<div style="color:var(--muted);">No saved templates</div>'); return; }
        $box.html(tpls.map(function (t, idx) {
          return '<div style="display:flex;justify-content:space-between;align-items:center;padding:3px 0;">' +
            '<a href="#" class="mkt-load-tpl" data-idx="' + idx + '">' + t.name + '</a>' +
            '<button type="button" class="mkt-tb-btn mkt-del-tpl" data-idx="' + idx + '" style="padding:1px 5px;">×</button>' +
          '</div>';
        }).join(''));
      }

      $p.on('click', '#btnSaveTemplate', function (e) {
        e.preventDefault();
        var name = ($p.find('#tplName').val() || '').trim();
        if (!name) return;
        var tpls = [];
        try { tpls = JSON.parse(localStorage.getItem('pe_chart_templates') || '[]'); } catch (ex) {}
        tpls.push({ name: name, chartType: curChartType, indicators: Object.assign({}, indicators), cfg: Object.assign({}, chartCfg) });
        localStorage.setItem('pe_chart_templates', JSON.stringify(tpls));
        $p.find('#tplName').val('');
        renderTemplatesList($p);
        App.toast('Template "' + name + '" saved', 'ok');
      });

      $p.on('click', '.mkt-load-tpl', function (e) {
        e.preventDefault();
        var tpls = JSON.parse(localStorage.getItem('pe_chart_templates') || '[]');
        var tpl = tpls[$(this).data('idx')];
        if (!tpl) return;
        curChartType = tpl.chartType || 'candlestick';
        $p.find('#mktChartType').val(curChartType);
        indicators = Object.assign(indicators, tpl.indicators || {});
        chartCfg = Object.assign(chartCfg, tpl.cfg || {});
        saveChartCfg();
        initLightweightCharts($p);
        if (currentMeta.candles) applyDataToChart(currentMeta);
        App.toast('Loaded template "' + tpl.name + '"', 'ok');
      });

      $p.on('click', '.mkt-del-tpl', function (e) {
        e.preventDefault();
        var tpls = JSON.parse(localStorage.getItem('pe_chart_templates') || '[]');
        tpls.splice($(this).data('idx'), 1);
        localStorage.setItem('pe_chart_templates', JSON.stringify(tpls));
        renderTemplatesList($p);
      });

      // Bar Replay
      function renderReplaySlice() {
        if (!replay.active || !replay.fullCandles.length) return;
        var slice = replay.fullCandles.slice(0, replay.index);
        applyDataToChart(Object.assign({}, currentMeta, { candles: slice }));
        $p.find('#replayProgress').text(replay.index + ' / ' + replay.fullCandles.length);
      }

      $p.on('click', '#btnReplayToggle', function (e) {
        e.preventDefault();
        if (!rawCandles.length) return;
        replay.active = !replay.active;
        $(this).toggleClass('active', replay.active);
        $p.find('#mktReplayBar').toggleClass('hidden', !replay.active);
        if (replay.active) {
          replay.fullCandles = rawCandles.slice();
          replay.index = Math.min(30, replay.fullCandles.length);
          renderReplaySlice();
        } else {
          clearInterval(replay.timer); replay.playing = false;
          if (replay.fullCandles.length) applyDataToChart(Object.assign({}, currentMeta, { candles: replay.fullCandles }));
        }
      });

      $p.on('click', '#btnReplayStep', function (e) {
        e.preventDefault();
        if (!replay.active) return;
        if (replay.index < replay.fullCandles.length) { replay.index++; renderReplaySlice(); }
      });

      $p.on('click', '#btnReplayPlay', function (e) {
        e.preventDefault();
        if (!replay.active) return;
        replay.playing = !replay.playing;
        $(this).text(replay.playing ? 'Pause' : 'Play');
        clearInterval(replay.timer);
        if (replay.playing) {
          var ms = Number($p.find('#replaySpeed').val()) || 800;
          replay.timer = setInterval(function () {
            if (replay.index >= replay.fullCandles.length) {
              clearInterval(replay.timer); replay.playing = false; $p.find('#btnReplayPlay').text('Play'); return;
            }
            replay.index++;
            renderReplaySlice();
          }, ms);
        }
      });

      $p.on('click', '#btnReplayExit', function (e) {
        e.preventDefault();
        $p.find('#btnReplayToggle').trigger('click');
      });

      // Multi-chart 1x2 Split
      function loadSecondaryChart() {
        if (!multiChartActive || !window.LightweightCharts) return;
        var sym2 = $p.find('#mktSecSym').val() || 'ETHUSD';
        var $secEl = $p.find('#mktLwcSecondary');
        if (!secChart) {
          var col = getThemeColors();
          secChart = window.LightweightCharts.createChart($secEl[0], {
            width: $secEl.width() || 400, height: 460,
            layout: { background: { type: 'solid', color: col.bg }, textColor: col.text, fontSize: 11 },
            grid: { vertLines: { color: col.grid }, horzLines: { color: col.grid } },
            timeScale: { borderColor: col.border, timeVisible: true },
            rightPriceScale: { borderColor: col.border }
          });
          secSeries = secChart.addCandlestickSeries({ upColor: col.up, downColor: col.down, borderUpColor: col.up, borderDownColor: col.down, wickUpColor: col.up, wickDownColor: col.down });
        }
        App.api('GET', '/markets/' + sym2 + '/candles?timeframe=' + curTf).done(function (d2) {
          if (secSeries && d2.candles) secSeries.setData(d2.candles);
          if (secChart) secChart.timeScale().fitContent();
          $p.find('#mktSecPrice').text('$' + Number(d2.current_price || 0).toLocaleString());
        });
      }

      $p.on('click', '#btnMultiChart', function (e) {
        e.preventDefault();
        multiChartActive = !multiChartActive;
        $(this).toggleClass('active', multiChartActive);
        $p.find('#mktSecViewport').toggleClass('hidden', !multiChartActive);
        setTimeout(function () {
          $(window).trigger('resize.mktCharts');
          if (multiChartActive) loadSecondaryChart();
        }, 50);
      });

      $p.on('change', '#mktSecSym', function () { loadSecondaryChart(); });

      // Export CSV & PNG
      $p.on('click', '#btnExportCsv', function (e) {
        e.preventDefault();
        if (!rawCandles.length) return;
        var rows = ['time,open,high,low,close,volume'].concat(rawCandles.map(function (c) {
          return [new Date(c.time * 1000).toISOString(), c.open, c.high, c.low, c.close, c.volume || 0].join(',');
        }));
        var blob = new Blob([rows.join('\n')], { type: 'text/csv' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a'); a.href = url; a.download = curSym + '_' + curTf + '.csv'; a.click();
        URL.revokeObjectURL(url);
      });

      $p.on('click', '#btnExportPng', function (e) {
        e.preventDefault();
        if (!chart || !chart.takeScreenshot) { App.toast('Screenshot not supported', 'err'); return; }
        var shot = chart.takeScreenshot();
        var a = document.createElement('a'); a.href = shot.toDataURL('image/png'); a.download = curSym + '_' + curTf + '.png'; a.click();
      });

      // Order Type & Pending Orders Tabs
      $p.on('change', '#mktOrderType', function () {
        var isMarket = $(this).val() === 'MARKET';
        $p.find('#mktOrderTriggerWrap').toggleClass('hidden', isMarket);
      });

      $p.on('click', '#tabOpenPos', function (e) {
        e.preventDefault();
        $p.find('#tabOpenPos').addClass('active'); $p.find('#tabPendOrd').removeClass('active');
        $p.find('#mktOpenPosWrap').removeClass('hidden'); $p.find('#mktPendOrdWrap').addClass('hidden');
      });

      $p.on('click', '#tabPendOrd', function (e) {
        e.preventDefault();
        $p.find('#tabPendOrd').addClass('active'); $p.find('#tabOpenPos').removeClass('active');
        $p.find('#mktPendOrdWrap').removeClass('hidden'); $p.find('#mktOpenPosWrap').addClass('hidden');
      });

      $p.on('click', '.mkt-ord-cancel', function (e) {
        e.preventDefault();
        var id = $(this).data('id');
        App.api('DELETE', '/orders/' + id).done(function () {
          App.toast('Pending order #' + id + ' cancelled', 'ok');
          loadTerminalPositions($p);
        }).fail(App.fail);
      });

      // 5. Delete last drawing button
      $p.on('click', '#btnDelDrawing', function (e) {
        e.preventDefault();
        if (drawings.length > 0) {
          drawings.pop();
          saveDrawingsForSymbol();
          redrawDrawings();
        }
      });

      // 6. Clear all drawings button
      $p.on('click', '#btnClearDrawings', function (e) {
        e.preventDefault();
        drawings = [];
        saveDrawingsForSymbol();
        redrawDrawings();
      });

      // 7. Fit Chart Button
      $p.on('click', '#btnFitChart', function (e) {
        e.preventDefault();
        if (chart) chart.timeScale().fitContent();
        redrawDrawings();
      });

      // 8. In-Terminal Buy & Sell Actions
      $p.on('click', '#mktBtnBuy', function (e) {
        e.preventDefault();
        placeTerminalOrder($p, 'BUY');
      });
      $p.on('click', '#mktBtnSell', function (e) {
        e.preventDefault();
        placeTerminalOrder($p, 'SELL');
      });

      // 9. Close Position Action
      $p.on('click', '.mkt-pos-close', function (e) {
        e.preventDefault();
        var id = $(this).data('id');
        App.api('POST', '/trades/' + id + '/close').done(function () {
          App.toast('Position #' + id + ' closed', 'ok');
          loadTerminalPositions($p);
          App.loadAccounts().then(function () { updateAccountMetrics($p); });
        }).fail(App.fail);
      });

      // 10. Theme change listener
      $(document).on('pf:theme', function () {
        if ($('#markets').hasClass('ui-page-active')) {
          initLightweightCharts($('#markets'));
          if (currentMeta.candles) {
            applyDataToChart(currentMeta);
          }
        }
      });
    },

    show: function ($p) {
      $p.find('#cfgChartTheme').val(chartCfg.theme || 'auto');
      $p.find('#cfgShowGrid').prop('checked', chartCfg.showGrid !== false);
      $p.find('#cfgUpColor').val(chartCfg.upColor || '#00d084');
      $p.find('#cfgDownColor').val(chartCfg.downColor || '#ef4444');
      $p.find('#btnAutoScale').toggleClass('active', chartCfg.autoScale !== false);

      loadDrawingsForSymbol();
      initLightweightCharts($p);
      loadSymbolCandles($p);
      renderMarketWatch($p);

      // Initialize terminal account bar and positions
      App.acctBar($p, function () {
        updateAccountMetrics($p);
        loadTerminalPositions($p);
      }).then(function () {
        updateAccountMetrics($p);
        loadTerminalPositions($p);
      });

      // Start WebSocket real-time price feed with automatic reconnect
      var wsConn = null;
      var wsReconnectTimer = null;
      function connectMarketWS() {
        if (!$('#markets').hasClass('ui-page-active') || !window.WebSocket) return;
        var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        var tok = '';
        try { tok = localStorage.getItem('pe_token') || ''; } catch (e) {}
        var url = proto + '//' + location.host + '/ws' + (tok ? '?token=' + encodeURIComponent(tok) : '');
        try { wsConn = new WebSocket(url); } catch (e) { return; }
        wsConn.onopen = function () { $p.find('#mktSyncText').text('WS Live'); };
        wsConn.onmessage = function (ev) {
          try {
            var msg = JSON.parse(ev.data);
            if ((msg.type === 'prices' || msg.type === 'welcome') && msg.prices && msg.prices[curSym]) {
              var pInfo = msg.prices[curSym];
              var d = currentMeta.digits != null ? currentMeta.digits : (pInfo.digits || 2);
              if (pInfo.bid != null && pInfo.ask != null) {
                $p.find('#mktBuyPrice').text('$' + Number(pInfo.ask).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
                $p.find('#mktSellPrice').text('$' + Number(pInfo.bid).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
              }
              $p.find('#mktSyncText').text(pInfo.stale ? 'Stale Feed' : (pInfo.source === 'live' ? 'WS Live' : 'WS Sim'));
            }
          } catch (ex) {}
        };
        wsConn.onclose = function () {
          wsConn = null;
          if ($('#markets').hasClass('ui-page-active')) {
            $p.find('#mktSyncText').text('Reconnecting...');
            wsReconnectTimer = setTimeout(connectMarketWS, 3000);
          }
        };
      }
      connectMarketWS();
      $p.data('wsCleanup', function () {
        clearTimeout(wsReconnectTimer);
        if (wsConn) { try { wsConn.close(); } catch (e) {} wsConn = null; }
      });

      // Start live synchronization polling every 3 seconds (candles + account + positions)
      clearInterval(liveSyncTimer);
      liveSyncTimer = setInterval(function () {
        if (!$('#markets').hasClass('ui-page-active')) return;
        renderMarketWatch($p);
        updateAccountMetrics($p);
        loadTerminalPositions($p);

        // Fetch live candle update for the active symbol
        App.api('GET', '/markets/' + curSym + '/candles?timeframe=' + curTf).then(function (data) {
          updateTopBar(data);
          if (data.candles && data.candles.length && !replay.active) {
            rawCandles = data.candles;
            var formatted = formatMainSeriesData(rawCandles);
            var latest = formatted[formatted.length - 1];
            if (candleSeries && latest) {
              candleSeries.update(latest);
            }
          }
        });
      }, 3000);
    },

    hide: function ($p) {
      clearInterval(liveSyncTimer);
      var cleanup = $p && $p.data('wsCleanup');
      if (typeof cleanup === 'function') cleanup();
    }
  });

})(window, jQuery, window.App);
