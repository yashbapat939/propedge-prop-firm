/* pg-auth.js - Login / Register */
(function (window, $, App) {
  'use strict';

  function afterLogin() {
    var to = App.afterLogin || '#dashboard';
    App.afterLogin = null;
    App.go(to);
  }

  App.page('login', {
    init: function ($p) {
      $p.find('#loginForm').on('submit', function (e) {
        e.preventDefault();
        var $btn = $p.find('button[type=submit]');
        $p.find('#liMsg').text('');
        App.busy($btn, true, 'Logging in...');
        App.api('POST', '/auth/login', { email: $p.find('#liEmail').val().trim(), password: $p.find('#liPass').val() })
          .done(function (d) {
            App.setSession(d.token, d.user);
            App.toast('Welcome back, ' + d.user.name.split(' ')[0], 'ok');
            afterLogin();
          })
          .fail(function (err) { $p.find('#liMsg').text(err.message); })
          .always(function () { App.busy($btn, false); });
      });
    },
    show: function ($p) { $p.find('#liMsg').text(''); if (!$p.find('#liRemember').prop('checked')) $p.find('#liRemember').prop('checked', true); }
  });

  App.page('register', {
    init: function ($p) {
      $p.find('#regForm').on('submit', function (e) {
        e.preventDefault();
        var $btn = $p.find('button[type=submit]');
        $p.find('#reMsg').text('');
        var body = {
          name: $p.find('#reName').val().trim(), email: $p.find('#reEmail').val().trim(),
          phone: $p.find('#rePhone').val().trim(), country: $p.find('#reCountry').val(),
          password: $p.find('#rePass').val(), confirm: $p.find('#reConfirm').val(),
          terms: $p.find('#reTerms').prop('checked')
        };
        if (body.password !== body.confirm) { $p.find('#reMsg').text('Passwords do not match'); return; }
        App.busy($btn, true, 'Creating account...');
        App.api('POST', '/auth/register', body)
          .done(function (d) {
            App.setSession(d.token, d.user);
            App.toast('Account created - welcome to PropEdge', 'ok');
            afterLogin();
          })
          .fail(function (err) { $p.find('#reMsg').text(err.message); })
          .always(function () { App.busy($btn, false); });
      });
    },
    show: function ($p) { $p.find('#reMsg').text(''); }
  });
})(window, jQuery, window.App);
