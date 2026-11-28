/* pg-accounts.js - My accounts: list every trading account, rename / close
   Supports all 6 customer integration states:
   PENDING_MT5_SETUP, PROVISIONING, ACCOUNT_READY, CONNECTION_FAILED, ACTIVE, SUSPENDED
*/
(function (window, $, App) {
  'use strict';

  function card(a) {
    var prov = a.provisioning_status || (a.status === 'pending_setup' ? 'PENDING_MT5_SETUP' : 'ACTIVE');
    var isPending = prov === 'PENDING_MT5_SETUP' || prov === 'PROVISIONING' || a.status === 'pending_setup';
    var isFailed = prov === 'CONNECTION_FAILED';
    var isSuspended = prov === 'SUSPENDED' || a.status === 'suspended';
    var isMock = !!a.is_mock || a.provider === 'mock';

    var loginText = (a.login && a.login !== 'PENDING')
      ? App.esc(a.login) + (isMock ? ' ' + App.badge('MOCK', 'info') : '')
      : 'Pending MT5 Setup';

    var statusBanner = '';
    if (isPending) {
      statusBanner = '<div class="pf-note pf-note-warn" style="margin:10px 0 6px;padding:8px 10px;border-radius:6px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);font-size:12px;">' +
        '<strong>' + App.esc(prov) + ':</strong> Your challenge has been purchased successfully. Your trading account will be activated once platform integration is configured.' +
        '</div>';
    } else if (isFailed) {
      statusBanner = '<div class="pf-note" style="margin:10px 0 6px;padding:8px 10px;border-radius:6px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.35);font-size:12px;">' +
        '<strong>CONNECTION_FAILED:</strong> Broker connection interrupted. Please contact support or wait for automatic reconnection.' +
        '</div>';
    } else if (isSuspended) {
      statusBanner = '<div class="pf-note" style="margin:10px 0 6px;padding:8px 10px;border-radius:6px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.35);font-size:12px;">' +
        '<strong>SUSPENDED:</strong> Trading is currently suspended on this account.' +
        '</div>';
    }

    var credGrid = '';
    if (!isPending && a.login && a.login !== 'PENDING') {
      credGrid = '<div class="pf-kv" style="margin-top:6px;">' +
        '<div><span>MT5 Login ID</span><b>' + App.esc(a.login) + '</b></div>' +
        '<div><span>MT5 Server</span><b>' + App.esc(a.server || '-') + '</b></div>' +
        '<div><span>Currency</span><b>' + App.esc(a.currency || 'USD') + '</b></div>' +
        '<div><span>Leverage</span><b>1:' + App.esc(String(a.leverage || (a.rules && a.rules.leverage) || 100)) + '</b></div>' +
      '</div>';
    }

    var openBtn = isPending ? '' : '<a href="#" class="ui-btn ui-mini ui-btn-inline pf-open" data-id="' + a.id + '">Open in Trade</a>';
    return '<div class="pf-item" data-id="' + a.id + '">' +
      '<div class="pf-item-head"><div><h3>' + App.esc(a.label) + '</h3><span class="pf-muted pf-small">' + loginText + ' &middot; ' + App.size(a.account_size) + ' &middot; ' + App.esc(a.plan_name) + '</span></div>' + App.statusBadge(a.status) + '</div>' +
      statusBanner +
      '<div class="pf-kv">' +
      '<div><span>Initial Balance</span><b>' + App.money(a.account_size) + '</b></div>' +
      '<div><span>Current Balance</span><b>' + App.money(a.balance) + '</b></div>' +
      '<div><span>Current Equity</span><b>' + App.money(a.equity) + '</b></div>' +
      '<div><span>Challenge Status</span><b>' + App.esc(a.phase_label) + ' (' + App.esc(prov) + ')</b></div>' +
      '</div>' +
      credGrid +
      App.bar(a.drawdown_used_pct, App.usageKind(a.drawdown_used_pct)) +
      '<div class="pf-actions">' +
      openBtn +
      '<a href="#kyc" class="ui-btn ui-mini ui-btn-inline">KYC Status</a>' +
      '<a href="#" class="ui-btn ui-mini ui-btn-inline pf-rename" data-id="' + a.id + '">Rename</a>' +
      '<a href="#" class="ui-btn ui-mini pf-danger ui-btn-inline pf-del" data-id="' + a.id + '">Delete</a>' +
      '</div></div>';
  }

  function reload($p) {
    App.loadAccounts().then(function (list) {
      $p.find('#acctList').html(list.length ? list.map(card).join('') : App.empty('No trading accounts yet', 'Buy a challenge to open your first account.', '<a href="#challenges" class="ui-btn ui-btn-inline pf-primary">Choose a challenge</a>'));
    });
  }

  App.page('accounts', {
    init: function ($p) {
      $p.on('click', '.pf-open', function (e) { e.preventDefault(); App.acctId = Number($(this).data('id')); try { localStorage.setItem('pf_acct', App.acctId); } catch (er) {} App.go('#trade'); });
      $p.on('click', '.pf-rename', function (e) {
        e.preventDefault();
        var id = Number($(this).data('id')), cur = $(this).closest('.pf-item').find('h3').text();
        var label = prompt('Account name', cur);
        if (!label) return;
        App.api('PUT', '/accounts/' + id, { label: label }).done(function () { reload($p); }).fail(App.fail);
      });
      $p.on('click', '.pf-del', function (e) {
        e.preventDefault();
        var id = Number($(this).data('id'));
        if (!confirm('Delete this account and all of its trades? This cannot be undone.')) return;
        App.api('DELETE', '/accounts/' + id).done(function () { App.toast('Account deleted', 'ok'); reload($p); }).fail(App.fail);
      });
    },
    show: function ($p) { $p.find('#acctList').html('<div class="pf-loading">Loading...</div>'); reload($p); }
  });
})(window, jQuery, window.App);
