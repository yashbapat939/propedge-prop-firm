/* pg-kyc.js - Phase 18: Trader Identity & Face Verification Dashboard */
(function (window, $, App) {
  'use strict';

  function statusTone(status) {
    if (status === 'Verified') return 'safe';
    if (status === 'Rejected') return 'failed';
    if (status === 'Additional Information Required' || status === 'Expired / Re-verification Required') return 'warning';
    return 'info';
  }

  function render($p, data) {
    var v = data.verification || {};
    var docs = data.eligibleDocuments || ['passport', 'driving_licence', 'national_id'];
    $p.find('#kycStatusBadge').html(App.badge(v.status || 'Not Started', statusTone(v.status)));

    var pi = v.personalInfo || {};
    var html = '<div class="pf-grid pf-stats" style="margin-bottom:14px;">' +
      '<div class="pf-card pf-stat"><label>KYC Status</label><b>' + App.esc(v.status || 'Not Started') + '</b></div>' +
      '<div class="pf-card pf-stat"><label>Liveness Check</label><b>' + App.esc(v.livenessStatus || 'NOT_STARTED') + '</b></div>' +
      '<div class="pf-card pf-stat"><label>Face Match</label><b>' + App.esc(v.faceMatchStatus || 'NOT_STARTED') + '</b></div>' +
      '<div class="pf-card pf-stat"><label>Attempts</label><b>' + (v.attempts || 0) + ' / ' + (data.policy ? data.policy.maxRetryAttempts : 3) + '</b></div>' +
    '</div>';

    // Step 1: Informed Consent
    html += '<div class="pf-card" style="margin-bottom:14px;">' +
      '<h3>1. Biometric Privacy &amp; Informed Consent (DPDP Act Compliant)</h3>' +
      '<p class="pf-muted pf-small">We use an accredited third-party identity verification provider for liveness detection, anti-spoofing, and document-to-selfie matching. Raw facial images and biometric templates are not stored in our database; only the verification result and provider reference are retained. See our <a href="#privacy">Privacy Policy</a> and <a href="#kyc-policy">KYC Policy</a>.</p>' +
      (v.consentGranted
        ? '<div class="pf-msg pf-ok">Consent granted on ' + App.fmtDateTime(v.consentTimestamp) + '</div>'
        : '<button class="ui-btn pf-primary ui-btn-inline" id="btnKycConsent">I Agree &amp; Grant Biometric Consent</button>') +
    '</div>';

    // Step 2: Personal Information
    html += '<div class="pf-card" style="margin-bottom:14px;">' +
      '<h3>2. Personal Information</h3>' +
      '<form id="kycPersonalForm">' +
      '<div class="pf-two">' +
        '<div class="pf-field"><label>Full Legal Name</label><input type="text" id="kycName" value="' + App.esc(pi.fullLegalName || '') + '" required></div>' +
        '<div class="pf-field"><label>Date of Birth</label><input type="date" id="kycDob" value="' + App.esc(pi.dateOfBirth || '') + '" required></div>' +
      '</div>' +
      '<div class="pf-two">' +
        '<div class="pf-field"><label>Country of Residence (ISO)</label><input type="text" id="kycCountry" value="' + App.esc(pi.country || 'IN') + '" maxlength="4" required></div>' +
        '<div class="pf-field"><label>Phone Number (with Country Code)</label><div class="pf-two"><input type="text" id="kycCode" value="' + App.esc(pi.countryCode || '+91') + '" required><input type="text" id="kycPhone" value="' + App.esc(pi.phoneNumber || '') + '" required></div></div>' +
      '</div>' +
      '<div class="pf-field"><label>Residential Address</label><input type="text" id="kycAddr" value="' + App.esc(pi.residentialAddress || '') + '" required></div>' +
      '<button type="submit" class="ui-btn pf-primary ui-btn-inline">Save Personal Information</button>' +
      '</form></div>';

    // Step 3: Identity Document
    var docOpts = docs.map(function (d) { return '<option value="' + d + '"' + (v.documentType === d ? ' selected' : '') + '>' + d.replace('_', ' ').toUpperCase() + '</option>'; }).join('');
    html += '<div class="pf-card" style="margin-bottom:14px;">' +
      '<h3>3. Identity Document Verification</h3>' +
      '<form id="kycDocForm">' +
      '<div class="pf-two">' +
        '<div class="pf-field"><label>Eligible Document Type</label><select id="kycDocType">' + docOpts + '</select></div>' +
        '<div class="pf-field"><label>Document Number / Reference</label><input type="text" id="kycDocNum" placeholder="Passport / ID number"></div>' +
      '</div>' +
      '<div class="pf-field"><label>Document Expiry Date</label><input type="date" id="kycDocExp"></div>' +
      '<button type="submit" class="ui-btn pf-primary ui-btn-inline">Submit Document for Verification</button>' +
      '</form></div>';

    // Step 4: Live Camera Liveness & Face Match
    html += '<div class="pf-card" style="margin-bottom:14px;">' +
      '<h3>4. Live Camera Selfie &amp; Liveness Verification</h3>' +
      '<p class="pf-muted pf-small">Ensure good lighting, keep your face centered in the frame, and ensure only one person is visible. Anti-photo spoofing and anti-video replay checks are performed by our verification provider.</p>' +
      '<div id="kycCamArea" style="margin:10px 0;">' +
        '<video id="kycVideo" autoplay playsinline muted style="display:none;max-width:320px;border-radius:8px;border:1px solid #334;"></video>' +
        '<div id="kycSessionMsg" class="pf-msg"></div>' +
      '</div>' +
      '<div class="pf-actions">' +
        '<button type="button" class="ui-btn pf-primary ui-btn-inline" id="btnKycStartLiveness">Start Camera Liveness Check</button>' +
        '<button type="button" class="ui-btn ui-btn-inline" id="btnKycManual">Request Manual Review</button>' +
        '<button type="button" class="ui-btn pf-danger ui-btn-inline" id="btnKycDeleteData">Delete My Biometric Data</button>' +
      '</div></div>';

    $p.find('#kycBody').html(html);
  }

  function reload($p) {
    App.api('GET', '/kyc/status').done(function (data) {
      render($p, data);
    }).fail(function (err) {
      $p.find('#kycBody').html('<div class="pf-msg pf-err">' + App.esc(err.message) + '</div>');
    });
  }

  App.page('kyc', {
    init: function ($p) {
      $p.on('click', '#btnKycConsent', function (e) {
        e.preventDefault();
        App.api('POST', '/kyc/consent', { accepted: true }).done(function () {
          App.toast('Biometric consent recorded', 'ok');
          reload($p);
        }).fail(App.fail);
      });

      $p.on('submit', '#kycPersonalForm', function (e) {
        e.preventDefault();
        App.api('POST', '/kyc/personal-info', {
          fullLegalName: $('#kycName').val(),
          dateOfBirth: $('#kycDob').val(),
          country: $('#kycCountry').val(),
          countryCode: $('#kycCode').val(),
          phoneNumber: $('#kycPhone').val(),
          residentialAddress: $('#kycAddr').val()
        }).done(function () {
          App.toast('Personal information saved', 'ok');
          reload($p);
        }).fail(App.fail);
      });

      $p.on('submit', '#kycDocForm', function (e) {
        e.preventDefault();
        App.api('POST', '/kyc/submit-document', {
          documentType: $('#kycDocType').val(),
          documentNumber: $('#kycDocNum').val(),
          expiresAt: $('#kycDocExp').val() || null
        }).done(function () {
          App.toast('Document submitted to verification provider', 'ok');
          reload($p);
        }).fail(App.fail);
      });

      $p.on('click', '#btnKycStartLiveness', function (e) {
        e.preventDefault();
        App.api('POST', '/kyc/start-session', {}).done(function (res) {
          var s = res.session || {};
          $('#kycSessionMsg').html('<span class="pf-ok">Provider session started (' + App.esc(s.providerRef) + '). Active checks: ' + App.esc((s.livenessChecks || []).join(', ')) + '</span>');
          if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } }).then(function (stream) {
              var vid = document.getElementById('kycVideo');
              if (vid) { vid.style.display = 'block'; vid.srcObject = stream; }
            }).catch(function () {
              $('#kycSessionMsg').append('<div class="pf-err">Camera permission denied or unavailable. You may request Manual Review instead.</div>');
            });
          }
        }).fail(App.fail);
      });

      $p.on('click', '#btnKycManual', function (e) {
        e.preventDefault();
        var reason = prompt('Reason for manual review (e.g. camera unavailable):', 'Camera unavailable');
        if (!reason) return;
        App.api('POST', '/kyc/manual-review', { reason: reason }).done(function () {
          App.toast('Manual review requested', 'ok');
          reload($p);
        }).fail(App.fail);
      });

      $p.on('click', '#btnKycDeleteData', function (e) {
        e.preventDefault();
        if (!confirm('Delete your stored KYC verification & consent records?')) return;
        App.api('DELETE', '/kyc/data').done(function () {
          App.toast('KYC records deleted', 'ok');
          reload($p);
        }).fail(App.fail);
      });
    },
    show: function ($p) {
      $p.find('#kycBody').html('<div class="pf-loading">Loading verification status...</div>');
      reload($p);
    }
  });
})(window, jQuery, window.App);
