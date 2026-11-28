/* pg-analytics.js - Analytics: equity curve, win/loss, P/L by instrument, stats */
(function (window, $, App) {
  'use strict';

  function load($p, a) {
    App.api('GET', '/accounts/' + a.id + '/analytics').done(function (an) {
      $p.find('#anStats').html(
        '<div class="pf-card pf-stat"><label>Win rate</label><b>' + App.pct(an.win_rate, 0) + '</b><small>' + an.wins + 'W / ' + an.losses + 'L</small></div>' +
        '<div class="pf-card pf-stat"><label>Profit factor</label><b>' + (an.profit_factor == null ? '-' : an.profit_factor) + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Expectancy</label><b class="' + App.cls(an.expectancy) + '">' + App.signed(an.expectancy) + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Avg win / loss</label><b>' + App.money(an.avg_win) + ' / ' + App.money(an.avg_loss) + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Risk / reward</label><b>' + (an.risk_reward == null ? '-' : an.risk_reward) + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Max drawdown</label><b class="pf-neg">' + App.money(an.max_drawdown) + '</b><small>' + App.pct(an.max_drawdown_pct) + '</small></div>' +
        '<div class="pf-card pf-stat"><label>Avg trade duration</label><b>' + App.fmtDur(an.avg_duration_min) + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Total trades</label><b>' + an.total_trades + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Best day</label><b class="pf-pos">' + (an.best_day ? App.signed(an.best_day.pnl) : '-') + '</b><small>' + (an.best_day ? an.best_day.date : '') + '</small></div>' +
        '<div class="pf-card pf-stat"><label>Worst day</label><b class="pf-neg">' + (an.worst_day ? App.signed(an.worst_day.pnl) : '-') + '</b><small>' + (an.worst_day ? an.worst_day.date : '') + '</small></div>'
      );

      var c = App.colors();
      App.chart('anCurve', $p.find('#anCurve')[0], {
        type: 'line',
        data: { labels: an.equity_curve.map(function (pt) { return new Date(pt.t).toLocaleDateString(); }), datasets: [{ data: an.equity_curve.map(function (pt) { return pt.v; }), borderColor: c.primary, backgroundColor: c.primary + '22', fill: true, tension: 0.3, pointRadius: 0 }] },
        options: { plugins: { legend: { display: false } }, scales: { x: { grid: { color: c.grid } }, y: { grid: { color: c.grid } } } }
      });
      App.chart('anPie', $p.find('#anPie')[0], {
        type: 'doughnut',
        data: { labels: ['Wins', 'Losses'], datasets: [{ data: [an.wins, an.losses], backgroundColor: [c.profit, c.loss] }] },
        options: { plugins: { legend: { position: 'bottom' } } }
      });
      App.chart('anBySym', $p.find('#anBySym')[0], {
        type: 'bar',
        data: { labels: an.by_symbol.map(function (s) { return s.symbol; }), datasets: [{ data: an.by_symbol.map(function (s) { return s.pnl; }), backgroundColor: an.by_symbol.map(function (s) { return s.pnl >= 0 ? c.profit : c.loss; }) }] },
        options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { grid: { color: c.grid } } } }
      });
    });
  }

  App.page('analytics', {
    show: function ($p) {
      App.acctBar($p, function () { var a = App.account(); if (a) load($p, a); }).then(function (a) {
        if (!a) { $p.find('#anNoAcct').html(App.noAcctHtml()).removeClass('pf-hidden'); return; }
        $p.find('#anNoAcct').addClass('pf-hidden');
        load($p, a);
      });
    },
    hide: function () { App.destroyCharts('an'); }
  });
  $(document).on('pagecontainerbeforehide', '#analytics', function () { App.destroyCharts('an'); });
})(window, jQuery, window.App);
