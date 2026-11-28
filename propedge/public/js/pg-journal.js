/* pg-journal.js - Journal: add / edit / delete entries, optional screenshot + account link */
(function (window, $, App) {
  'use strict';

  var pendingShot = null;

  function entryHtml(e) {
    var acct = e.account_id ? App.accounts.find(function (a) { return a.id === e.account_id; }) : null;
    return '<div class="pf-item" data-id="' + e.id + '" data-search="' + App.esc((e.title + ' ' + e.notes).toLowerCase()) + '">' +
      '<div class="pf-item-head"><div><h3>' + App.esc(e.title) + '</h3><span class="pf-muted pf-small">' + App.fmtDateTime(e.created_at) + (acct ? ' &middot; #' + acct.id + ' ' + App.esc(acct.label) : '') + '</span></div>' + App.badge(e.tag, e.tag.toLowerCase()) + '</div>' +
      '<p class="pf-entry-body">' + App.esc(e.notes) + '</p>' +
      (e.screenshot ? '<img class="pf-shot" src="' + e.screenshot + '">' : '') +
      '<div class="pf-actions"><a href="#" class="ui-btn ui-mini ui-btn-inline pf-edit" data-id="' + e.id + '">Edit</a><a href="#" class="ui-btn ui-mini pf-danger ui-btn-inline pf-del" data-id="' + e.id + '">Delete</a></div>' +
      '</div>';
  }

  function reload($p) {
    App.api('GET', '/journal').done(function (list) {
      window._jrCache = list;
      $p.find('#jrList').html(list.length ? list.map(entryHtml).join('') : App.empty('No journal entries yet', 'Click "New entry" to write your first one.'));
    });
  }

  function fillAccountSelect($p) {
    var $sel = $p.find('#jrAccount');
    $sel.find('option:gt(0)').remove();
    App.accounts.forEach(function (a) { $sel.append('<option value="' + a.id + '">#' + a.id + ' - ' + App.esc(a.label) + '</option>'); });
  }

  App.page('journal', {
    init: function ($p) {
      $p.find('#jrSearch').on('input', function () {
        var q = this.value.trim().toLowerCase();
        $p.find('#jrList .pf-item').each(function () { $(this).toggle($(this).data('search').indexOf(q) >= 0); });
      });
      $p.on('click', '#jrNew', function (e) {
        e.preventDefault();
        $('#jrForm')[0].reset(); $('#jrId').val(''); $('#jrPopupTitle').text('New journal entry');
        $('#jrShotPrev').empty(); pendingShot = undefined;
        fillAccountSelect($('#journal'));
        $('#jrPopup').popup('open');
      });
      $p.on('click', '.pf-edit', function (e) {
        e.preventDefault();
        var id = Number($(this).data('id')), en = (window._jrCache || []).find(function (x) { return x.id === id; });
        if (!en) return;
        $('#jrForm')[0].reset();
        $('#jrId').val(en.id); $('#jrTitle').val(en.title); $('#jrTag').val(en.tag); $('#jrNotes').val(en.notes);
        fillAccountSelect($('#journal'));
        $('#jrAccount').val(en.account_id || '');
        pendingShot = en.screenshot || null;
        $('#jrShotPrev').html(en.screenshot ? '<img class="pf-shot" src="' + en.screenshot + '">' : '');
        $('#jrPopupTitle').text('Edit journal entry');
        $('#jrPopup').popup('open');
      });
      $p.on('click', '.pf-del', function (e) {
        e.preventDefault();
        var id = Number($(this).data('id'));
        if (!confirm('Delete this journal entry?')) return;
        App.api('DELETE', '/journal/' + id).done(function () { reload($p); }).fail(App.fail);
      });
      $('#jrShot').on('change', function () {
        var f = this.files[0]; if (!f) return;
        if (f.size > 2.5 * 1024 * 1024) { $('#jrMsg').text('Image is too large (max 2.5 MB)'); this.value = ''; return; }
        var reader = new FileReader();
        reader.onload = function () {
          App.api('POST', '/uploads', { data_url: reader.result }).done(function (d) {
            pendingShot = d.url;
            $('#jrShotPrev').html('<img class="pf-shot" src="' + d.url + '">');
          }).fail(function (err) { $('#jrMsg').text(err.message); });
        };
        reader.readAsDataURL(f);
      });
      $('#jrForm').on('submit', function (e) {
        e.preventDefault();
        $('#jrMsg').text('');
        var body = {
          title: $('#jrTitle').val().trim(), tag: $('#jrTag').val(), notes: $('#jrNotes').val().trim(),
          account_id: $('#jrAccount').val() || null
        };
        if (pendingShot !== undefined) body.screenshot = pendingShot;
        var id = $('#jrId').val();
        var req = id ? App.api('PUT', '/journal/' + id, body) : App.api('POST', '/journal', body);
        req.done(function () { $('#jrPopup').popup('close'); App.toast('Journal entry saved', 'ok'); reload($p); })
           .fail(function (err) { $('#jrMsg').text(err.message); });
      });
    },
    show: function ($p) {
      $p.find('#jrSearch').val('');
      App.loadAccounts().then(function () { reload($p); });
    }
  });
})(window, jQuery, window.App);
