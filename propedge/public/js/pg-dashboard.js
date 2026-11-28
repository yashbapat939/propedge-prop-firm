/* pg-dashboard.js - Overview: stats cards, progress meters, recent trades */
(function (window, $, App) {
  'use strict';

  function load($p) {
    App.acctBar($p, function () { load($p); }).then(function (a) {
      if (!a) { $p.find('#dashNoAcct').html(App.noAcctHtml()).removeClass('pf-hidden'); return; }
      $p.find('#dashNoAcct').addClass('pf-hidden');

      var isPending = a.provisioning_status === 'PENDING_MT5_SETUP' || a.status === 'pending_setup';
      var loginDisp = a.login && a.login !== 'PENDING' ? App.esc(a.login) : 'Pending MT5 Setup';
      var pendingHtml = isPending
        ? '<div class="pf-note pf-note-warn" style="margin:0 0 12px;padding:10px 12px;border-radius:8px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);font-size:13px;">' +
          '<strong>Account Pending MT5 Setup:</strong> Your challenge purchase is confirmed. An administrator will assign your MT5 trading credentials once the broker connection is configured.' +
          '</div>'
        : '';

      $p.find('#dashStats').html(
        pendingHtml +
        '<div class="pf-card pf-stat"><label>Balance</label><b>' + App.money(a.balance) + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Equity</label><b class="' + App.cls(a.equity - a.account_size) + '">' + App.money(a.equity) + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Profit</label><b class="' + App.cls(a.profit) + '">' + App.signed(a.profit) + '</b><small>' + App.pct(a.profit_pct) + '</small></div>' +
        '<div class="pf-card pf-stat"><label>Open trades</label><b>' + a.open_trades + '</b></div>'
      );

      var meters = '';
      if (a.target_amount > 0) meters += App.meter('Profit target', App.money(a.profit) + ' / ' + App.money(a.target_amount), a.target_progress, 'safe');
      meters += App.meter('Daily loss used', App.money(a.daily_loss_used) + ' / ' + App.money(a.daily_loss_limit), a.daily_used_pct, App.usageKind(a.daily_used_pct));
      meters += App.meter('Max drawdown used', App.money(a.drawdown) + ' / ' + App.money(a.drawdown_limit), a.drawdown_used_pct, App.usageKind(a.drawdown_used_pct));
      $p.find('#dashMeters').html(meters);

      $p.find('#dashInfo').html(
        '<div><span>Login</span><b>' + loginDisp + '</b></div>' +
        '<div><span>Plan</span><b>' + App.esc(a.plan_name) + '</b></div>' +
        '<div><span>Phase</span><b>' + App.esc(a.phase_label) + '</b></div>' +
        '<div><span>Status</span><b>' + App.statusBadge(a.status) + '</b></div>'
      );

      App.api('GET', '/accounts/' + a.id + '/trades').done(function (trades) {
        var rows = trades.slice(0, 8).map(function (t) {
          var pl = t.status === 'open' ? t.floating : t.profit;
          return '<tr><td>' + t.symbol + '</td><td>' + t.direction + '</td><td>' + t.volume + '</td><td>' + App.fmtPrice(t.symbol, t.entry) + '</td>' +
            '<td class="r ' + App.cls(pl) + '">' + App.signed(pl) + '</td><td>' + App.statusBadge(t.status) + '</td></tr>';
        }).join('');
        $p.find('#dashTrades').html(rows || '<tr><td colspan="6"><div class="pf-empty">No trades yet</div></td></tr>');
      });
    });
  }

  App.page('dashboard', {
    show: function ($p) {
      App.renderTicker($p.find('#dashTicker'));
      load($p);
      App.poll(function () { load($p); }, 4000);
    }
  });

  $(document).on('pf:prices', function (e, old) {
    var $p = $(':mobile-pagecontainer').find('#dashboard');
    if ($p.hasClass('ui-page-active')) App.renderTicker($p.find('#dashTicker'), null, old);
  });
})(window, jQuery, window.App);
