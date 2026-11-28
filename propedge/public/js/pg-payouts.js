/* pg-payouts.js - Payouts: eligibility, request form, history */
(function (window, $, App) {
  'use strict';

  function loadEligible($p, a) {
    App.api('GET', '/accounts/' + a.id + '/payout-info').done(function (info) {
      var can = a.status === 'funded' && info.eligible_amount >= info.min_payout;
      $p.find('#poEligible').html(
        '<h3>Payout eligibility - Account #' + a.id + '</h3>' +
        '<div class="pf-kv">' +
        '<div><span>Available profit</span><b>' + App.money(info.available_profit) + '</b></div>' +
        '<div><span>Profit split</span><b>' + App.pct(info.profit_split, 0) + '</b></div>' +
        '<div><span>Eligible for payout</span><b class="pf-pos">' + App.money(info.eligible_amount) + '</b></div>' +
        '<div><span>Minimum payout</span><b>' + App.money(info.min_payout) + '</b></div>' +
        '</div>' +
        (a.status !== 'funded' ? '<p class="pf-muted pf-small">This account is not funded yet - pass the evaluation to unlock payouts.</p>' : '') +
        '<a href="#" class="ui-btn pf-primary ui-btn-inline' + (can ? '' : ' ui-state-disabled') + '" id="poRequest">Request payout</a>'
      );
      $p.data('info', info);
    });
  }

  function row(p) {
    var canCancel = p.status === 'pending';
    return '<tr><td>' + App.fmtDate(p.created_at || p.date) + '</td><td>#' + p.account_id + '</td><td class="r">' + App.money(p.amount) + '</td><td>' + p.method.toUpperCase() + '</td><td>' + App.statusBadge(p.status) + '</td>' +
      '<td>' + (canCancel ? '<a href="#" class="ui-btn ui-mini pf-danger ui-btn-inline pf-cancel" data-id="' + p.id + '">Cancel</a>' : '') + '</td></tr>';
  }

  function loadHistory($p) {
    App.api('GET', '/payouts').done(function (list) {
      $p.find('#poHistory').html(list.length ? list.map(row).join('') : '<tr><td colspan="6"><div class="pf-empty">No payouts requested yet</div></td></tr>');
    });
  }

  App.page('payouts', {
    init: function ($p) {
      $p.on('click', '#poRequest', function (e) {
        e.preventDefault();
        var info = $p.data('info');
        $('#poAmount').html('Eligible up to <b>' + App.money(info.eligible_amount) + '</b> from account #' + info.account_id);
        $('#poForm')[0].reset(); $('#poMsg').text('');
        $('#poAmountInput').attr('max', info.eligible_amount).val(info.eligible_amount);
        $('#poPopup').data('acct', info.account_id).popup('open');
      });
      $('#poForm').on('submit', function (e) {
        e.preventDefault();
        $('#poMsg').text('');
        var acctId = $('#poPopup').data('acct');
        App.api('POST', '/payouts', { account_id: acctId, amount: Number($('#poAmountInput').val()), method: $('#poMethod').val(), details: $('#poDetails').val().trim() })
          .done(function () { $('#poPopup').popup('close'); App.toast('Payout requested', 'ok'); loadHistory($p); var a = App.account(); if (a) loadEligible($p, a); })
          .fail(function (err) { $('#poMsg').text(err.message); });
      });
      $p.on('click', '.pf-cancel', function (e) {
        e.preventDefault();
        var id = Number($(this).data('id'));
        if (!confirm('Cancel this payout request?')) return;
        App.api('DELETE', '/payouts/' + id).done(function () { App.toast('Payout cancelled', 'ok'); loadHistory($p); var a = App.account(); if (a) loadEligible($p, a); }).fail(App.fail);
      });
    },
    show: function ($p) {
      App.acctBar($p, function () { var a = App.account(); if (a) loadEligible($p, a); }).then(function (a) {
        if (!a) { $p.find('#poNoAcct').html(App.noAcctHtml()).removeClass('pf-hidden'); return; }
        $p.find('#poNoAcct').addClass('pf-hidden');
        loadEligible($p, a);
      });
      loadHistory($p);
    }
  });
})(window, jQuery, window.App);
