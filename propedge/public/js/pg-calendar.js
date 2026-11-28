/* pg-calendar.js - Calendar: month grid with daily P/L, click a day for details */
(function (window, $, App) {
  'use strict';

  var view = new Date(); view.setDate(1);
  var trades = [], journal = [];

  function utcDay(iso) { return iso.slice(0, 10); }

  function render($p, a) {
    $p.find('#calLabel').text(view.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
    var y = view.getFullYear(), m = view.getMonth();
    var first = new Date(Date.UTC(y, m, 1)), startDow = first.getUTCDay();
    var days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    var todayKey = new Date().toISOString().slice(0, 10);

    var byDay = {};
    trades.filter(function (t) { return t.status === 'closed'; }).forEach(function (t) {
      var k = utcDay(t.closed_at);
      byDay[k] = byDay[k] || { pnl: 0, trades: 0, journal: 0 };
      byDay[k].pnl += t.profit; byDay[k].trades++;
    });
    journal.forEach(function (j) {
      var k = utcDay(j.created_at);
      byDay[k] = byDay[k] || { pnl: 0, trades: 0, journal: 0 };
      byDay[k].journal++;
    });

    var html = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(function (d) { return '<div class="h">' + d + '</div>'; }).join('');
    for (var i = 0; i < startDow; i++) html += '<div class="d blank"></div>';
    for (var d = 1; d <= days; d++) {
      var key = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
      var info = byDay[key];
      var cls = 'd' + (key === todayKey ? ' today' : '') + (info && info.pnl > 0 ? ' win' : info && info.pnl < 0 ? ' loss' : '') + (info && info.journal ? ' jr' : '');
      html += '<div class="' + cls + '" data-key="' + key + '"><span class="n">' + d + '</span>' + (info && info.trades ? '<span class="v ' + App.cls(info.pnl) + '">' + App.signed(info.pnl) + '</span>' : '') + '</div>';
    }
    $p.find('#calGrid').html(html);
  }

  function showDay($p, key) {
    var dayTrades = trades.filter(function (t) { return t.status === 'closed' && utcDay(t.closed_at) === key; });
    var dayJournal = journal.filter(function (j) { return utcDay(j.created_at) === key; });
    var h = '<h2 class="pf-h2">' + key + '</h2>';
    if (!dayTrades.length && !dayJournal.length) { h += '<p class="pf-muted">Nothing logged on this day.</p>'; }
    if (dayTrades.length) {
      h += '<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>Symbol</th><th>Dir</th><th>Lot</th><th class="r">P/L</th></tr></thead><tbody>' +
        dayTrades.map(function (t) { return '<tr><td>' + t.symbol + '</td><td>' + t.direction + '</td><td>' + t.volume + '</td><td class="r ' + App.cls(t.profit) + '">' + App.signed(t.profit) + '</td></tr>'; }).join('') +
        '</tbody></table></div>';
    }
    if (dayJournal.length) {
      h += dayJournal.map(function (j) { return '<div class="pf-item"><h3>' + App.esc(j.title) + '</h3>' + App.badge(j.tag, j.tag.toLowerCase()) + '<p class="pf-entry-body">' + App.esc(j.notes) + '</p></div>'; }).join('');
    }
    $p.find('#calDay').html(h);
  }

  function load($p, a) {
    $.when(App.api('GET', '/accounts/' + a.id + '/trades?status=closed'), App.api('GET', '/journal')).done(function (tr, jr) {
      trades = tr[0]; journal = jr[0].filter(function (j) { return j.account_id === a.id || !j.account_id; });
      render($p, a);
    });
  }

  App.page('calendar', {
    init: function ($p) {
      $p.on('click', '#calPrev', function (e) { e.preventDefault(); view.setMonth(view.getMonth() - 1); render($p, App.account()); });
      $p.on('click', '#calNext', function (e) { e.preventDefault(); view.setMonth(view.getMonth() + 1); render($p, App.account()); });
      $p.on('click', '.pf-cal .d:not(.blank)', function () {
        $p.find('.pf-cal .d').removeClass('sel'); $(this).addClass('sel');
        showDay($p, $(this).data('key'));
      });
    },
    show: function ($p) {
      view = new Date(); view.setDate(1);
      App.acctBar($p, function () { var a = App.account(); if (a) load($p, a); }).then(function (a) {
        if (!a) { $p.find('#calNoAcct').html(App.noAcctHtml()).removeClass('pf-hidden'); return; }
        $p.find('#calNoAcct').addClass('pf-hidden');
        $p.find('#calDay').html('<p class="pf-muted">Click a day to see its trades and journal entries.</p>');
        load($p, a);
      });
    }
  });
})(window, jQuery, window.App);
