/* pg-notifications.js - Notifications: list, mark read, delete */
(function (window, $, App) {
  'use strict';

  function row(n) {
    return '<div class="pf-item pf-bell-row" data-id="' + n.id + '">' +
      '<span class="pf-dot' + (n.read ? ' read' : '') + (n.type === 'warning' ? ' warning' : n.type === 'violation' ? ' violation' : '') + '"></span>' +
      '<div style="flex:1;min-width:0;"><h3>' + App.esc(n.title) + '</h3><p class="pf-entry-body pf-small">' + App.esc(n.message) + '</p><span class="pf-muted pf-small">' + App.fmtDateTime(n.created_at) + '</span></div>' +
      '<a href="#" class="ui-btn ui-mini pf-danger ui-btn-icon-notext ui-icon-delete ui-btn-inline pf-ndel" data-id="' + n.id + '"></a>' +
      '</div>';
  }

  function load($p) {
    App.api('GET', '/notifications').done(function (list) {
      $p.find('#ntList').html(list.length ? list.map(row).join('') : App.empty('No notifications', "You're all caught up."));
    });
  }

  App.page('notifications', {
    init: function ($p) {
      $p.on('click', '#ntReadAll', function (e) {
        e.preventDefault();
        App.api('POST', '/notifications/read-all').done(function () { App._unread = 0; App.paintBell(); load($p); });
      });
      $p.on('click', '.pf-item', function () {
        var id = Number($(this).data('id'));
        App.api('PUT', '/notifications/' + id + '/read').done(function () { $(this).find('.pf-dot').addClass('read'); App.refreshBell(); }.bind(this));
      });
      $p.on('click', '.pf-ndel', function (e) {
        e.preventDefault(); e.stopPropagation();
        var id = Number($(this).data('id'));
        App.api('DELETE', '/notifications/' + id).done(function () { load($p); App.refreshBell(); });
      });
    },
    show: function ($p) { load($p); App.refreshBell(); }
  });
})(window, jQuery, window.App);
