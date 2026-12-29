/* Turns someone's entries into a backup file, and checks a file before it replaces what is on the phone.
   Pure functions, no phone access, so `npm test` can check them. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.hrtdBackup = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var APP = 'HRT Daily', FORMAT = 1, COLORS = 8;
  var DAY = /^\d{4}-\d\d-\d\d$/, PERIOD = /^(W:)?\d{4}-\d\d-\d\d$|^M:\d{4}-\d\d$/;

  function isObject(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function isNumber(x) { return typeof x === 'number' && isFinite(x); }
  function copy(x) { return Object.assign({}, x); }
  function isDay(k) { return typeof k === 'string' && DAY.test(k) && !isNaN(new Date(k + 'T12:00:00')); }
  function pad(n) { return String(n).padStart(2, '0'); }

  function make(data, now) {
    return {
      name: 'HRT-Daily-backup-' + now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + '.json',
      text: JSON.stringify({ app: APP, format: FORMAT, savedAt: now.toISOString(), data: data }, null, 1)
    };
  }

  /* Gives { data, savedAt, skipped } or { error: 'unreadable' | 'newer' }.
     Anything the app couldn't show is left out and counted, so one bad entry doesn't cost someone the rest. */
  function read(text) {
    var file;
    try { file = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { return { error: 'unreadable' }; }
    if (!isObject(file) || file.app !== APP || !isNumber(file.format) || !isObject(file.data)) return { error: 'unreadable' };
    if (file.format > FORMAT) return { error: 'newer' };
    var from = file.data, skipped = 0;
    function keep(list, ok) {
      if (list === undefined) return [];
      if (!Array.isArray(list)) { skipped++; return []; }
      return list.filter(function (x) { var good = isObject(x) && ok(x); if (!good) skipped++; return good; }).map(copy);
    }
    var data = copy(from), ids = {};
    data.meds = keep(from.meds, function (m) {
      if (!isNumber(m.id) || ids[m.id] || typeof m.name !== 'string' || !m.name || !isNumber(m.interval) || m.interval <= 0) return false;
      return (ids[m.id] = true);
    });
    data.meds.forEach(function (m) {
      m.planned = (Array.isArray(m.planned) ? m.planned : []).filter(isDay);
      if (!(Number.isInteger(m.colorIdx) && m.colorIdx >= 0 && m.colorIdx < COLORS)) delete m.colorIdx;
    });
    data.logs = keep(from.logs, function (l) { return isNumber(l.id) && isNumber(l.medId) && isNumber(l.ts) && Math.abs(l.ts) < 8e15; });
    data.journal = keep(from.journal, function (j) { return isNumber(j.ts) && Math.abs(j.ts) < 8e15 && typeof j.text === 'string'; });
    data.symptoms = {};
    var symptoms = isObject(from.symptoms) ? from.symptoms : {};
    Object.keys(symptoms).forEach(function (k) {
      if (PERIOD.test(k) && isObject(symptoms[k])) data.symptoms[k] = copy(symptoms[k]); else skipped++;
    });
    var care = data.care = isObject(from.care) ? copy(from.care) : {};
    if (care.customSymptoms !== undefined) care.customSymptoms = keep(care.customSymptoms, function (c) { return typeof c.key === 'string' && typeof c.label === 'string'; });
    if (care.hiddenSymptoms !== undefined) care.hiddenSymptoms = (Array.isArray(care.hiddenSymptoms) ? care.hiddenSymptoms : []).filter(function (s) { return typeof s === 'string'; });
    if (care.reminders !== undefined && !isObject(care.reminders)) delete care.reminders;
    if (care.reminders && !isObject(care.reminders.times)) { care.reminders = copy(care.reminders); delete care.reminders.times; }
    var saved = new Date(file.savedAt);
    return { data: data, savedAt: isNaN(saved) ? null : saved, skipped: skipped };
  }

  // "2 treatments, 14 doses, 3 check-ins and 1 journal entry"
  function describe(data) {
    var parts = [[(data.meds || []).length, 'treatment', 'treatments'], [(data.logs || []).length, 'dose', 'doses'],
      [Object.keys(data.symptoms || {}).length, 'check-in', 'check-ins'], [(data.journal || []).length, 'journal entry', 'journal entries']]
      .filter(function (p) { return p[0]; }).map(function (p) { return p[0] + ' ' + p[p[0] === 1 ? 1 : 2]; });
    return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0] || '';
  }

  return { make: make, read: read, describe: describe };
});
