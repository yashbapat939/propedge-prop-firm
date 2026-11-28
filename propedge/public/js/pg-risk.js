/* pg-risk.js - Risk Monitor: daily loss, drawdown, exposure, margin, overall status */
(function (window, $, App) {
  'use strict';

  function load($p, a) {
    App.api('GET', '/accounts/' + a.id).done(function (m) { render($p, m); });
  }
  function render($p, a) {
    var kind = a.risk_status;
    var label = kind === 'violation' ? 'Rule violated' : kind === 'warning' ? 'Approaching a limit' : 'All rules within range';
    $p.find('#riskStatusCard').html('<h3>Overall risk status</h3><div style="display:flex;align-items:center;gap:10px;">' + App.badge(label, kind) + '<span class="pf-muted pf-small">Account #' + a.id + ' &middot; ' + App.esc(a.plan_name) + '</span></div>');

    $p.find('#riskMeters').html(
      App.meter('Daily loss', App.money(a.daily_loss_used) + ' / ' + App.money(a.daily_loss_limit), a.daily_used_pct, App.usageKind(a.daily_used_pct)) +
      App.meter('Maximum drawdown', App.money(a.drawdown) + ' / ' + App.money(a.drawdown_limit), a.drawdown_used_pct, App.usageKind(a.drawdown_used_pct))
    );

    $p.find('#riskStats').html(
      '<div class="pf-card pf-stat"><label>Current exposure</label><b>' + App.money(a.exposure) + '</b></div>' +
      '<div class="pf-card pf-stat"><label>Open risk (SL-based)</label><b>' + App.money(a.open_risk) + '</b></div>' +
      '<div class="pf-card pf-stat"><label>Margin used</label><b>' + App.money(a.margin_used) + '</b></div>' +
      '<div class="pf-card pf-stat"><label>Available margin</label><b>' + App.money(a.free_margin) + '</b></div>' +
      '<div class="pf-card pf-stat"><label>Open positions</label><b>' + a.open_trades + '</b></div>' +
      '<div class="pf-card pf-stat"><label>Trading days done</label><b>' + a.trading_days + ' / ' + a.min_days + '</b></div>'
    );
  }

  App.page('risk', {
    show: function ($p) {
      App.acctBar($p, function () { var a = App.account(); if (a) load($p, a); }).then(function (a) {
        if (!a) { $p.find('#riskNoAcct').html(App.noAcctHtml()).removeClass('pf-hidden'); return; }
        $p.find('#riskNoAcct').addClass('pf-hidden');
        load($p, a);
      });
      App.poll(function () { var a = App.account(); if (a) load($p, a); }, 4000);
    }
  });
})(window, jQuery, window.App);
