/* Runs only inside the Android and iPhone apps. app.html and paywall.js look for window.hrtdNative. */
(function () {
  'use strict';
  var LN = capacitorLocalNotifications.LocalNotifications;
  var App = capacitorApp.App;
  var R = window.hrtdReminders;
  var IOS = Capacitor.getPlatform() === 'ios';
  var Phone = Capacitor.registerPlugin('HrtDaily'); // HrtDailyPlugin.swift on iPhone, HrtDailyPlugin.java on Android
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

  /* Just after a treatment is logged, now and then: the store's own review prompt. reviews.js decides when.
     No question of our own first and no "rate us" button, because Google doesn't allow the prompt to be used that way. */
  var logCount = (read().logs || []).length;
  function maybeAskForReview() {
    var count = (read().logs || []).length, justLogged = count > logCount;
    logCount = count;
    if (!justLogged) return;
    setTimeout(function () {
      if (document.hidden || document.getElementById('hrtd-paywall') || (hooks.sheetOpen && hooks.sheetOpen())) return;
      if (!window.hrtdReviews.goodTime(read(), Number(localStorage.getItem('hrtd_review_asked')), new Date())) return;
      localStorage.setItem('hrtd_review_asked', String(Date.now()));
      Phone.askForReview().catch(function (e) { console.warn('Review:', e); });
    }, 2000);
  }

  var native = {
    blocked: false,
    ios: IOS,
    attach: function (h) { hooks = h; native.sync(); },
    // Several saves in a row become one update, and updates never overlap.
    sync: function () {
      maybeAskForReview();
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

  /* The monthly subscription, through the phone's own store. The phone side is a "HrtDaily" plugin with
     product() -> {price}, and buy(), restore(), status() -> {status}: 'owned' | 'ended' | 'none' | 'pending' | 'cancelled',
     plus manage() and a "purchasesChanged" event. paywall.js draws the buttons. When a subscription ends, people keep
     everything they entered and can't add more treatments. */
  {
    var state = 'none';
    var settle = function (r) {
      if (r.status === 'owned' || r.status === 'ended' || r.status === 'none') state = r.status;
      if (r.status === 'owned') localStorage.setItem('hrtd_pro', '1');
      // Only when the store says it ended ('none' can mean signed out), and never for someone who unlocked with a code.
      if (r.status === 'ended' && localStorage.getItem('hrtd_code') !== '1') localStorage.removeItem('hrtd_pro');
      return r;
    };
    var check = function () {
      Phone.status().then(settle).then(function () {
        if (hooks.onChange) hooks.onChange();
        if (state === 'owned' && native.onOwned) native.onOwned();
      }).catch(function (e) { console.error('Subscription check:', e); });
    };
    native.store = {
      name: IOS ? 'the App Store' : 'Google Play',
      account: IOS ? 'Apple account' : 'Google account',
      terms: IOS ? 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/' : 'https://hrtdaily.com/phone-app.html',
      active: function () { return state === 'owned'; },
      product: function () { return Phone.product(); },
      buy: function () { return Phone.buy().then(settle); },
      restore: function () { return Phone.restore().then(settle); },
      manage: function () { Phone.manage().then(check, function (e) { console.error('Manage:', e); }); },
      check: check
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
    if (native.store) native.store.check();
  });
})();
