/* Runs only inside the Android and iPhone apps. app.html and paywall.js look for window.hrtdNative. */
(function () {
  'use strict';
  var LN = capacitorLocalNotifications.LocalNotifications;
  var App = capacitorApp.App;
  var R = window.hrtdReminders;
  var IOS = Capacitor.getPlatform() === 'ios';
  var Phone = IOS ? Capacitor.registerPlugin('HrtDaily') : null; // ios/App/App/HrtDailyPlugin.swift
  var hooks = {};
  var queue = Promise.resolve();
  var timer = null;

  function read() { try { return JSON.parse(localStorage.getItem('hrt-daily-v1')) || {}; } catch (e) { return {}; } }

  async function apply() {
    var list = R.build(read(), new Date(), IOS ? 64 : 0);
    var pending = (await LN.getPending()).notifications;
    if (pending.length) await LN.cancel({ notifications: pending.map(function (n) { return { id: n.id }; }) });
    var ok = (await LN.checkPermissions()).display === 'granted';
    if (native.blocked !== !ok) { native.blocked = !ok; if (hooks.onChange) hooks.onChange(); }
    if (!ok || !list.length) return;
    if (!IOS) await LN.createChannel({ id: 'treatments', name: 'Treatment reminders', importance: 4, visibility: 0 });
    await LN.schedule({ notifications: list.map(function (n) {
      return { id: n.id, title: n.title, body: n.body, channelId: 'treatments', isExactNotification: false, schedule: { at: n.at, allowWhileIdle: true } };
    }) });
  }

  var native = {
    blocked: false,
    ios: IOS,
    attach: function (h) { hooks = h; native.sync(); },
    // Several saves in a row become one update, and updates never overlap.
    sync: function () {
      // iPhones can clear a web view's storage when space is low, so keep a second copy in a normal file.
      var raw = IOS && localStorage.getItem('hrt-daily-v1');
      if (raw) Phone.keepCopy({ data: raw }).catch(function (e) { console.error('Copy:', e); });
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

  // Buying on iPhone goes through Apple. paywall.js draws the buttons; `owned` marks the app as unlocked.
  if (IOS) {
    var owned = function (r) {
      if (r.status === 'owned') localStorage.setItem('hrtd_pro', '1');
      if (r.status === 'refunded') localStorage.removeItem('hrtd_pro');
      return r;
    };
    native.store = {
      product: function () { return Phone.product(); },
      buy: function () { return Phone.buy().then(owned); },
      restore: function () { return Phone.restore().then(owned); }
    };
    // Covers a new phone, a refund, and a purchase approved later by a parent or bank.
    var check = function () {
      Phone.status().then(owned).then(function () {
        if (hooks.onChange) hooks.onChange();
        if (native.onOwned && localStorage.getItem('hrtd_pro') === '1') native.onOwned();
      }).catch(function (e) { console.error('Purchase check:', e); });
    };
    Phone.addListener('purchasesChanged', check);
    check();
  }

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
