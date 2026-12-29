/* The page people can print or save for an appointment. It only lists what they entered: no advice, no scores, no dose sums.
   Pure function, no phone access, so `npm test` can check it. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.hrtdSummary = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function dayKey(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function day(key, year) { return new Date(key + 'T12:00:00').toLocaleDateString('en-US', year ? { month: 'long', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' }); }
  function count(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function every(n) {
    if (!(n > 0)) return '';
    if (n === 1) return 'daily';
    if (n === 3.5) return 'twice weekly';
    if (n === 7) return 'weekly';
    return n % 7 === 0 ? 'every ' + n / 7 + ' weeks' : 'every ' + n + ' days';
  }

  // Check-ins can cover a day, a week (W:Monday) or a month (M:2026-12). Counts if any of it falls inside the dates.
  function overlaps(key, from, to) {
    var start = key, end = key, d;
    if (key.indexOf('W:') === 0) { start = key.slice(2); d = new Date(start + 'T12:00:00'); d.setDate(d.getDate() + 6); end = dayKey(d); }
    if (key.indexOf('M:') === 0) { start = key.slice(2) + '-01'; end = key.slice(2) + '-31'; }
    return start <= to && end >= from;
  }

  /* opts: { days, journal: true to include journal entries, symptoms: [{key, label, opts: [words, from 0 up]}] } */
  function make(data, opts, now) {
    var to = dayKey(now), start = new Date(now); start.setDate(start.getDate() - opts.days + 1);
    var from = dayKey(start), inside = function (key) { return key >= from && key <= to; };
    var meds = data.meds.map(function (med) {
      var ts = data.logs.filter(function (l) { return l.medId === med.id && inside(dayKey(new Date(l.ts))); }).map(function (l) { return l.ts; }).sort(function (a, b) { return a - b; });
      var perDay = {}, keys = [];
      ts.forEach(function (t) { var k = dayKey(new Date(t)); if (!perDay[k]) keys.push(k); perDay[k] = (perDay[k] || 0) + 1; });
      return { name: med.name, every: every(med.interval), doses: ts.length, days: keys.map(function (k) { return day(k) + (perDay[k] > 1 ? ' (×' + perDay[k] + ')' : ''); }) };
    });
    var checked = Object.keys(data.symptoms).filter(function (k) { return overlaps(k, from, to); });
    var symptoms = opts.symptoms.map(function (s) {
      var tally = s.opts.map(function () { return 0; }), total = 0;
      checked.forEach(function (k) { var v = data.symptoms[k][s.key]; if (s.opts[v] !== undefined) { tally[v]++; total++; } });
      return { label: s.label, levels: s.opts, tally: tally, total: total };
    }).filter(function (s) { return s.total; });
    var journal = opts.journal ? data.journal.filter(function (j) { return inside(dayKey(new Date(j.ts))); }).sort(function (a, b) { return a.ts - b.ts; }) : [];
    return { from: from, to: to, meds: meds, checkins: checked.length, symptoms: symptoms, journal: journal };
  }

  function html(s) {
    var h = '<h1>HRT summary</h1><p class="q">' + day(s.from, true) + ' to ' + day(s.to, true) + '</p><h2>Treatments</h2>';
    h += s.meds.length ? s.meds.map(function (m) {
      return '<div class="m"><p><b>' + esc(m.name) + '</b>' + (m.every ? ' · set to ' + m.every : '') + ' · ' + count(m.doses, 'dose logged', 'doses logged') + '</p>' +
        (m.days.length ? '<p class="q">' + m.days.join(', ') + '</p>' : '') + '</div>';
    }).join('') : '<p>None entered.</p>';
    h += '<h2>Symptoms</h2>';
    h += s.symptoms.length ? '<p class="q">How often each answer was chosen, from ' + count(s.checkins, 'check-in', 'check-ins') + '.</p><table>' + s.symptoms.map(function (x) {
      return '<tr><th>' + esc(x.label) + '</th><td>' + x.levels.map(function (w, i) { return x.tally[i] ? esc(w) + ': ' + x.tally[i] : ''; }).filter(Boolean).join(' · ') + '</td></tr>';
    }).join('') + '</table>' : '<p>No check-ins in this period.</p>';
    if (s.journal.length) h += '<h2>Journal</h2>' + s.journal.map(function (j) { return '<div class="m"><p><b>' + day(dayKey(new Date(j.ts))) + '</b> ' + esc(j.text).replace(/\n/g, '<br>') + '</p></div>'; }).join('');
    h += '<p class="f">Entered by the person using HRT Daily. This is a record, not medical advice.</p>';
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>HRT summary</title><style>' +
      'body{font:12pt/1.45 Georgia,serif;color:#111;margin:24px;overflow-wrap:break-word}h1{font-size:20pt;margin:0}h2{font-size:14pt;margin:20px 0 6px;border-bottom:1px solid #999}p{margin:4px 0}' +
      '.q{color:#444;font-size:11pt}.m{margin:0 0 10px;break-inside:avoid}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:5px 12px 5px 0;border-bottom:1px solid #ddd;font-weight:normal}' +
      'th{font-weight:bold;width:34%}tr{break-inside:avoid}.f{margin-top:24px;color:#444;font-size:10pt}</style></head><body>' + h + '</body></html>';
  }
  return { make: make, html: html };
});
