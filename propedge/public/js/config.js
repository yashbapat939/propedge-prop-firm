/* config.js - jQuery Mobile settings. Must load AFTER jquery and BEFORE jquery.mobile. */
$(document).on('mobileinit', function () {
  $.mobile.autoInitializePage = false;      // app.js starts jQM once the session is known
  $.mobile.defaultPageTransition = 'fade';
  $.mobile.pushStateEnabled = false;        // plain #hash navigation - works on any static server
  $.mobile.hashListeningEnabled = true;
  $.mobile.buttonMarkup.hoverDelay = 0;
  $.mobile.loader.prototype.options.textVisible = true;
  $.mobile.loader.prototype.options.theme = 'a';
});
