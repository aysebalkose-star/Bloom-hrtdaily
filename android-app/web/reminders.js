/* Works out when treatments are due, from the same data the app saves.
   Pure functions, no phone access, so `npm test` can check them. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.hrtdReminders = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var FIRST_ID = 1000;
  var MAX_PENDING = 400;   // Android allows an app 500 alarms
  var MAX_PER_MED = 60;    // about two months of a daily treatment; refreshed every time the app opens
  var MAX_DAYS = 370;

  function dayKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function settings(data) { return (data && data.care && data.care.reminders) || {}; }
  function timeFor(data, med) {
    var t = (settings(data).times || {})[med.id];
    if (/^\d\d:\d\d$/.test(t || '')) return t;
    return /progest|utrogestan|prometrium/i.test(med.name || '') ? '21:00' : '09:00'; // usually taken at night
  }
  function atTime(key, time) { return new Date(key + 'T' + time + ':00'); }
  function addDays(key, n) { var d = new Date(key + 'T12:00:00'); d.setDate(d.getDate() + n); return dayKey(d); }
  // Calendar arithmetic, so a clock change can't move a dose to another day.
  function addInterval(ts, days) {
    var d = new Date(ts), whole = Math.floor(days);
    d.setDate(d.getDate() + whole);
    if (days > whole) d.setHours(d.getHours() + Math.round((days - whole) * 24));
    return d;
  }

  /* Reminder times for one treatment. Follows the app: planned dates win while any lie ahead,
     otherwise count on from the last logged dose. */
  function datesFor(data, med, now, limit) {
    var today = dayKey(now), time = timeFor(data, med), max = limit || MAX_PER_MED, last = null, out = [];
    (data.logs || []).forEach(function (l) { if (l.medId === med.id && (last === null || l.ts > last)) last = l.ts; });
    var doneToday = (data.logs || []).some(function (l) { return l.medId === med.id && dayKey(new Date(l.ts)) === today; });

    var planned = (med.planned || []).filter(function (k) { return k >= today; }).sort();
    if (planned.length) {
      planned.forEach(function (k) {
        var at = atTime(k, time);
        if (at > now && !(doneToday && k === today) && out.length < max) out.push(at);
      });
      return out;
    }
    if (last === null || !(med.interval > 0)) return out;

    // The next free slot: today if the time is still ahead and nothing is logged yet, else tomorrow.
    var slot = atTime(today, time) > now && !doneToday ? today : addDays(today, 1);
    var horizon = addDays(today, MAX_DAYS), prev = null;
    for (var n = 1; out.length < max; n++) {
      var k = dayKey(addInterval(last, n * med.interval));
      if (k > horizon) break;
      if (k < slot) { // overdue: remind once at the next free slot, then carry on with the usual rhythm
        if (prev === null) { prev = slot; out.push(atTime(slot, time)); }
        continue;
      }
      if (k === prev) continue;
      prev = k; out.push(atTime(k, time));
    }
    return out;
  }

  /* The day a treatment is due next, as on the Today screen: the next planned date, else counted from the last dose.
     Can be in the past, when it's overdue. */
  function nextDay(data, med, now) {
    var today = dayKey(now), last = null;
    (data.logs || []).forEach(function (l) { if (l.medId === med.id && (last === null || l.ts > last)) last = l.ts; });
    var doneToday = last !== null && dayKey(new Date(last)) === today;
    var planned = (med.planned || []).filter(function (k) { return k > today || (k === today && !doneToday); }).sort();
    if (planned.length) return planned[0];
    return last !== null && med.interval > 0 ? dayKey(addInterval(last, med.interval)) : null;
  }

  // The day after the next one, for the widget once a dose is logged from a reminder.
  function dayAfterNext(data, med, now) {
    var next = nextDay(data, med, now); if (!next) return null;
    var today = dayKey(now), at = new Date((next > today ? next : today) + 'T12:00:00');
    return nextDay({ logs: (data.logs || []).concat({ medId: med.id, ts: at.getTime() }) }, med, at);
  }

  /* Doses logged with "Taken" on a reminder, added to the entries. Safe to run twice: a dose is only added once,
     and doses of a treatment that has since been deleted are left out. */
  function addTaken(data, doses) {
    var have = {}, meds = {}, logs = data.logs || [];
    logs.forEach(function (l) { have[l.id] = true; });
    (data.meds || []).forEach(function (m) { meds[m.id] = true; });
    var fresh = doses.filter(function (d) { return meds[d.medId] && !have[d.id]; });
    return Object.assign({}, data, { logs: logs.concat(fresh.map(function (d) { return { id: d.id, medId: d.medId, ts: d.ts }; })) });
  }

  /* Everything to schedule. Treatments due at the same moment share one notification.
     iPhones keep only 64 notifications, so there `limit` is 64: the soonest ones are kept, and if
     the list is full the last one asks the person to open the app, which plans the next batch. */
  function build(data, now, limit) {
    var s = settings(data), meds = (data && data.meds) || [];
    if (!s.on || !meds.length) return [];
    var max = limit || MAX_PENDING;
    var per = limit || Math.max(1, Math.min(MAX_PER_MED, Math.floor(MAX_PENDING / meds.length)));
    var byTime = {};
    meds.forEach(function (med) {
      datesFor(data, med, now, per).forEach(function (at) { (byTime[at.getTime()] = byTime[at.getTime()] || []).push(med); });
    });
    var out = Object.keys(byTime).map(Number).sort(function (a, b) { return a - b; }).slice(0, max).map(function (t, i) {
      var due = byTime[t];
      return {
        id: FIRST_ID + i, at: new Date(t), title: 'HRT Daily',
        body: s.names ? 'Due today: ' + due.map(function (m) { return m.name; }).join(', ') : 'You have something due today.',
        meds: due.map(function (m) { return m.id; }), button: due.length > 1 ? 'All taken' : 'Taken'
      };
    });
    if (limit && out.length === limit) out[limit - 1].body += ' Open HRT Daily to keep your reminders coming.';
    return out;
  }

  return { build: build, datesFor: datesFor, nextDay: nextDay, dayAfterNext: dayAfterNext, addTaken: addTaken, timeFor: timeFor, dayKey: dayKey };
});
