const test = require('node:test');
const assert = require('node:assert');
process.env.TZ = 'Europe/London';
const { make, html } = require('../web/summary.js');
const now = new Date('2026-03-31T10:00:00'), ts = s => new Date(s).getTime();
const data = {
  meds: [{ id: 1, name: 'Patch <50>', interval: 3.5 }, { id: 2, name: 'Pill', interval: 1 }],
  logs: [{ medId: 1, ts: ts('2026-03-02T09:00') }, { medId: 1, ts: ts('2026-03-01T09:00') }, { medId: 2, ts: ts('2026-03-30T08:00') }, { medId: 2, ts: ts('2026-03-30T21:00') }],
  symptoms: { '2026-03-30': { mood: 3, c1: 0 }, '2026-02-01': { mood: 0 }, 'W:2026-02-23': { mood: 1 }, 'M:2026-03': { mood: 3 }, 'M:2026-02': { mood: 0 } },
  journal: [{ ts: ts('2026-03-05T09:00'), text: 'Slept <b>well</b>' }]
};
const symptoms = [{ key: 'mood', label: 'Mood', opts: ['Low', 'Flat', 'OK', 'Good'] }, { key: 'c1', label: 'Itchy', opts: ['None', 'Mild'] }, { key: 'x', label: 'Unused', opts: ['No'] }];
const summary = o => make(data, { days: 30, symptoms, ...o }, now);

test('only the chosen dates, first and last day included', () => {
  const s = summary();
  assert.equal(s.from, '2026-03-02');
  assert.deepEqual(s.meds.map(m => [m.every, m.doses, m.days]), [['twice weekly', 1, ['Mar 2']], ['daily', 2, ['Mar 30 (×2)']]]);
});
test('daily, weekly and monthly check-ins count when any of it falls inside', () => {
  const s = summary(); // the week of Feb 23 ends on Mar 1, the day before
  assert.equal(s.checkins, 2);
  assert.deepEqual(s.symptoms.map(x => [x.label, x.tally]), [['Mood', [0, 0, 0, 2]], ['Itchy', [1, 0]]]);
  assert.equal(summary({ days: 31 }).checkins, 3);
});
test('the journal is left out unless asked for, and nothing typed can become code', () => {
  assert.ok(!html(summary()).includes('Slept'));
  const page = html(summary({ journal: true }));
  assert.ok(page.includes('Slept &lt;b&gt;well&lt;/b&gt;') && page.includes('Patch &lt;50&gt;'));
});
test('nothing entered still makes a page', () => {
  assert.match(html(make({ meds: [], logs: [], symptoms: {}, journal: [] }, { days: 30, symptoms }, now)), /None entered.*No check-ins/s);
});
