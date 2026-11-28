/* pg-trade.js - Open Trades: place an order, view + close open positions */
(function (window, $, App) {
  'use strict';

  function row(t) {
    return '<tr data-id="' + t.id + '">' +
      '<td>' + t.symbol + '</td><td>' + App.badge(t.direction, t.direction === 'BUY' ? 'buy' : 'sell') + '</td><td>' + t.volume + '</td>' +
      '<td>' + App.fmtPrice(t.symbol, t.entry) + '</td><td>' + App.fmtPrice(t.symbol, t.current_price) + '</td>' +
      '<td class="pf-small">' + (t.sl ? 'SL ' + App.fmtPrice(t.symbol, t.sl) : '-') + (t.tp ? ' / TP ' + App.fmtPrice(t.symbol, t.tp) : '') + '</td>' +
      '<td class="r ' + App.cls(t.floating) + '">' + App.signed(t.floating) + '</td>' +
      '<td><a href="#" class="ui-btn ui-mini pf-danger ui-btn-inline pf-close" data-id="' + t.id + '">Close</a></td></tr>';
  }

  function loadOpen($p, a) {
    App.api('GET', '/accounts/' + a.id + '/trades?status=open').done(function (list) {
      $p.find('#trOpen').html(list.length ? list.map(row).join('') : '<tr><td colspan="8"><div class="pf-empty">No open positions</div></td></tr>');
    });
  }

  function estimate($p, a) {
    var sym = $p.find('#trSymbol').val(), vol = Number($p.find('#trVolume').val()) || 0;
    var pr = App.prices[sym];
    if (!pr || !a) { $p.find('#trEst').text(''); return; }
    var contract = { EURUSD: 100000, GBPUSD: 100000, AUDUSD: 100000, XAUUSD: 100, XAGUSD: 5000, BTCUSD: 1, ETHUSD: 1 }[sym] || 1;
    var margin = pr.price * vol * contract / (a.rules ? a.rules.leverage : 100);
    $p.find('#trEst').html('Price <b>' + App.fmtPrice(sym, pr.price) + '</b> &middot; est. margin <b>' + App.money(margin) + '</b> &middot; free margin <b>' + App.money(a.free_margin) + '</b>');
  }

  function place($p, dir) {
    var acct = App.account();
    if (!acct) return;
    var body = {
      symbol: $p.find('#trSymbol').val(), direction: dir, volume: Number($p.find('#trVolume').val()),
      sl: $p.find('#trSl').val() || null, tp: $p.find('#trTp').val() || null
    };
    $p.find('#trMsg').text('');
    App.api('POST', '/accounts/' + acct.id + '/trades', body)
      .done(function () { App.toast(dir + ' order placed', 'ok'); $p.find('#trSl,#trTp').val(''); loadOpen($p, acct); })
      .fail(function (err) { $p.find('#trMsg').text(err.message); });
  }

  App.page('trade', {
    init: function ($p) {
      $p.on('change input', '#trSymbol,#trVolume', function () { estimate($p, App.account()); });
      $p.on('click', '#trBuy', function (e) { e.preventDefault(); place($p, 'BUY'); });
      $p.on('click', '#trSell', function (e) { e.preventDefault(); place($p, 'SELL'); });
      $p.on('click', '.pf-close', function (e) {
        e.preventDefault();
        var id = Number($(this).data('id'));
        App.api('POST', '/trades/' + id + '/close').done(function () { App.toast('Position closed', 'ok'); loadOpen($p, App.account()); }).fail(App.fail);
      });
      $p.on('click', '#trCloseAll', function (e) {
        e.preventDefault();
        var acct = App.account(); if (!acct) return;
        if (!confirm('Close every open position on this account?')) return;
        App.api('POST', '/accounts/' + acct.id + '/close-all').done(function (d) { App.toast(d.closed + ' position(s) closed', 'ok'); loadOpen($p, acct); }).fail(App.fail);
      });
    },
    show: function ($p) {
      App.acctBar($p, function () { App.acctBar($p, function () {}).then(function (a) { if (a) { loadOpen($p, a); estimate($p, a); } }); }).then(function (a) {
        if (!a) { $p.find('#tradeNoAcct').html(App.noAcctHtml()).removeClass('pf-hidden'); return; }
        $p.find('#tradeNoAcct').addClass('pf-hidden');
        App.renderTicker($p.find('#tradeTicker'));
        loadOpen($p, a); estimate($p, a);
      });
      App.poll(function () { var a = App.account(); if (a) loadOpen($p, a); }, 3000);
    }
  });

  $(document).on('pf:prices', function (e, old) {
    var $p = $(':mobile-pagecontainer').find('#trade');
    if ($p.hasClass('ui-page-active')) { App.renderTicker($p.find('#tradeTicker'), null, old); estimate($p, App.account()); }
  });
})(window, jQuery, window.App);
