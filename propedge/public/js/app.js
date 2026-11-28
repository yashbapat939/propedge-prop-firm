/* ==========================================================================
   app.js - shared core for every page
     * session (JWT in localStorage) + $.ajax wrapper
     * theme (light / dark)
     * page framework on top of jQuery Mobile:
         - every page gets a header + slide-out menu panel injected
         - login guard for protected pages
         - App.page('id', { init, show, hide })  hooks
     * live price polling + ticker, notification badge
     * small formatting helpers
   ========================================================================== */
(function (window, $) {
  'use strict';

  var App = window.App = {
    token: null, user: null, prices: {}, accounts: [], acctId: null,
    afterLogin: null, checkoutPlan: null, pages: {}, charts: {}, _poll: null
  };

  /* ------------------------------------------------------------ session */
  try {
    App.token = localStorage.getItem('pf_token');
    App.user = JSON.parse(localStorage.getItem('pf_user') || 'null');
  } catch (e) { /* storage blocked - user just has to log in each visit */ }
  if (!App.token) App.user = null;

  App.setSession = function (token, user) {
    App.token = token; App.user = user;
    try { localStorage.setItem('pf_token', token); localStorage.setItem('pf_user', JSON.stringify(user)); } catch (e) { /* ignore */ }
  };
  App.logout = function (expired) {
    App.token = null; App.user = null; App.accounts = []; App.acctId = null;
    try { localStorage.removeItem('pf_token'); localStorage.removeItem('pf_user'); } catch (e) { /* ignore */ }
    App.go('#home');
    App.toast(expired ? 'Session expired - please log in again' : 'You have been logged out');
  };
  App.isAdmin = function () { return !!(App.user && App.user.role === 'admin'); };

  /* ---------------------------------------------------------------- api */
  App.api = function (method, url, data) {
    return $.ajax({
      url: '/api' + url, type: method, dataType: 'json', cache: false,
      contentType: 'application/json',
      data: data === undefined ? undefined : JSON.stringify(data),
      headers: App.token ? { Authorization: 'Bearer ' + App.token } : {}
    }).then(null, function (xhr) {
      var msg = (xhr.responseJSON && xhr.responseJSON.error) || 'Cannot reach the server. Is it running?';
      if (xhr.status === 401 && App.token) App.logout(true);
      return $.Deferred().reject({ status: xhr.status, message: msg, body: xhr.responseJSON }).promise();
    });
  };
  App.fail = function (err) { App.toast((err && err.message) || 'Something went wrong', 'err'); };

  /* -------------------------------------------------------------- theme */
  App.theme = function () { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; };
  App.setTheme = function (t) {
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('pf_theme', t); } catch (e) { /* ignore */ }
    $('.pf-theme-toggle').text(t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    $(document).trigger('pf:theme', [t]);
  };
  App.colors = function () {
    var cs = getComputedStyle(document.documentElement);
    var g = function (n) { return cs.getPropertyValue(n).trim(); };
    return { text: g('--text'), muted: g('--muted'), grid: g('--grid-line'), primary: g('--primary'), profit: g('--profit'), loss: g('--loss'), surface: g('--surface'), warn: g('--warn') };
  };

  /* ------------------------------------------------------------ helpers */
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  App.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); };
  App.money = function (n) {
    n = Number(n) || 0;
    return (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  App.signed = function (n) { n = Number(n) || 0; return (n >= 0 ? '+' : '-') + App.money(Math.abs(n)); };
  App.cls = function (n) { n = Number(n) || 0; return n > 0 ? 'pf-pos' : n < 0 ? 'pf-neg' : ''; };
  App.pct = function (n, d) { return (Number(n) || 0).toFixed(d == null ? 1 : d) + '%'; };
  App.int = function (n) { return Number(n).toLocaleString('en-US'); };
  App.size = function (n) { return n >= 1000 ? '$' + (n / 1000) + 'K' : '$' + n; };
  App.fmtDate = function (iso) { return iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'; };
  App.fmtDateTime = function (iso) {
    if (!iso) return '-';
    var d = new Date(iso);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  };
  App.fmtDur = function (min) {
    min = Math.max(0, Math.round(min));
    if (min < 60) return min + 'm';
    if (min < 1440) return Math.floor(min / 60) + 'h ' + (min % 60) + 'm';
    return Math.floor(min / 1440) + 'd ' + Math.floor((min % 1440) / 60) + 'h';
  };
  App.digits = function (sym) { return (App.prices[sym] && App.prices[sym].digits) || 2; };
  App.fmtPrice = function (sym, p) {
    var d = App.digits(sym);
    return Number(p).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  App.badge = function (text, kind) { return '<span class="pf-badge pf-' + App.esc(kind || 'info') + '">' + App.esc(text) + '</span>'; };
  App.statusBadge = function (s) { return App.badge(String(s).replace(/_/g, ' '), s); };
  App.usageKind = function (pct) { return pct >= 100 ? 'violation' : pct >= 80 ? 'warning' : 'safe'; };
  App.bar = function (pct, kind) {
    return '<div class="pf-bar"><span class="' + (kind ? 'pf-' + kind : '') + '" style="width:' + Math.max(0, Math.min(100, pct)) + '%"></span></div>';
  };
  App.meter = function (label, text, pct, kind) {
    return '<div class="pf-meter"><div class="pf-meter-head"><span>' + label + '</span><b>' + text + '</b></div>' + App.bar(pct, kind) + '</div>';
  };
  App.empty = function (title, text, btn) {
    return '<div class="pf-empty"><h3>' + title + '</h3><p>' + (text || '') + '</p>' + (btn || '') + '</div>';
  };
  App.download = function (name, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  };
  App.csvCell = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };

  var toastTimer;
  App.toast = function (msg, kind) {
    clearTimeout(toastTimer);
    $.mobile.loading('show', { text: msg, textVisible: true, textonly: true, theme: 'a' });
    $('.ui-loader').removeClass('pf-toast-err pf-toast-ok').addClass(kind === 'err' ? 'pf-toast-err' : kind === 'ok' ? 'pf-toast-ok' : '');
    toastTimer = setTimeout(function () { $.mobile.loading('hide'); }, kind === 'err' ? 3600 : 2200);
  };
  App.go = function (hash, opts) {
    $.mobile.pageContainer.pagecontainer('change', hash, $.extend({ transition: 'none' }, opts || {}));
  };
  App.busy = function ($btn, on, text) {
    if (on) { $btn.data('label', $btn.text()).addClass('ui-state-disabled').text(text || 'Please wait...'); }
    else { $btn.removeClass('ui-state-disabled').text($btn.data('label') || $btn.text()); }
  };
  App.chart = function (key, canvas, config) {
    if (App.charts[key]) { App.charts[key].destroy(); delete App.charts[key]; }
    if (!canvas || !window.Chart) return null;
    var c = App.colors();
    Chart.defaults.color = c.muted;
    Chart.defaults.font.family = "Inter, Poppins, -apple-system, 'Segoe UI', sans-serif";
    App.charts[key] = new Chart(canvas.getContext('2d'), config);
    return App.charts[key];
  };
  App.destroyCharts = function (prefix) {
    Object.keys(App.charts).forEach(function (k) { if (!prefix || k.indexOf(prefix) === 0) { App.charts[k].destroy(); delete App.charts[k]; } });
  };

  /* ------------------------------------------------------ page framework */
  App.page = function (id, def) { App.pages[id] = def; };

  App.poll = function (fn, ms) {
    App.stopPoll();
    App._poll = setInterval(function () { if (!document.hidden) fn(); }, ms);
  };
  App.stopPoll = function () { if (App._poll) { clearInterval(App._poll); App._poll = null; } };

  App.pageIdOf = function (toPage) {
    if (typeof toPage === 'string') { var i = toPage.indexOf('#'); return i >= 0 ? toPage.slice(i + 1).split('?')[0] : null; }
    return toPage && toPage.attr ? toPage.attr('id') : null;
  };

  var MENU_PUBLIC = [
    ['#home', 'Home', 'home'], ['#about', 'About PropEdge', 'info'], ['#challenges', 'Challenges', 'shop'],
    ['#pricing', 'Pricing & Plans', 'grid'], ['#markets', 'Live Terminal', 'refresh'],
    ['#how', 'How it works', 'info'], ['#rules', 'Trading rules', 'check'],
    ['#news', 'Market News & AI', 'eye'], ['#faq', 'FAQ', 'comment'], ['#contact', 'Contact Desk', 'mail']
  ];
  var MENU_DASH = [
    ['#dashboard', 'Overview', 'home'], ['#accounts', 'My accounts', 'grid'], ['#trade', 'Trade', 'forward'],
    ['#history', 'Trade history', 'clock'], ['#journal', 'Journal', 'edit'], ['#analytics', 'Analytics', 'eye'],
    ['#calendar', 'Calendar', 'calendar'], ['#risk', 'Risk monitor', 'alert'], ['#markets', 'Live markets', 'refresh'],
    ['#payouts', 'Payouts', 'shop'], ['#notifications', 'Notifications', 'comment'], ['#settings', 'Settings', 'gear']
  ];

  function link(m, current) {
    return '<a href="' + m[0] + '" class="ui-btn ui-btn-icon-left ui-icon-' + m[2] + ' pf-menu-link' + (current === m[0].slice(1) ? ' pf-current' : '') + '">' + m[1] + '</a>';
  }

  /* Header + panel are created once per page (pagebeforecreate) ... */
  $(document).on('pagebeforecreate', '.pf-page', function () {
    var $p = $(this), id = $p.attr('id');
    var html =
      '<div data-role="panel" id="menu-' + id + '" data-display="overlay" data-theme="a" data-position-fixed="true"><div class="pf-panel-inner"></div></div>' +
      '<div data-role="header" class="pf-hdr" data-theme="a">' +
        '<a href="#menu-' + id + '" class="ui-btn ui-btn-left ui-btn-icon-notext ui-icon-bars ui-corner-all pf-menu-btn">Menu</a>' +
        '<h1 class="pf-title"></h1><span class="pf-hdr-right"></span>' +
      '</div>';
    $p.prepend(html);
  });

  /* ... and refreshed every time the page is shown (session may have changed) */
  App.renderChrome = function ($p) {
    var id = $p.attr('id'), kind = $p.attr('data-pf-kind') || 'public', logged = !!App.token;
    var title = $p.attr('data-pf-title') || 'PropEdge';
    $p.find('.pf-title').html(kind === 'public' && (id === 'home' || !$p.attr('data-pf-title')) ? '<span class="pf-logo">Prop<b>Edge</b></span>' : App.esc(title));

    var right = '';
    if (logged) right = '<a href="#notifications" class="ui-btn ui-btn-right ui-btn-icon-notext ui-icon-comment pf-bell">Notifications<span class="pf-count pf-zero"></span></a>';
    else right = '<a href="#login" class="ui-btn ui-btn-right pf-hdr-cta">Log in</a>';
    $p.find('.pf-hdr-right').html(right);

    var h = '<div class="pf-brand"><i></i><span>Prop<b style="color:var(--primary)">Edge</b></span></div>';
    if (logged) h += '<div class="pf-userbox"><b>' + App.esc(App.user.name) + '</b><span>' + App.esc(App.user.email) + '</span></div>';
    if (kind === 'public') {
      h += '<div class="pf-menu-label">Explore</div>' + MENU_PUBLIC.map(function (m) { return link(m, id); }).join('');
      h += '<div class="pf-menu-label">Account</div>';
      h += logged ? link(['#dashboard', 'My dashboard', 'user'], id) : link(['#login', 'Log in', 'user'], id) + link(['#register', 'Create account', 'plus'], id);
    } else {
      h += '<div class="pf-menu-label">Trader</div>' + MENU_DASH.map(function (m) { return link(m, id); }).join('');
      h += '<div class="pf-menu-label">More</div>' + link(['#challenges', 'Buy a challenge', 'shop'], id);
      if (App.isAdmin()) h += link(['#admin', 'Admin panel', 'lock'], id);
    }
    h += '<div class="pf-panel-foot"><a href="#" class="ui-btn ui-mini pf-theme-toggle"></a>';
    if (logged) h += '<a href="#" class="ui-btn ui-mini pf-danger pf-logout">Log out</a>';
    h += '</div>';
    $p.find('.pf-panel-inner').html(h);
    $('.pf-theme-toggle').text(App.theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    App.paintBell();
  };

  $(document).on('click', '.pf-menu-link', function () { $(this).closest('[data-role="panel"]').panel('close'); });
  $(document).on('click', '.pf-theme-toggle', function (e) { e.preventDefault(); App.setTheme(App.theme() === 'dark' ? 'light' : 'dark'); });
  $(document).on('click', '.pf-logout', function (e) { e.preventDefault(); $(this).closest('[data-role="panel"]').panel('close'); App.logout(); });

  /* login guard */
  $(document).on('pagecontainerbeforechange', function (e, data) {
    var id = App.pageIdOf(data.toPage);
    if (!id) return;
    var $t = $('#' + id);
    if (!$t.length) return;
    if ($t.attr('data-pf-auth') === '1' && !App.token) {
      e.preventDefault();
      App.afterLogin = '#' + id;
      setTimeout(function () { App.go('#login'); App.toast('Please log in to continue'); }, 0);
    } else if ($t.attr('data-pf-role') === 'admin' && !App.isAdmin()) {
      e.preventDefault();
      setTimeout(function () { App.go('#dashboard'); App.toast('Admin access only', 'err'); }, 0);
    }
  });

  $(document).on('pagecreate', '.pf-page', function () {
    var d = App.pages[this.id];
    if (d && d.init) d.init($(this));
  });
  $(document).on('pagecontainerbeforeshow', function (e, ui) {
    if (ui.toPage) App.renderChrome(ui.toPage);
  });
  $(document).on('pagecontainerbeforehide', function () { App.stopPoll(); });
  $(document).on('pagecontainershow', function (e, ui) {
    var $p = ui.toPage, d = App.pages[$p.attr('id')];
    if (d && d.show) d.show($p);
  });

  /* ---------------------------------------------------- account selector */
  App.loadAccounts = function () {
    return App.api('GET', '/accounts').then(function (list) {
      App.accounts = list;
      if (!list.length) App.acctId = null;
      else if (!list.some(function (a) { return a.id === App.acctId; })) {
        var saved = 0;
        try { saved = Number(localStorage.getItem('pf_acct')); } catch (e) { /* ignore */ }
        App.acctId = list.some(function (a) { return a.id === saved; }) ? saved : list[0].id;
      }
      return list;
    });
  };
  App.account = function () {
    for (var i = 0; i < App.accounts.length; i++) if (App.accounts[i].id === App.acctId) return App.accounts[i];
    return null;
  };
  /* fills the <select class="pf-acct-select"> of a page, wires it, and shows/hides "no account" blocks */
  App.acctBar = function ($page, reload) {
    return App.loadAccounts().then(function (list) {
      var has = list.length > 0;
      $page.find('.pf-noacct').toggle(!has);
      $page.find('.pf-needs-acct, .pf-acctbar').toggle(has);
      if (!has) return null;
      var $sel = $page.find('.pf-acct-select');
      $sel.empty();
      list.forEach(function (a) {
        $sel.append('<option value="' + a.id + '">#' + a.id + ' - ' + App.esc(a.label) + ' (' + App.size(a.account_size) + ', ' + App.esc(a.phase_label) + ')</option>');
      });
      $sel.val(App.acctId);
      try { $sel.selectmenu('refresh'); } catch (e) { /* not enhanced yet */ }
      $sel.off('change.pf').on('change.pf', function () {
        App.acctId = Number(this.value);
        try { localStorage.setItem('pf_acct', App.acctId); } catch (e) { /* ignore */ }
        reload();
      });
      return App.account();
    }, function (err) { App.fail(err); return null; });
  };
  App.noAcctHtml = function () {
    return App.empty('No trading account yet', 'Buy a challenge to unlock your trading dashboard.',
      '<a href="#challenges" class="ui-btn ui-btn-inline pf-primary">Choose a challenge</a>');
  };

  /* ------------------------------------------------------ live prices */
  App.refreshPrices = function () {
    return $.getJSON('/api/prices').done(function (d) {
      var old = App.prices;
      App.prices = d.prices;
      $(document).trigger('pf:prices', [old]);
    });
  };
  App.renderTicker = function ($el, syms, old) {
    if (!$el.length || !Object.keys(App.prices).length) return;
    syms = syms || Object.keys(App.prices);
    $el.html(syms.map(function (s) {
      var p = App.prices[s]; if (!p) return '';
      var flash = old && old[s] && old[s].price !== p.price ? (p.price > old[s].price ? ' pf-flash-up' : ' pf-flash-down') : '';
      return '<div class="pf-tick' + flash + '"><div class="s"><span>' + s.slice(0, 3) + '/' + s.slice(3) + '</span>' +
        '<span class="pf-badge ' + (p.source === 'live' ? 'pf-live' : 'pf-sim') + '" title="' + (p.source === 'live' ? 'Live market price' : 'Simulated price around a reference rate') + '">' + (p.source === 'live' ? 'LIVE' : 'SIM') + '</span></div>' +
        '<div class="p">' + App.fmtPrice(s, p.price) + '</div><div class="c ' + App.cls(p.change) + '">' + (p.change >= 0 ? '+' : '') + p.change.toFixed(2) + '%</div></div>';
    }).join(''));
  };
  $(document).on('pf:prices', function (e, old) {
    $(':mobile-pagecontainer').find('.ui-page-active .pf-ticker').each(function () { App.renderTicker($(this), null, old); });
  });

  /* ------------------------------------------------ notification badge */
  App.paintBell = function () {
    var n = App._unread || 0;
    $('.pf-count').text(n > 99 ? '99+' : n).toggleClass('pf-zero', !n);
  };
  App.refreshBell = function () {
    if (!App.token) { App._unread = 0; App.paintBell(); return; }
    App.api('GET', '/notifications/count').done(function (d) { App._unread = d.unread; App.paintBell(); });
  };

  /* ------------------------------------------------------- start up */
  App.boot = function () {
    // deep link to a protected page without a session -> login first
    var h = location.hash;
    if (h && /^#[\w-]+$/.test(h)) {
      var $t = $(h);
      if ($t.length && $t.attr('data-pf-auth') === '1' && !App.token) { App.afterLogin = h; location.hash = '#login'; }
      else if ($t.length && $t.attr('data-pf-role') === 'admin' && !App.isAdmin()) { location.hash = '#home'; }
    }
    $.mobile.initializePage();
    App.refreshPrices();
    setInterval(function () { if (!document.hidden) App.refreshPrices(); }, 3000);
    App.refreshBell();
    setInterval(function () { if (!document.hidden) App.refreshBell(); }, 15000);
    // verify the stored session is still valid
    if (App.token) App.api('GET', '/auth/me').done(function (u) { App.setSession(App.token, u); });
  };
})(window, jQuery);
