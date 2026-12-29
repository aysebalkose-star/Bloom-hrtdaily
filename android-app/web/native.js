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
    if (!IOS) { // Reminders.java shows them, so "Taken" can log a dose without opening the app
      return Phone.keepReminders({ reminders: (ok ? list : []).map(function (n) {
        return { at: R.dayKey(n.at) + 'T' + n.at.toTimeString().slice(0, 5), title: n.title, body: n.body, button: n.button, meds: n.meds };
      }) });
    }
    if (!ok || !list.length) return;
    // ReminderActions.swift handles the button. With the lock on, the phone has to be unlocked first.
    var locked = !!(native.lock && native.lock.on);
    await LN.registerActionTypes({ types: ['Taken', 'All taken'].map(function (title) {
      return { id: title, actions: [{ id: 'taken', title: title, requiresAuthentication: locked }] };
    }) });
    await LN.schedule({ notifications: list.map(function (n) {
      return { id: n.id, title: n.title, body: n.body, actionTypeId: n.button, extra: { meds: n.meds }, schedule: { at: n.at } };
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

  // Straight to storage, past the one-treatment limit in paywall.js: people always keep what they've entered.
  function write(data) {
    Storage.prototype.setItem.call(localStorage, 'hrt-daily-v1', JSON.stringify(data));
    logCount = logged = (data.logs || []).length; // these doses weren't logged just now, so no review request or tap
  }

  // Doses logged with "Taken" on a reminder while the app was closed or in the background.
  async function addTaken() {
    var doses = (await Phone.takenDoses()).doses;
    if (!doses.length) return;
    write(R.addTaken(read(), doses));
    if (hooks.reload) hooks.reload();
    await Phone.takenSaved({ ids: doses.map(function (d) { return d.id; }) });
    native.sync();
  }
  function catchUp() { addTaken().catch(function (e) { console.error('Taken:', e); }); }
  function clearShown() { (IOS ? LN.removeAllDeliveredNotifications() : Phone.clearReminders()).catch(function () {}); }

  var native = {
    blocked: false,
    ios: IOS,
    attach: function (h) { hooks = h; clearShown(); native.sync(); catchUp(); },
    // Several saves in a row become one update, and updates never overlap.
    sync: function () {
      maybeAskForReview();
      // iPhones can clear a web view's storage when space is low, so keep a second copy in a normal file.
      var raw = IOS && localStorage.getItem('hrt-daily-v1');
      if (raw) Phone.keepCopy({ data: raw }).catch(function (e) { console.error('Copy:', e); });
      extras();
      clearTimeout(timer);
      timer = setTimeout(function () { queue = queue.then(apply).catch(function (e) { console.error('Reminders:', e); }); }, 250);
    },
    askPermission: async function () {
      var p = await LN.requestPermissions();
      native.blocked = p.display !== 'granted';
    },
    timeFor: R.timeFor,
    // The phone's own "save to" screen, so the person picks the place. True once saved, false if they back out.
    saveBackup: function () {
      var file = window.hrtdBackup.make(read(), new Date());
      return Phone.saveFile({ name: file.name, type: 'application/json', text: file.text }).then(function (r) {
        if (r.saved) localStorage.setItem('hrtd_backup_at', String(Date.now()));
        return r.saved;
      });
    },
    lastBackup: function () { return Number(localStorage.getItem('hrtd_backup_at')) || 0; },
    // The phone's file picker. Gives the checked backup, or null if nothing was picked.
    openBackup: function () {
      return new Promise(function (resolve, reject) {
        var old = document.getElementById('hrtd-file'); if (old) old.remove();
        var input = document.createElement('input');
        input.id = 'hrtd-file'; input.type = 'file'; input.style.display = 'none';
        // Without this an iPhone offers the photo library too. Not on Android, where some phones then grey out .json files.
        if (IOS) input.accept = '.json,application/json';
        input.addEventListener('change', function () {
          var file = input.files[0]; input.remove();
          if (!file) return resolve(null);
          if (file.size > 5e7) return resolve({ error: 'unreadable' });
          file.text().then(function (text) { resolve(window.hrtdBackup.read(text)); }, reject);
        });
        input.addEventListener('cancel', function () { input.remove(); resolve(null); });
        document.body.appendChild(input);
        input.click();
      });
    },
    replaceAll: function (data) {
      write(data);
      if (data.care.reminders && data.care.reminders.on) native.askPermission().then(native.sync);
    },
    // One page of what was entered, on the phone's own print screen, which can also save or share it.
    printSummary: function (options) {
      var page = window.hrtdSummary.html(window.hrtdSummary.make(read(), options, new Date()));
      return Phone.printPage({ name: 'HRT summary', html: page });
    },
    nextFor: function (data, med) { return R.datesFor(data, med, new Date(), 1)[0] || null; }
  };
  window.hrtdNative = native;

  /* The Home Screen widget and, on iPhone, a tap you can feel when a dose is logged. */
  var logged = null;
  function extras() {
    var data = read(), count = (data.logs || []).length;
    if (IOS && logged !== null && count > logged) Phone.tapFeedback();
    logged = count;
    var next = (data.meds || []).map(function (med) {
      var color = hooks.colorOf ? rgb(hooks.colorOf(med)) : [58, 110, 168];
      return { id: med.id, name: med.name, date: R.nextDay(data, med, new Date()), then: R.dayAfterNext(data, med, new Date()), color: color };
    }).filter(function (t) { return t.date; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    Phone.keepWidget({ treatments: next }).catch(function (e) { console.error('Widget:', e); });
  }
  // The widget needs plain red, green and blue. Drawing one dot converts any CSS colour.
  function rgb(css) {
    var c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    c.fillStyle = css; c.fillRect(0, 0, 1, 1);
    return Array.from(c.getImageData(0, 0, 1, 1).data.slice(0, 3));
  }
  if (IOS) {
    var tab = 'today', covered = false, sent = 'today';
    var sendTab = function () {
      var hidden = covered || !!document.getElementById('hrtd-paywall'); // a sheet is open, so the tab bar makes room for it
      if (sent === tab + hidden) return;
      sent = tab + hidden;
      Phone.showTab({ tab: tab, hidden: hidden });
    };
    native.showTab = function (view, sheet) {
      if (view !== tab) window.scrollTo(0, 0);
      tab = view; covered = sheet; sendTab();
    };
    Phone.addListener('tab', function (e) {
      if (e.tab === tab) window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (hooks.onTab) hooks.onTab(e.tab);
    });
    document.addEventListener('DOMContentLoaded', function () { new MutationObserver(sendTab).observe(document.body, { childList: true }); });
  }

  Phone.addListener('taken', catchUp);
  if (!IOS) native.addWidget = function () { return Phone.addWidget().then(function (r) { return r.asked; }); };
  {
    var setLockInfo = function (r) { native.lock = r.name ? r : null; if (hooks.onChange) hooks.onChange(); };
    native.lock = null; // { name: 'Face ID', on: false }, or null when the phone has no screen lock
    native.setLock = function (on) {
      Phone.setLock({ on: on }).then(setLockInfo).then(function () { native.sync(); }).catch(function (e) { console.error('Lock:', e); });
    };
    Phone.lockInfo().then(setLockInfo).catch(function (e) { console.error('Lock:', e); });
  }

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
    clearShown();
    catchUp();
    Phone.lockInfo().then(setLockInfo).catch(function () {}); // the phone's screen lock may have been added or removed
    if (hooks.onChange) hooks.onChange();
    native.sync();
    if (native.store) native.store.check();
  });
})();
