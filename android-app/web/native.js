/* Runs only inside the Android app. app.html and paywall.js look for window.hrtdNative. */
(function () {
  'use strict';
  var LN = capacitorLocalNotifications.LocalNotifications;
  var App = capacitorApp.App;
  var R = window.hrtdReminders;
  var hooks = {};
  var queue = Promise.resolve();
  var timer = null;

  function read() { try { return JSON.parse(localStorage.getItem('hrt-daily-v1')) || {}; } catch (e) { return {}; } }

  async function apply() {
    var list = R.build(read(), new Date());
    var pending = (await LN.getPending()).notifications;
    if (pending.length) await LN.cancel({ notifications: pending.map(function (n) { return { id: n.id }; }) });
    var ok = (await LN.checkPermissions()).display === 'granted';
    if (native.blocked !== !ok) { native.blocked = !ok; if (hooks.onChange) hooks.onChange(); }
    if (!ok || !list.length) return;
    await LN.createChannel({ id: 'treatments', name: 'Treatment reminders', importance: 4, visibility: 0 });
    await LN.schedule({ notifications: list.map(function (n) {
      return { id: n.id, title: n.title, body: n.body, channelId: 'treatments', isExactNotification: false, schedule: { at: n.at, allowWhileIdle: true } };
    }) });
  }

  var native = {
    blocked: false,
    attach: function (h) { hooks = h; native.sync(); },
    // Several saves in a row become one update, and updates never overlap.
    sync: function () {
      clearTimeout(timer);
      timer = setTimeout(function () { queue = queue.then(apply).catch(function (e) { console.error('Reminders:', e); }); }, 250);
    },
    askPermission: async function () {
      var p = await LN.requestPermissions();
      native.blocked = p.display !== 'granted';
    },
    timeFor: R.timeFor,
    nextFor: function (data, med) { return R.datesFor(data, med, new Date(), 1)[0] || null; }
  };
  window.hrtdNative = native;

  App.addListener('backButton', function () {
    var paywall = document.getElementById('hrtd-later');
    if (paywall) paywall.click();
    else if (!(hooks.onBack && hooks.onBack())) App.exitApp();
  });
  // Coming back to the app: refresh "due" labels, clear old notifications, plan the next ones.
  App.addListener('resume', function () {
    LN.removeAllDeliveredNotifications().catch(function () {});
    if (hooks.onChange) hooks.onChange();
    native.sync();
  });
})();
