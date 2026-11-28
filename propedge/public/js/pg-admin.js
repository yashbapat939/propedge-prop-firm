/* pg-admin.js - Admin panel: overview stats + tabbed management
   Traders, Accounts, Challenges, Coupons, Payments, Payouts, MT5 Integration, Audit Logs.
   All calls hit /api/admin/*.
*/
(function (window, $, App) {
  'use strict';

  var tab = 'traders', cache = {};

  function loadStats($p) {
    App.api('GET', '/admin/stats').done(function (s) {
      $p.find('#adStats').html(
        '<div class="pf-card pf-stat"><label>Traders</label><b>' + s.traders + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Active accounts</label><b>' + s.active_accounts + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Funded accounts</label><b>' + s.funded_accounts + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Failed accounts</label><b>' + s.failed_accounts + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Challenges sold today</label><b>' + s.challenges_today + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Revenue</label><b>' + App.money(s.revenue) + '</b></div>' +
        '<div class="pf-card pf-stat"><label>Pending payouts</label><b>' + s.pending_payouts + '</b></div>'
      );
    });
  }

  /* --------------------------------------------------------- traders */
  function paneTraders($p) {
    App.api('GET', '/admin/users').done(function (list) {
      cache.traders = list;
      var rows = list.map(function (u) {
        return '<tr data-id="' + u.id + '"><td>' + App.esc(u.name) + '</td><td>' + App.esc(u.email) + '</td><td>' + App.esc(u.country) + '</td><td>' + u.accounts + '</td><td>' + App.statusBadge(u.status) + '</td>' +
          '<td><a href="#" class="ui-btn ui-mini ui-btn-inline pf-tg" data-id="' + u.id + '">' + (u.status === 'active' ? 'Suspend' : 'Activate') + '</a>' +
          '<a href="#" class="ui-btn ui-mini pf-danger ui-btn-inline pf-udel" data-id="' + u.id + '">Delete</a></td></tr>';
      }).join('');
      $p.find('#adPane').html('<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>Name</th><th>Email</th><th>Country</th><th>Accts</th><th>Status</th><th></th></tr></thead><tbody>' + (rows || '<tr><td colspan="6"><div class="pf-empty">No traders</div></td></tr>') + '</tbody></table></div>');
    });
  }

  /* -------------------------------------------------------- accounts */
  function paneAccounts($p) {
    App.api('GET', '/admin/accounts').done(function (list) {
      var rows = list.map(function (a) {
        var prov = a.provisioning_status || (a.status === 'pending_setup' ? 'PENDING_MT5_SETUP' : 'ACTIVE');
        var provBadge = prov === 'PENDING_MT5_SETUP' ? App.badge('Pending MT5', 'warning') : App.badge(prov, 'safe');
        return '<tr><td>#' + a.id + '</td><td>' + App.esc(a.user_email) + '</td><td><b>' + a.login + '</b></td><td>' + App.size(a.account_size) + '</td><td>' + App.money(a.equity) + '</td><td>' + App.pct(a.daily_used_pct, 0) + '</td><td>' + App.pct(a.drawdown_used_pct, 0) + '</td><td>' + provBadge + '</td><td>' + App.statusBadge(a.status) + '</td></tr>';
      }).join('');
      $p.find('#adPane').html('<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>ID</th><th>Trader</th><th>Login</th><th>Size</th><th>Equity</th><th>Daily</th><th>Drawdown</th><th>Provisioning</th><th>Status</th></tr></thead><tbody>' + (rows || '<tr><td colspan="9"><div class="pf-empty">No accounts</div></td></tr>') + '</tbody></table></div>');
    });
  }

  /* ------------------------------------------------------ challenges */
  function paneChallenges($p) {
    App.api('GET', '/admin/challenges').done(function (list) {
      cache.challenges = list;
      var rows = list.map(function (c) {
        return '<tr data-id="' + c.id + '"><td>' + App.esc(c.name) + '</td><td>' + c.type + '</td><td>' + App.size(c.account_size) + '</td><td>' + App.money(c.price) + '</td><td>' + App.pct(c.profit_target) + '</td><td>' + (c.active === false ? App.badge('Hidden', 'failed') : App.badge('Active', 'safe')) + '</td>' +
          '<td><a href="#" class="ui-btn ui-mini ui-btn-inline pf-chedit" data-id="' + c.id + '">Edit</a><a href="#" class="ui-btn ui-mini pf-danger ui-btn-inline pf-chdel" data-id="' + c.id + '">Delete</a></td></tr>';
      }).join('');
      $p.find('#adPane').html(
        '<div class="pf-actions"><a href="#" class="ui-btn pf-primary ui-btn-inline" id="adChNew">New challenge</a></div>' +
        '<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Price</th><th>Target</th><th>Status</th><th></th></tr></thead><tbody>' + (rows || '<tr><td colspan="7"><div class="pf-empty">No challenges</div></td></tr>') + '</tbody></table></div>'
      );
    });
  }
  function openChallengeForm(c) {
    $('#adChForm')[0].reset(); $('#adChMsg').text('');
    if (c) {
      $('#adChTitle').text('Edit challenge'); $('#adChId').val(c.id);
      $('#adChName').val(c.name); $('#adChType').val(c.type); $('#adChSize').val(c.account_size); $('#adChPrice').val(c.price);
      $('#adChTarget').val(c.profit_target); $('#adChTarget2').val(c.profit_target_2); $('#adChDaily').val(c.daily_loss); $('#adChDd').val(c.max_drawdown);
      $('#adChLev').val(c.leverage); $('#adChSplit').val(c.profit_split); $('#adChDays').val(c.min_days); $('#adChActive').prop('checked', c.active !== false);
    } else {
      $('#adChTitle').text('New challenge'); $('#adChId').val(''); $('#adChActive').prop('checked', true);
    }
    $('#adChPopup').popup('open');
  }

  /* ---------------------------------------------------------- coupons */
  function paneCoupons($p) {
    App.api('GET', '/admin/coupons').done(function (list) {
      cache.coupons = list;
      var rows = list.map(function (c) {
        return '<tr data-id="' + c.id + '"><td>' + App.esc(c.code) + '</td><td>' + (c.type === 'fixed' ? App.money(c.value) : c.value + '%') + '</td><td>' + c.used + (c.max_uses ? ' / ' + c.max_uses : '') + '</td><td>' + (c.expires_at ? App.fmtDate(c.expires_at) : '-') + '</td><td>' + (c.active === false ? App.badge('Off', 'failed') : App.badge('On', 'safe')) + '</td>' +
          '<td><a href="#" class="ui-btn ui-mini ui-btn-inline pf-coedit" data-id="' + c.id + '">Edit</a><a href="#" class="ui-btn ui-mini pf-danger ui-btn-inline pf-codel" data-id="' + c.id + '">Delete</a></td></tr>';
      }).join('');
      $p.find('#adPane').html(
        '<div class="pf-actions"><a href="#" class="ui-btn pf-primary ui-btn-inline" id="adCoNew">New coupon</a></div>' +
        '<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>Code</th><th>Discount</th><th>Uses</th><th>Expires</th><th>Status</th><th></th></tr></thead><tbody>' + (rows || '<tr><td colspan="6"><div class="pf-empty">No coupons</div></td></tr>') + '</tbody></table></div>'
      );
    });
  }
  function openCouponForm(c) {
    $('#adCoForm')[0].reset(); $('#adCoMsg').text('');
    var $sel = $('#adCoChallenge'); $sel.find('option:gt(0)').remove();
    (cache.challenges || []).forEach(function (ch) { $sel.append('<option value="' + ch.id + '">' + App.esc(ch.name) + '</option>'); });
    if (c) {
      $('#adCoTitle').text('Edit coupon'); $('#adCoId').val(c.id); $('#adCoCode').val(c.code); $('#adCoType').val(c.type); $('#adCoValue').val(c.value);
      $('#adCoMax').val(c.max_uses || 0); $('#adCoExp').val(c.expires_at ? c.expires_at.slice(0, 10) : ''); $sel.val(c.challenge_id || ''); $('#adCoActive').prop('checked', c.active !== false);
    } else {
      $('#adCoTitle').text('New coupon'); $('#adCoId').val(''); $('#adCoActive').prop('checked', true);
    }
    $('#adCoPopup').popup('open');
  }

  /* --------------------------------------------------------- payments */
  function panePayments($p) {
    App.api('GET', '/admin/payments').done(function (list) {
      var rows = list.map(function (pm) {
        return '<tr><td>' + App.fmtDateTime(pm.created_at) + '</td><td>' + App.esc(pm.user_email) + '</td><td>' + App.esc(pm.plan_name) + '</td><td>' + App.money(pm.amount) + '</td><td>' + pm.gateway.toUpperCase() + '</td><td>' + App.statusBadge(pm.status) + '</td></tr>';
      }).join('');
      $p.find('#adPane').html('<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>Date</th><th>Trader</th><th>Plan</th><th class="r">Amount</th><th>Method</th><th>Status</th></tr></thead><tbody>' + (rows || '<tr><td colspan="6"><div class="pf-empty">No payments yet</div></td></tr>') + '</tbody></table></div>');
    });
  }

  /* ---------------------------------------------------------- payouts */
  function panePayouts($p) {
    App.api('GET', '/admin/payouts').done(function (list) {
      var rows = list.map(function (p) {
        var opts = ['pending', 'under_review', 'processing', 'paid', 'rejected'].map(function (s) {
          return '<option value="' + s + '"' + (p.status === s ? ' selected' : '') + '>' + s.replace('_', ' ') + '</option>';
        }).join('');
        return '<tr><td>' + App.fmtDateTime(p.created_at) + '</td><td>' + App.esc(p.user_email) + '</td><td>#' + p.account_id + '</td><td class="r"><b>' + App.money(p.amount) + '</b></td><td>' + p.method.toUpperCase() + '<br><small class="pf-muted">' + App.esc(p.details) + '</small></td>' +
          '<td><select class="pf-postatus" data-id="' + p.id + '">' + opts + '</select></td></tr>';
      }).join('');
      $p.find('#adPane').html('<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>Date</th><th>Trader</th><th>Account</th><th class="r">Amount</th><th>Method &amp; Details</th><th>Status</th></tr></thead><tbody>' + (rows || '<tr><td colspan="6"><div class="pf-empty">No payouts requested</div></td></tr>') + '</tbody></table></div>');
    });
  }

  /* -------------------------------------------------- MT5 Integration Center */
  function paneMT5($p) {
    App.api('GET', '/admin/mt5/overview').done(function (stats) {
      App.api('GET', '/admin/mt5/configuration').done(function (cfg) {
        var isMock = cfg.provider === 'mock';
        var statusCls = stats.connectionStatus === 'CONNECTED' ? 'safe' : (isMock ? 'info' : 'warning');

        // 1. Overview
        var html = '<div class="pf-card" style="margin-bottom:14px;"><h3>1. Integration Overview</h3>' +
          '<div class="pf-grid pf-stats">' +
            '<div class="pf-card pf-stat"><label>Selected Provider</label><b>' + App.esc((cfg.provider || 'MOCK').toUpperCase()) + '</b></div>' +
            '<div class="pf-card pf-stat"><label>Integration Mode</label><b>' + App.esc(stats.integrationMode || 'NOT CONFIGURED') + '</b></div>' +
            '<div class="pf-card pf-stat"><label>API Connection</label><b>' + App.badge(stats.connectionStatus || 'DISCONNECTED', statusCls) + '</b></div>' +
            '<div class="pf-card pf-stat"><label>MT5 Server</label><b>' + App.esc(cfg.server || 'Not configured') + '</b></div>' +
            '<div class="pf-card pf-stat"><label>Connected Accts</label><b>' + (stats.connectedAccounts || 0) + '</b></div>' +
            '<div class="pf-card pf-stat"><label>Disconnected Accts</label><b>' + (stats.disconnectedAccounts || 0) + '</b></div>' +
            '<div class="pf-card pf-stat"><label>Pending Provisioning</label><b>' + (stats.pendingAccounts || 0) + '</b></div>' +
            '<div class="pf-card pf-stat"><label>Last Sync</label><b>' + (stats.lastSyncTime ? App.fmtDateTime(stats.lastSyncTime) : 'Never') + '</b></div>' +
            '<div class="pf-card pf-stat"><label>Provisioning Failures</label><b>' + (stats.failedProvisioning || 0) + '</b></div>' +
          '</div></div>';

        if (isMock) {
          html += '<div class="pf-demo" style="margin-bottom:14px;"><b>Simulation Mode Active (MOCK / DEMO):</b> PropEdge operates safely without live MetaApi credentials. Configure and test MetaApi below after deployment.</div>';
        }

        // 2. Provider Settings + 3. API Credentials + 4. Broker Configuration + 5. Account Provisioning
        html += '<div class="pf-card" style="margin-bottom:14px;">' +
          '<h3>2. Provider Settings, 3. API Credentials &amp; 4. Broker Configuration</h3>' +
          '<form id="mt5CfgForm">' +
            '<div class="pf-two">' +
              '<div class="pf-field"><label>Provider</label>' +
                '<select id="mt5Provider">' +
                  '<option value="mock"' + (cfg.provider === 'mock' ? ' selected' : '') + '>Mock Provider (Simulated)</option>' +
                  '<option value="metaapi"' + (cfg.provider === 'metaapi' ? ' selected' : '') + '>MetaApi Cloud (Official API)</option>' +
                  '<option value="custom_broker"' + (cfg.provider === 'custom_broker' ? ' selected' : '') + '>Custom Broker API</option>' +
                  '<option value="mt5manager"' + (cfg.provider === 'mt5manager' ? ' selected' : '') + '>MT5 Manager API</option>' +
                '</select>' +
              '</div>' +
              '<div class="pf-field"><label>Environment</label>' +
                '<select id="mt5Env">' +
                  '<option value="DEMO"' + (cfg.environment === 'DEMO' ? ' selected' : '') + '>DEMO</option>' +
                  '<option value="LIVE"' + (cfg.environment === 'LIVE' ? ' selected' : '') + '>LIVE (Requires Confirmation)</option>' +
                '</select>' +
              '</div>' +
            '</div>' +

            '<div class="pf-two">' +
              '<div class="pf-field"><label>MetaApi Account ID (UUID)</label>' +
                '<input type="text" id="mt5AccountId" value="' + App.esc(cfg.accountId || '') + '" placeholder="e.g. 7f2a1b9c-4e8d-4f3a-bc12-9876543210ab">' +
              '</div>' +
              '<div class="pf-field"><label>MetaApi Base URL</label>' +
                '<input type="text" id="mt5BaseUrl" value="' + App.esc(cfg.baseUrl || 'https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai') + '">' +
              '</div>' +
            '</div>' +

            '<div class="pf-two">' +
              '<div class="pf-field"><label>MetaApi API Token <a href="#" class="pf-toggle-secret" data-target="#mt5Token" style="font-size:11px;margin-left:6px;">Show/Hide</a></label>' +
                '<input type="password" id="mt5Token" placeholder="' + (cfg.tokenMasked ? App.esc(cfg.tokenMasked) + ' (encrypted)' : 'Enter MetaApi API token') + '">' +
              '</div>' +
              '<div class="pf-field"><label>Webhook Secret <a href="#" class="pf-toggle-secret" data-target="#mt5WebhookSecret" style="font-size:11px;margin-left:6px;">Show/Hide</a></label>' +
                '<input type="password" id="mt5WebhookSecret" placeholder="' + (cfg.webhookSecretMasked ? App.esc(cfg.webhookSecretMasked) + ' (encrypted)' : 'Enter Webhook Secret') + '">' +
              '</div>' +
            '</div>' +

            '<div class="pf-two">' +
              '<div class="pf-field"><label>Broker Name</label><input type="text" id="mt5Broker" value="' + App.esc(cfg.brokerName || '') + '" placeholder="e.g. XM Global"></div>' +
              '<div class="pf-field"><label>MT5 Server Name</label><input type="text" id="mt5Server" value="' + App.esc(cfg.server || '') + '" placeholder="e.g. XMGlobal-MT5 6"></div>' +
            '</div>' +

            '<div class="pf-two">' +
              '<div class="pf-field"><label>Account Group</label><input type="text" id="mt5Group" value="' + App.esc(cfg.accountGroup || 'demo\\forex') + '"></div>' +
              '<div class="pf-field"><label>Trading Symbols</label><input type="text" id="mt5Symbols" value="' + App.esc(cfg.tradingSymbols || 'EURUSD,GBPUSD,XAUUSD,XAGUSD,BTCUSD,ETHUSD') + '"></div>' +
            '</div>' +

            '<div class="pf-two">' +
              '<div class="pf-field"><label>Account Currency</label><select id="mt5Currency"><option value="USD"' + (cfg.currency === 'USD' ? ' selected' : '') + '>USD</option><option value="EUR"' + (cfg.currency === 'EUR' ? ' selected' : '') + '>EUR</option><option value="GBP"' + (cfg.currency === 'GBP' ? ' selected' : '') + '>GBP</option></select></div>' +
              '<div class="pf-field"><label>Default Leverage</label><input type="number" id="mt5Leverage" value="' + (cfg.defaultLeverage || 100) + '"></div>' +
            '</div>' +

            '<div class="pf-two">' +
              '<div class="pf-field"><label>Default Balance</label><input type="number" id="mt5DefBalance" value="' + (cfg.defaultBalance || 10000) + '"></div>' +
              '<div class="pf-field"><label>Provisioning Retry Count</label><input type="number" id="mt5RetryCount" value="' + (cfg.retryCount != null ? cfg.retryCount : 3) + '"></div>' +
            '</div>' +

            '<div class="pf-field pf-check"><input type="checkbox" id="mt5AutoProv"' + (cfg.autoProvisioning ? ' checked' : '') + '><label for="mt5AutoProv">Enable Automatic Provisioning (only active after account creation capability is verified)</label></div>' +
            '<div class="pf-field pf-check"><input type="checkbox" id="mt5AdminAssisted"' + (cfg.adminAssistedProvisioning ? ' checked' : '') + '><label for="mt5AdminAssisted">Enable Admin-Assisted Account Assignment</label></div>' +

            '<div class="pf-msg" id="mt5CfgMsg"></div>' +
            '<div id="mt5TestResult" style="margin-top:10px;"></div>' +

            '<div class="pf-actions" style="margin-top:14px;">' +
              '<button type="submit" class="ui-btn pf-primary ui-btn-inline">Save Configuration</button>' +
              '<a href="#" class="ui-btn ui-btn-inline" id="btnTestMT5">Test Connection</a>' +
              '<a href="#" class="ui-btn ui-btn-inline" id="btnEnableMT5">Enable Integration</a>' +
              '<a href="#" class="ui-btn ui-btn-inline" id="btnDisableMT5">Disable Integration</a>' +
              '<a href="#" class="ui-btn pf-danger ui-btn-inline" id="btnDisconnectMT5">Disconnect</a>' +
            '</div>' +
          '</form>' +
        '</div>';

        // 5. Account Provisioning & 6. Trading Synchronization
        html += '<div class="pf-card" style="margin-bottom:14px;">' +
          '<h3>5. Account Provisioning &amp; 6. Trading Synchronization</h3>' +
          '<div id="mt5AccountsTable"><div class="pf-loading">Loading accounts...</div></div>' +
        '</div>';

        // 7. Connection Logs & 8. Integration Health
        html += '<div class="pf-card" style="margin-bottom:14px;">' +
          '<h3>7. Connection Logs &amp; 8. Integration Health</h3>' +
          '<div class="pf-muted pf-small" style="margin-bottom:8px;">Stale Accounts: ' + ((stats.health && stats.health.staleAccounts) || 0) + ' &middot; Sync Logs: ' + ((stats.health && stats.health.syncLogsCount) || 0) + ' &middot; Provisioning Jobs: ' + ((stats.health && stats.health.provisioningJobsCount) || 0) + '</div>' +
          '<div id="mt5LogsTable"><div class="pf-loading">Loading logs...</div></div>' +
        '</div>';

        $p.find('#adPane').html(html);

        App.api('GET', '/admin/mt5/accounts').done(function (accounts) {
          var acctRows = accounts.map(function (a) {
            var prov = a.provisioning_status || (a.status === 'pending_setup' ? 'PENDING_MT5_SETUP' : 'ACTIVE');
            var isPending = prov === 'PENDING_MT5_SETUP' || prov === 'PROVISIONING';
            var provBadge = isPending ? App.badge(prov, 'warning') : App.badge(prov, 'safe');
            var healthBadge = a.health ? App.badge(a.health.status, a.health.healthy ? 'safe' : 'warning') : '';

            return '<tr>' +
              '<td>#' + a.id + '</td>' +
              '<td>' + App.esc(a.user_email) + '</td>' +
              '<td><b>' + App.esc(a.login) + '</b></td>' +
              '<td>' + App.esc(a.server || 'Awaiting Setup') + '</td>' +
              '<td>' + provBadge + ' ' + healthBadge + '</td>' +
              '<td>' + App.statusBadge(a.status) + '</td>' +
              '<td>' +
                (isPending ? '<a href="#" class="ui-btn ui-mini pf-primary ui-btn-inline pf-assign-demo" data-id="' + a.id + '">Assign Demo</a>' : '') +
                '<a href="#" class="ui-btn ui-mini ui-btn-inline pf-sync-acc" data-id="' + a.id + '">Sync</a>' +
                (a.status === 'active' ? '<a href="#" class="ui-btn ui-mini pf-danger ui-btn-inline pf-suspend-acc" data-id="' + a.id + '">Suspend</a>' : '<a href="#" class="ui-btn ui-mini ui-btn-inline pf-resume-acc" data-id="' + a.id + '">Resume</a>') +
              '</td>' +
            '</tr>';
          }).join('');
          $p.find('#mt5AccountsTable').html('<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>ID</th><th>Trader</th><th>Login</th><th>Server</th><th>Provisioning / Health</th><th>Status</th><th>Actions</th></tr></thead><tbody>' + (acctRows || '<tr><td colspan="7"><div class="pf-empty">No accounts</div></td></tr>') + '</tbody></table></div>');
        });

        App.api('GET', '/admin/mt5/logs').done(function (res) {
          var logs = (res && res.mt5Logs) || [];
          var logRows = logs.slice(0, 20).map(function (l) {
            var badge = l.ok ? App.badge(l.status || 'OK', 'safe') : App.badge(l.status || 'ERR', 'failed');
            return '<tr><td>' + App.fmtDateTime(l.timestamp) + '</td><td>' + App.esc((l.provider || '').toUpperCase()) + '</td><td>' + App.esc(l.action) + '</td><td>' + badge + '</td><td>' + App.esc(l.message || '') + '</td></tr>';
          }).join('');
          $p.find('#mt5LogsTable').html('<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>Time</th><th>Provider</th><th>Action</th><th>Status</th><th>Details</th></tr></thead><tbody>' + (logRows || '<tr><td colspan="5"><div class="pf-empty">No logs yet</div></td></tr>') + '</tbody></table></div>');
        });
      });
    });
  }

  /* ---------------------------------------------- Phase 18: User Verification */
  function paneKyc($p) {
    App.api('GET', '/admin/kyc/verifications').done(function (list) {
      App.api('GET', '/admin/kyc/fraud-alerts').done(function (alerts) {
        var rows = (list || []).map(function (k) {
          var tone = k.status === 'Verified' ? 'safe' : (k.status === 'Rejected' ? 'failed' : 'warning');
          return '<tr>' +
            '<td>#' + k.userId + '</td>' +
            '<td>' + App.esc((k.personalInfo && k.personalInfo.fullLegalName) || k.traderName || k.email) + '</td>' +
            '<td>' + App.esc(k.country || '-') + '</td>' +
            '<td>' + App.esc(k.documentType || '-') + '</td>' +
            '<td>' + App.badge(k.status, tone) + '</td>' +
            '<td>' + App.esc(k.livenessStatus) + ' / ' + App.esc(k.faceMatchStatus) + '</td>' +
            '<td>' + App.esc(k.providerRef || '-') + '</td>' +
            '<td>' + ((k.riskFlags && k.riskFlags.length) ? App.badge(k.riskFlags.join(', '), 'warning') : '-') + '</td>' +
            '<td>' +
              '<a href="#" class="ui-btn ui-mini pf-primary ui-btn-inline pf-kyc-act" data-id="' + k.id + '" data-act="approve">Approve</a>' +
              '<a href="#" class="ui-btn ui-mini pf-danger ui-btn-inline pf-kyc-act" data-id="' + k.id + '" data-act="reject">Reject</a>' +
              '<a href="#" class="ui-btn ui-mini ui-btn-inline pf-kyc-act" data-id="' + k.id + '" data-act="request_document">Req Doc</a>' +
              '<a href="#" class="ui-btn ui-mini ui-btn-inline pf-kyc-act" data-id="' + k.id + '" data-act="reverify">Re-verify</a>' +
            '</td></tr>';
        }).join('');

        var alertRows = (alerts || []).map(function (a) {
          return '<tr><td>#' + a.id + '</td><td>User #' + a.userId + '</td><td><b>' + a.riskScore + '/100</b></td><td>' + App.esc((a.flags || []).map(function (f) { return f.code; }).join(', ')) + '</td><td>' + App.esc(a.status) + '</td>' +
            '<td><a href="#" class="ui-btn ui-mini ui-btn-inline pf-fraud-clear" data-id="' + a.id + '">Clear</a></td></tr>';
        }).join('');

        $p.find('#adPane').html(
          '<div class="pf-card" style="margin-bottom:14px;"><h3>User Verification Queue (Biometric KYC)</h3>' +
          '<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>Trader ID</th><th>Legal Name</th><th>Country</th><th>Doc Type</th><th>Status</th><th>Liveness / Face</th><th>Provider Ref</th><th>Risk Flags</th><th>Actions</th></tr></thead><tbody>' +
          (rows || '<tr><td colspan="9"><div class="pf-empty">No KYC submissions yet</div></td></tr>') + '</tbody></table></div></div>' +
          '<div class="pf-card"><h3>Anti-Fraud Monitoring Alerts</h3>' +
          '<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>Alert</th><th>Trader</th><th>Risk Score</th><th>Flags</th><th>Status</th><th></th></tr></thead><tbody>' +
          (alertRows || '<tr><td colspan="6"><div class="pf-empty">No fraud alerts</div></td></tr>') + '</tbody></table></div></div>'
        );
      });
    });
  }

  /* ---------------------------------------------- Phase 18: KYC Settings */
  function paneKycSettings($p) {
    App.api('GET', '/admin/kyc/settings').done(function (s) {
      var html = '<div class="pf-card"><h3>Admin Verification &amp; Privacy Settings</h3>' +
        '<form id="kycSettingsForm">' +
          '<div class="pf-two">' +
            '<div class="pf-field"><label>Verification Provider</label><select id="kycProv">' +
              '<option value="mock_kyc"' + (s.provider === 'mock_kyc' ? ' selected' : '') + '>Mock KYC Sandbox</option>' +
              '<option value="sumsub"' + (s.provider === 'sumsub' ? ' selected' : '') + '>Sumsub</option>' +
              '<option value="onfido"' + (s.provider === 'onfido' ? ' selected' : '') + '>Onfido</option>' +
              '<option value="veriff"' + (s.provider === 'veriff' ? ' selected' : '') + '>Veriff</option>' +
            '</select></div>' +
            '<div class="pf-field"><label>Environment</label><select id="kycEnv">' +
              '<option value="SANDBOX"' + (s.environment === 'SANDBOX' ? ' selected' : '') + '>SANDBOX</option>' +
              '<option value="PRODUCTION"' + (s.environment === 'PRODUCTION' ? ' selected' : '') + '>PRODUCTION</option>' +
            '</select></div>' +
          '</div>' +
          '<div class="pf-two">' +
            '<div class="pf-field"><label>Provider API Key</label><input type="password" id="kycApiKey" placeholder="' + (s.apiKeyMasked ? App.esc(s.apiKeyMasked) + ' (encrypted)' : 'Enter provider API key') + '"></div>' +
            '<div class="pf-field"><label>Webhook Secret</label><input type="password" id="kycWebhookSec" placeholder="' + (s.webhookSecretMasked ? App.esc(s.webhookSecretMasked) + ' (encrypted)' : 'Enter webhook secret') + '"></div>' +
          '</div>' +
          '<div class="pf-two">' +
            '<div class="pf-field"><label>Max Retry Attempts</label><input type="number" id="kycRetries" value="' + (s.maxRetryAttempts || 3) + '"></div>' +
            '<div class="pf-field"><label>Biometric Retention (Days)</label><input type="number" id="kycRetention" value="' + (s.retentionDays || 365) + '"></div>' +
          '</div>' +
          '<div class="pf-field pf-check"><input type="checkbox" id="kycEnabled"' + (s.kycEnabled ? ' checked' : '') + '><label for="kycEnabled">Enable KYC Verification</label></div>' +
          '<div class="pf-field pf-check"><input type="checkbox" id="kycFaceEnabled"' + (s.faceVerificationEnabled ? ' checked' : '') + '><label for="kycFaceEnabled">Enable Live Face Liveness Verification</label></div>' +
          '<div class="pf-field pf-check"><input type="checkbox" id="kycReqPayouts"' + (s.requireKycForPayouts ? ' checked' : '') + '><label for="kycReqPayouts">Require Verified KYC Before Payouts</label></div>' +
          '<div class="pf-actions"><button type="submit" class="ui-btn pf-primary ui-btn-inline">Save KYC Settings</button><a href="#" class="ui-btn ui-btn-inline" id="btnTestKycConn">Test Provider Connection</a></div>' +
          '<div id="kycSettingsMsg" class="pf-msg"></div>' +
        '</form></div>';
      $p.find('#adPane').html(html);
    });
  }

  /* ----------------------------------------------------------- audit logs */
  function paneAudit($p) {
    App.api('GET', '/admin/audit-logs').done(function (list) {
      var rows = (list || []).map(function (l) {
        return '<tr><td>' + App.fmtDateTime(l.timestamp) + '</td><td>Admin #' + l.adminId + '</td><td><b>' + App.esc(l.action) + '</b></td><td>' + App.esc(l.target || '-') + '</td></tr>';
      }).join('');
      $p.find('#adPane').html('<div class="pf-tablewrap"><table class="pf-table"><thead><tr><th>Timestamp</th><th>Admin</th><th>Action</th><th>Target</th></tr></thead><tbody>' + (rows || '<tr><td colspan="4"><div class="pf-empty">No audit logs yet</div></td></tr>') + '</tbody></table></div>');
    });
  }

  /* --------------------------------------------------------------- router */
  function loadTab($p) {
    if (tab === 'traders') paneTraders($p);
    else if (tab === 'accounts') paneAccounts($p);
    else if (tab === 'challenges') paneChallenges($p);
    else if (tab === 'coupons') paneCoupons($p);
    else if (tab === 'payments') panePayments($p);
    else if (tab === 'payouts') panePayouts($p);
    else if (tab === 'mt5') paneMT5($p);
    else if (tab === 'kyc') paneKyc($p);
    else if (tab === 'kyc-settings') paneKycSettings($p);
    else if (tab === 'audit') paneAudit($p);
  }

  App.page('admin', {
    init: function ($p) {
      $p.on('click', '#adTabs a', function (e) {
        e.preventDefault();
        $p.find('#adTabs a').removeClass('ui-btn-active');
        $(this).addClass('ui-btn-active');
        tab = $(this).data('tab');
        loadTab($p);
      });

      /* traders */
      $p.on('click', '.pf-tg', function (e) {
        e.preventDefault();
        var id = $(this).data('id'), user = cache.traders.find(function (u) { return u.id === Number(id); });
        var next = user && user.status === 'active' ? 'suspended' : 'active';
        App.api('PUT', '/admin/users/' + id + '/status', { status: next }).done(function () { paneTraders($p); loadStats($p); }).fail(App.fail);
      });
      $p.on('click', '.pf-udel', function (e) {
        e.preventDefault();
        if (!confirm('Permanently delete this user and all of their accounts?')) return;
        App.api('DELETE', '/admin/users/' + $(this).data('id')).done(function () { paneTraders($p); loadStats($p); }).fail(App.fail);
      });

      /* challenges */
      $p.on('click', '#adChNew', function (e) { e.preventDefault(); openChallengeForm(null); });
      $p.on('click', '.pf-chedit', function (e) { e.preventDefault(); var id = Number($(this).data('id')); openChallengeForm(cache.challenges.find(function (c) { return c.id === id; })); });
      $p.on('click', '.pf-chdel', function (e) {
        e.preventDefault();
        if (!confirm('Delete this challenge plan?')) return;
        App.api('DELETE', '/admin/challenges/' + $(this).data('id')).done(function () { paneChallenges($p); }).fail(App.fail);
      });
      $('#adChForm').on('submit', function (e) {
        e.preventDefault();
        $('#adChMsg').text('');
        var body = {
          name: $('#adChName').val().trim(), type: $('#adChType').val(), account_size: $('#adChSize').val(), price: $('#adChPrice').val(),
          profit_target: $('#adChTarget').val(), profit_target_2: $('#adChTarget2').val(), daily_loss: $('#adChDaily').val(), max_drawdown: $('#adChDd').val(),
          leverage: $('#adChLev').val(), profit_split: $('#adChSplit').val(), min_days: $('#adChDays').val(), active: $('#adChActive').prop('checked')
        };
        var id = $('#adChId').val();
        var req = id ? App.api('PUT', '/admin/challenges/' + id, body) : App.api('POST', '/admin/challenges', body);
        req.done(function () { $('#adChPopup').popup('close'); App.toast('Challenge saved', 'ok'); paneChallenges($p); }).fail(function (err) { $('#adChMsg').text(err.message); });
      });

      /* coupons */
      $p.on('click', '#adCoNew', function (e) { e.preventDefault(); openCouponForm(null); });
      $p.on('click', '.pf-coedit', function (e) { e.preventDefault(); var id = Number($(this).data('id')); openCouponForm(cache.coupons.find(function (c) { return c.id === id; })); });
      $p.on('click', '.pf-codel', function (e) {
        e.preventDefault();
        if (!confirm('Delete this coupon?')) return;
        App.api('DELETE', '/admin/coupons/' + $(this).data('id')).done(function () { paneCoupons($p); }).fail(App.fail);
      });
      $('#adCoForm').on('submit', function (e) {
        e.preventDefault();
        $('#adCoMsg').text('');
        var body = {
          code: $('#adCoCode').val().trim(), type: $('#adCoType').val(), value: $('#adCoValue').val(),
          max_uses: $('#adCoMax').val(), expires_at: $('#adCoExp').val() || null, challenge_id: $('#adCoChallenge').val() || null, active: $('#adCoActive').prop('checked')
        };
        var id = $('#adCoId').val();
        var req = id ? App.api('PUT', '/admin/coupons/' + id, body) : App.api('POST', '/admin/coupons', body);
        req.done(function () { $('#adCoPopup').popup('close'); App.toast('Coupon saved', 'ok'); paneCoupons($p); }).fail(function (err) { $('#adCoMsg').text(err.message); });
      });

      /* payouts */
      $p.on('change', '.pf-postatus', function () {
        var id = Number($(this).data('id')), status = this.value;
        App.api('PUT', '/admin/payouts/' + id, { status: status }).done(function () { App.toast('Payout updated', 'ok'); }).fail(function (err) { App.fail(err); panePayouts($p); });
      });

      /* MT5 Configuration Save */
      $p.on('click', '.pf-toggle-secret', function (e) {
        e.preventDefault();
        var $inp = $($(this).data('target'));
        $inp.attr('type', $inp.attr('type') === 'password' ? 'text' : 'password');
      });

      $p.on('submit', '#mt5CfgForm', function (e) {
        e.preventDefault();
        $('#mt5CfgMsg').text('');
        var env = $('#mt5Env').val();
        var confirmLive = false;
        if (env === 'LIVE') {
          confirmLive = confirm('You selected LIVE environment. Confirm you want to save LIVE trading infrastructure settings?');
          if (!confirmLive) return;
        }
        var body = {
          provider: $('#mt5Provider').val(),
          environment: env,
          confirmLive: confirmLive,
          baseUrl: $('#mt5BaseUrl').val().trim(),
          accountId: $('#mt5AccountId').val().trim(),
          token: $('#mt5Token').val().trim(),
          webhookSecret: $('#mt5WebhookSecret').val().trim(),
          brokerName: $('#mt5Broker').val().trim(),
          server: $('#mt5Server').val().trim(),
          accountGroup: $('#mt5Group').val().trim(),
          tradingSymbols: $('#mt5Symbols').val().trim(),
          currency: $('#mt5Currency').val(),
          defaultLeverage: $('#mt5Leverage').val(),
          defaultBalance: $('#mt5DefBalance').val(),
          retryCount: $('#mt5RetryCount').val(),
          autoProvisioning: $('#mt5AutoProv').is(':checked'),
          adminAssistedProvisioning: $('#mt5AdminAssisted').is(':checked')
        };
        App.api('POST', '/admin/mt5/configuration', body).done(function () {
          App.toast('MT5 configuration saved successfully', 'ok');
          paneMT5($p);
        }).fail(function (err) {
          $('#mt5CfgMsg').html('<span class="pf-err">' + App.esc(err.message) + '</span>');
        });
      });

      $p.on('click', '#btnEnableMT5', function (e) {
        e.preventDefault();
        var env = $('#mt5Env').val();
        var confirmLive = env === 'LIVE' ? confirm('Confirm activating LIVE trading infrastructure?') : false;
        if (env === 'LIVE' && !confirmLive) return;
        App.api('POST', '/admin/mt5/activate', { environment: env, confirmLive: confirmLive }).done(function () {
          App.toast('Integration enabled', 'ok');
          paneMT5($p);
        }).fail(App.fail);
      });

      $p.on('click', '#btnDisableMT5', function (e) {
        e.preventDefault();
        App.api('POST', '/admin/mt5/deactivate', {}).done(function () {
          App.toast('Integration disabled', 'ok');
          paneMT5($p);
        }).fail(App.fail);
      });

      $p.on('click', '#btnDisconnectMT5', function (e) {
        e.preventDefault();
        App.api('POST', '/admin/mt5/disconnect', {}).done(function () {
          App.toast('Provider disconnected', 'ok');
          paneMT5($p);
        }).fail(App.fail);
      });

      $p.on('click', '.pf-sync-acc', function (e) {
        e.preventDefault();
        var id = $(this).data('id');
        App.api('POST', '/admin/mt5/sync/' + id, {}).done(function (res) {
          App.toast(res.ok ? 'Account synced' : ('Sync blocked: ' + res.status), res.ok ? 'ok' : 'err');
          paneMT5($p);
        }).fail(App.fail);
      });

      /* Phase 18 Admin KYC & Fraud actions */
      $p.on('click', '.pf-kyc-act', function (e) {
        e.preventDefault();
        var id = $(this).data('id'), act = $(this).data('act');
        var reason = (act === 'reject' || act === 'request_document') ? prompt('Reason / note for trader:') : '';
        App.api('POST', '/admin/kyc/verifications/' + id + '/action', { action: act, reason: reason }).done(function () {
          App.toast('KYC action applied', 'ok');
          paneKyc($p);
        }).fail(App.fail);
      });

      $p.on('click', '.pf-fraud-clear', function (e) {
        e.preventDefault();
        var id = $(this).data('id');
        App.api('POST', '/admin/kyc/fraud-alerts/' + id + '/resolve', { status: 'RESOLVED_CLEARED', note: 'Reviewed by admin' }).done(function () {
          App.toast('Fraud alert cleared', 'ok');
          paneKyc($p);
        }).fail(App.fail);
      });

      $p.on('submit', '#kycSettingsForm', function (e) {
        e.preventDefault();
        App.api('POST', '/admin/kyc/settings', {
          provider: $('#kycProv').val(),
          environment: $('#kycEnv').val(),
          apiKey: $('#kycApiKey').val().trim() || undefined,
          webhookSecret: $('#kycWebhookSec').val().trim() || undefined,
          maxRetryAttempts: Number($('#kycRetries').val()),
          retentionDays: Number($('#kycRetention').val()),
          kycEnabled: $('#kycEnabled').is(':checked'),
          faceVerificationEnabled: $('#kycFaceEnabled').is(':checked'),
          requireKycForPayouts: $('#kycReqPayouts').is(':checked')
        }).done(function () {
          App.toast('KYC settings saved', 'ok');
          paneKycSettings($p);
        }).fail(App.fail);
      });

      $p.on('click', '#btnTestKycConn', function (e) {
        e.preventDefault();
        App.api('POST', '/admin/kyc/test-connection', { provider: $('#kycProv').val() }).done(function (res) {
          $('#kycSettingsMsg').html('<span class="' + (res.ok ? 'pf-ok' : 'pf-err') + '">' + App.esc(res.status + ': ' + res.message) + '</span>');
        }).fail(App.fail);
      });

      /* MT5 Test Connection */
      $p.on('click', '#btnTestMT5', function (e) {
        e.preventDefault();
        var $res = $('#mt5TestResult');
        $res.html('<div class="pf-loading">Testing provider connection...</div>');
        var body = {
          provider: $('#mt5Provider').val(),
          environment: $('#mt5Env').val(),
          accountId: $('#mt5AccountId').val().trim(),
          token: $('#mt5Token').val().trim(),
          server: $('#mt5Server').val().trim()
        };
        App.api('POST', '/admin/mt5/test-connection', body).done(function (res) {
          $res.html('<div class="pf-card" style="border-left: 4px solid ' + (res.ok ? 'var(--profit)' : 'var(--loss)') + '; padding: 12px; margin-top:8px;">' +
            '<b>Status: ' + res.status + '</b>' +
            '<p style="margin:4px 0 0 0;">' + App.esc(res.message) + '</p>' +
          '</div>');
        }).fail(function (err) {
          $res.html('<div class="pf-msg pf-err">Test failed: ' + App.esc(err.message) + '</div>');
        });
      });

      /* Assign Demo Account Form */
      $p.on('click', '.pf-assign-demo', function (e) {
        e.preventDefault();
        var id = $(this).data('id');
        $('#asAccId').val(id);
        $('#asLogin').val('');
        $('#asServer').val($('#mt5Server').val() || 'XMGlobal-MT5 6');
        $('#asPass').val('');
        $('#asMsg').text('');
        $('#adAssignPopup').popup('open');
      });

      $('#adAssignForm').on('submit', function (e) {
        e.preventDefault();
        var id = $('#asAccId').val();
        var body = {
          login: $('#asLogin').val().trim(),
          server: $('#asServer').val().trim(),
          password: $('#asPass').val().trim()
        };
        App.api('POST', '/admin/trading-accounts/' + id + '/assign-demo', body).done(function () {
          $('#adAssignPopup').popup('close');
          App.toast('Broker demo account assigned successfully', 'ok');
          paneMT5($p);
        }).fail(function (err) {
          $('#asMsg').text(err.message);
        });
      });

      /* Suspend & Resume Trading Accounts */
      $p.on('click', '.pf-suspend-acc', function (e) {
        e.preventDefault();
        var id = $(this).data('id');
        if (!confirm('Suspend trading on account #' + id + '?')) return;
        App.api('POST', '/admin/trading-accounts/' + id + '/suspend').done(function () {
          App.toast('Account suspended', 'ok');
          paneMT5($p);
        }).fail(App.fail);
      });

      $p.on('click', '.pf-resume-acc', function (e) {
        e.preventDefault();
        var id = $(this).data('id');
        App.api('POST', '/admin/trading-accounts/' + id + '/resume').done(function () {
          App.toast('Account resumed', 'ok');
          paneMT5($p);
        }).fail(App.fail);
      });
    },
    show: function ($p) {
      tab = 'traders'; $p.find('#adTabs a').removeClass('ui-btn-active').first().addClass('ui-btn-active');
      loadStats($p); loadTab($p);
      App.api('GET', '/admin/challenges').done(function (list) { cache.challenges = list; });
    }
  });
})(window, jQuery, window.App);
