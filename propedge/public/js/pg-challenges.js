/* pg-challenges.js - Challenge plans list + filter, and Checkout / payment */
(function (window, $, App) {
  'use strict';

  var allPlans = [];

  function planCard(c) {
    return '<div class="pf-card pf-plan">' +
      '<div class="pf-plan-top"><h3>' + App.esc(c.name) + '</h3><span class="pf-chip">' + App.esc(c.type) + '</span></div>' +
      '<div class="pf-plan-size">' + App.size(c.account_size) + '</div>' +
      '<dl class="pf-specs">' +
      '<div><dt>Profit target</dt><dd>' + (c.profit_target ? App.pct(c.profit_target) : 'None') + (c.profit_target_2 ? ' / ' + App.pct(c.profit_target_2) : '') + '</dd></div>' +
      '<div><dt>Daily loss</dt><dd>' + App.pct(c.daily_loss) + '</dd></div>' +
      '<div><dt>Max drawdown</dt><dd>' + App.pct(c.max_drawdown) + '</dd></div>' +
      '<div><dt>Leverage</dt><dd>1:' + c.leverage + '</dd></div>' +
      '<div><dt>Min trading days</dt><dd>' + (c.min_days || 'None') + '</dd></div>' +
      '<div><dt>Profit split</dt><dd>' + App.pct(c.profit_split, 0) + '</dd></div>' +
      '<div><dt>Payout frequency</dt><dd>On request</dd></div>' +
      '<div><dt>Instruments</dt><dd>FX, Gold, Silver, Crypto</dd></div>' +
      '</dl>' +
      '<div class="pf-plan-price">One-time fee <b>' + App.money(c.price) + '</b></div>' +
      '<a href="#" class="ui-btn pf-primary ui-btn-inline pf-buy" data-id="' + c.id + '">Buy challenge</a>' +
      '</div>';
  }

  function renderPlans($p, type) {
    var list = type === 'all' ? allPlans : allPlans.filter(function (c) { return c.type === type; });
    $p.find('#planGrid').html(list.length ? list.map(planCard).join('') : App.empty('No plans in this category', ''));
  }

  App.page('challenges', {
    init: function ($p) {
      $p.on('click', '#typeFilter a', function (e) {
        e.preventDefault();
        $p.find('#typeFilter a').removeClass('ui-btn-active');
        $(this).addClass('ui-btn-active');
        renderPlans($p, $(this).data('val'));
      });
      $p.on('click', '.pf-buy', function (e) {
        e.preventDefault();
        App.checkoutPlan = Number($(this).data('id'));
        App.go('#checkout');
      });
    },
    show: function ($p) {
      $p.find('#planGrid').html('<div class="pf-loading">Loading plans...</div>');
      App.api('GET', '/challenges').done(function (list) {
        allPlans = list;
        renderPlans($p, $p.find('#typeFilter .ui-btn-active').data('val') || 'all');
      }).fail(function () { $p.find('#planGrid').html(App.empty('Could not load plans', '')); });
    }
  });

  /* --------------------------------------------------------- checkout */
  var plan = null, coupon = { discount: 0, code: null };

  function refreshTotals($p) {
    if (!plan) return;
    $p.find('#coFee').text(App.money(plan.price));
    $p.find('#coDisc').text('-' + App.money(coupon.discount));
    $p.find('#coTotal').text(App.money(Math.max(0, plan.price - coupon.discount)));
  }

  App.page('checkout', {
    init: function ($p) {
      $p.on('click', '#coGateway a', function (e) {
        e.preventDefault();
        $p.find('#coGateway a').removeClass('ui-btn-active'); $(this).addClass('ui-btn-active');
        $p.find('.gw').removeClass('on');
        $p.find('#gw-' + $(this).data('val')).addClass('on');
      });
      $p.find('#coCardNum').on('input', function () {
        this.value = this.value.replace(/[^\d]/g, '').slice(0, 16).replace(/(.{4})/g, '$1 ').trim();
      });
      $p.on('click', '#coApply', function (e) {
        e.preventDefault();
        var code = $p.find('#coCoupon').val().trim();
        if (!code) { coupon = { discount: 0, code: null }; refreshTotals($p); return; }
        App.api('POST', '/coupons/validate', { challenge_id: plan.id, coupon: code })
          .done(function (d) { coupon = d; $p.find('#coCouponMsg').removeClass('pf-err').addClass('pf-okmsg').text('Coupon applied: -' + App.money(d.discount)); refreshTotals($p); })
          .fail(function (err) { coupon = { discount: 0, code: null }; $p.find('#coCouponMsg').removeClass('pf-okmsg').addClass('pf-err').text(err.message); refreshTotals($p); });
      });
      $p.on('click', '#coPay', function (e) {
        e.preventDefault();
        $p.find('#coMsg').text('');
        if (!$p.find('#coTerms').prop('checked')) { $p.find('#coMsg').text('Please accept the Terms & Risk Disclosure'); return; }
        var gw = $p.find('#coGateway .ui-btn-active').data('val');
        var body = { challenge_id: plan.id, coupon: coupon.code, gateway: gw, terms: true };
        if (gw === 'card') body.last4 = $p.find('#coCardNum').val().replace(/\s/g, '').slice(-4);
        else if (gw === 'upi') body.reference = $p.find('#coUpi').val().trim();
        else if (gw === 'paypal') body.reference = $p.find('#coPaypal').val().trim();
        else if (gw === 'usdt') body.reference = $p.find('#coUsdt').val().trim();
        var $btn = $(this);
        App.busy($btn, true, 'Processing payment...');
        App.api('POST', '/checkout', body)
          .done(function (d) {
            App.toast('Payment successful - account #' + d.account.id + ' is live', 'ok');
            App.checkoutPlan = null;
            App.go('#dashboard');
          })
          .fail(function (err) { $p.find('#coMsg').text(err.message); })
          .always(function () { App.busy($btn, false); });
      });
    },
    show: function ($p) {
      plan = null; coupon = { discount: 0, code: null };
      $p.find('#coCoupon').val(''); $p.find('#coCouponMsg').text('').removeClass('pf-okmsg pf-err');
      $p.find('#coTerms').prop('checked', false); $p.find('#coMsg').text('');
      if (!App.checkoutPlan) { $p.find('#checkoutBody').addClass('pf-hidden'); $p.find('#coEmpty').removeClass('pf-hidden'); return; }
      $p.find('#checkoutBody').removeClass('pf-hidden'); $p.find('#coEmpty').addClass('pf-hidden');
      App.api('GET', '/challenges').done(function (list) {
        plan = list.find(function (c) { return c.id === App.checkoutPlan; });
        if (!plan) { $p.find('#checkoutBody').addClass('pf-hidden'); $p.find('#coEmpty').removeClass('pf-hidden'); return; }
        $p.find('#coSummary').html('<div class="pf-item-head"><div><h3>' + App.esc(plan.name) + '</h3><span class="pf-muted pf-small">' + App.size(plan.account_size) + ' &middot; ' + App.esc(plan.type) + '</span></div><span class="pf-badge pf-info">' + App.pct(plan.profit_split, 0) + ' split</span></div>');
        refreshTotals($p);
      });
    }
  });
})(window, jQuery, window.App);
