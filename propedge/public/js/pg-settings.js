/* pg-settings.js - Settings: profile, password, delete account */
(function (window, $, App) {
  'use strict';

  App.page('settings', {
    init: function ($p) {
      $p.find('#stProfileForm').on('submit', function (e) {
        e.preventDefault();
        $p.find('#stMsg').removeClass('pf-err pf-okmsg').text('');
        App.api('PUT', '/auth/me', { name: $p.find('#stName').val().trim(), phone: $p.find('#stPhone').val().trim(), country: $p.find('#stCountry').val() })
          .done(function (u) { App.setSession(App.token, u); $p.find('#stMsg').addClass('pf-okmsg').text('Profile updated'); App.renderChrome($p); })
          .fail(function (err) { $p.find('#stMsg').addClass('pf-err').text(err.message); });
      });
      $p.find('#stPassForm').on('submit', function (e) {
        e.preventDefault();
        $p.find('#stPassMsg').removeClass('pf-err pf-okmsg').text('');
        App.api('PUT', '/auth/password', { current: $p.find('#stCurPass').val(), password: $p.find('#stNewPass').val() })
          .done(function () { $p.find('#stPassMsg').addClass('pf-okmsg').text('Password updated'); $p.find('#stPassForm')[0].reset(); })
          .fail(function (err) { $p.find('#stPassMsg').addClass('pf-err').text(err.message); });
      });
      $p.on('click', '#stDelBtn', function (e) {
        e.preventDefault();
        $p.find('#stDelMsg').text('');
        if (!confirm('This permanently deletes your account, trades and journal. Continue?')) return;
        App.api('DELETE', '/auth/me', { password: $p.find('#stDelPass').val() })
          .done(function () { App.toast('Account deleted', 'ok'); App.logout(); })
          .fail(function (err) { $p.find('#stDelMsg').text(err.message); });
      });
    },
    show: function ($p) {
      $p.find('#stMsg,#stPassMsg,#stDelMsg').text('');
      $p.find('#stName').val(App.user.name); $p.find('#stPhone').val(App.user.phone); $p.find('#stCountry').val(App.user.country); $p.find('#stEmail').val(App.user.email);
      $p.find('#stPassForm')[0].reset(); $p.find('#stDelPass').val('');
    }
  });
})(window, jQuery, window.App);
