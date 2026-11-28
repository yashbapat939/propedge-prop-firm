/* pg-public.js - Home page: featured plan cards pulled from /api/challenges */
(function (window, $, App) {
  'use strict';

  function planCard(c) {
    return '<div class="pf-card pf-plan">' +
      '<div class="pf-plan-top"><h3>' + App.esc(c.name) + '</h3><span class="pf-chip">' + App.esc(c.type) + '</span></div>' +
      '<div class="pf-plan-size">' + App.size(c.account_size) + '</div>' +
      '<dl class="pf-specs">' +
      '<div><dt>Profit target</dt><dd>' + App.pct(c.profit_target) + '</dd></div>' +
      '<div><dt>Daily loss</dt><dd>' + App.pct(c.daily_loss) + '</dd></div>' +
      '<div><dt>Max drawdown</dt><dd>' + App.pct(c.max_drawdown) + '</dd></div>' +
      '<div><dt>Profit split</dt><dd>' + App.pct(c.profit_split, 0) + '</dd></div>' +
      '</dl>' +
      '<div class="pf-plan-price">One-time fee <b>' + App.money(c.price) + '</b></div>' +
      '<a href="#" class="ui-btn pf-primary ui-btn-inline pf-buy" data-id="' + c.id + '">Buy challenge</a>' +
      '</div>';
  }

  App.page('home', {
    init: function ($p) {
      $p.on('click', '.pf-buy', function (e) {
        e.preventDefault();
        App.checkoutPlan = Number($(this).data('id'));
        App.go('#checkout');
      });
    },
    show: function ($p) {
      App.api('GET', '/challenges').done(function (list) {
        var picks = list.filter(function (c) { return ['Standard 10K', 'Pro 50K', 'Rapid 25K'].indexOf(c.name) >= 0; });
        if (!picks.length) picks = list.slice(0, 3);
        $p.find('#homePlans').html(picks.map(planCard).join(''));
      }).fail(function () { $p.find('#homePlans').html(App.empty('Could not load plans', 'Check that the server is running.')); });
    }
  });
})(window, jQuery, window.App);
