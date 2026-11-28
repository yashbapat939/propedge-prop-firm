/* pg-history.js - Trade History: closed trades, stats, CSV/PDF export */
(function (window, $, App) {
  'use strict';

  var current = [];

  function row(t) {
    return '<tr><td>#' + t.id + '</td><td>' + App.fmtDate(t.closed_at) + '</td><td>' + t.symbol + '</td>' +
      '<td>' + App.badge(t.direction, t.direction === 'BUY' ? 'buy' : 'sell') + '</td><td>' + t.volume + '</td>' +
      '<td>' + App.fmtPrice(t.symbol, t.entry) + '</td><td>' + App.fmtPrice(t.symbol, t.exit) + '</td>' +
      '<td class="r ' + App.cls(t.profit) + '">' + App.signed(t.profit) + '</td>' +
      '<td>' + App.fmtDur((new Date(t.closed_at) - new Date(t.opened_at)) / 60000) + '</td></tr>';
  }

  function load($p, a) {
    App.api('GET', '/accounts/' + a.id + '/trades?status=closed').done(function (list) {
      current = list;
      $p.find('#histBody').html(list.length ? list.map(row).join('') : '<tr><td colspan="9"><div class="pf-empty">No closed trades yet</div></td></tr>');
      var wins = list.filter(function (t) { return t.profit > 0; }).length;
      var total = list.reduce(function (s, t) { return s + t.profit; }, 0);
      var best = list.length ? Math.max.apply(null, list.map(function (t) { return t.profit; })) : 0;
      $p.find('#histStats').html(
        '<div class="pf-card pf-stat"><label>Total P/L</label><b class="' + App.cls(total) + '">' + App.signed(total) + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Win rate</label><b>' + (list.length ? Math.round(wins / list.length * 100) : 0) + '%</b></div>' +
        '<div class="pf-card pf-stat"><label>Trades closed</label><b>' + list.length + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Best trade</label><b class="pf-pos">' + App.signed(best) + '</b></div>'
      );
    });
  }

  App.page('history', {
    init: function ($p) {
      $p.on('click', '#histCsv', function (e) {
        e.preventDefault();
        var head = 'Ticket,Date,Symbol,Direction,Lot,Entry,Exit,Profit,Commission,Swap,NetProfit,Duration(min)\n';
        var rows = current.map(function (t) {
          var dur = Math.round((new Date(t.closed_at) - new Date(t.opened_at)) / 60000);
          return [t.id, t.closed_at, t.symbol, t.direction, t.volume, t.entry, t.exit, t.profit, 0, 0, t.profit, dur].map(App.csvCell).join(',');
        }).join('\n');
        App.download('trade-history.csv', head + rows, 'text/csv;charset=utf-8');
      });
      $p.on('click', '#histPdf', function (e) {
        e.preventDefault();
        var w = window.open('', '_blank');
        var rows = current.map(function (t) {
          return '<tr><td>' + t.id + '</td><td>' + App.fmtDate(t.closed_at) + '</td><td>' + t.symbol + '</td><td>' + t.direction + '</td><td>' + t.volume + '</td><td>' + t.entry + '</td><td>' + t.exit + '</td><td>' + t.profit.toFixed(2) + '</td></tr>';
        }).join('');
        w.document.write('<html><head><title>Trade History</title><style>body{font-family:sans-serif;padding:20px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px 8px;font-size:13px}</style></head><body>' +
          '<h2>Trade History</h2><table><tr><th>Ticket</th><th>Date</th><th>Symbol</th><th>Dir</th><th>Lot</th><th>Entry</th><th>Exit</th><th>P/L</th></tr>' + rows + '</table></body></html>');
        w.document.close(); w.print();
      });
    },
    show: function ($p) {
      App.acctBar($p, function () { var a = App.account(); if (a) load($p, a); }).then(function (a) {
        if (!a) { $p.find('#histNoAcct').html(App.noAcctHtml()).removeClass('pf-hidden'); return; }
        $p.find('#histNoAcct').addClass('pf-hidden');
        load($p, a);
      });
    }
  });
})(window, jQuery, window.App);
