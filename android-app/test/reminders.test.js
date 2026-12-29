const test = require('node:test');
const assert = require('node:assert');
process.env.TZ = 'Europe/London';
const { build, datesFor, dayKey, nextDay, dayAfterNext, addTaken } = require('../web/reminders.js');

const now = new Date('2026-03-10T08:00:00');
const ts = s => new Date(s).getTime();
const make = (med, logs = [], rem = {}) => ({ meds: [{ id: 1, name: 'Estradiol patch', interval: 3.5, planned: [], ...med }], logs: logs.map((t, i) => ({ id: i, medId: 1, ts: ts(t) })), care: { reminders: { on: true, ...rem } } });
const days = (data, n, at = now) => datesFor(data, data.meds[0], at).slice(0, n).map(dayKey);

test('off, or never started: nothing scheduled', () => {
  assert.equal(build(make({}, ['2026-03-09T08:00'], { on: false }), now).length, 0);
  assert.equal(build(make({}), now).length, 0);
  assert.equal(build({}, now).length, 0);
});
test('twice-weekly patch alternates 3 and 4 days', () => {
  assert.deepEqual(days(make({}, ['2026-03-09T08:00']), 4), ['2026-03-12', '2026-03-16', '2026-03-19', '2026-03-23']);
});
test('daily: today if not logged and time is ahead, otherwise tomorrow', () => {
  assert.equal(days(make({ interval: 1 }, ['2026-03-09T09:00']), 1)[0], '2026-03-10');
  assert.equal(days(make({ interval: 1 }, ['2026-03-10T07:00']), 1)[0], '2026-03-11');
  assert.equal(days(make({ interval: 1 }, ['2026-03-09T09:00']), 1, new Date('2026-03-10T10:00'))[0], '2026-03-11');
});
test('overdue: one reminder at the next chance, then the usual rhythm', () => {
  assert.deepEqual(days(make({ interval: 7 }, ['2026-02-20T09:00']), 3), ['2026-03-10', '2026-03-13', '2026-03-20']);
});
test('planned dates win, past ones and a logged today are skipped', () => {
  const planned = ['2026-03-01', '2026-03-10', '2026-03-15'];
  assert.deepEqual(days(make({ planned }, ['2026-03-08T09:00']), 5), ['2026-03-10', '2026-03-15']);
  assert.deepEqual(days(make({ planned }, ['2026-03-10T07:30']), 5), ['2026-03-15']);
});
test('a clock change keeps the day and the local time', () => {
  const out = datesFor(make({ interval: 1 }, ['2026-03-10T07:00']), make({}).meds[0] && { id: 1, name: 'x', interval: 1 }, now).slice(0, 25);
  assert.ok(out.every(d => d.getHours() === 9));
  assert.equal(new Set(out.map(dayKey)).size, 25);
});
test('12-week pellet is still covered', () => {
  assert.equal(days(make({ interval: 84 }, ['2026-03-10T07:00']), 1)[0], '2026-06-02');
});
test('chosen time, night default for progesterone, shared notification, private by default', () => {
  const data = make({}, ['2026-03-09T08:00'], { times: { 1: '07:15' } });
  assert.equal(build(data, now)[0].at.getHours(), 7);
  const p = make({ name: 'Progesterone capsule', interval: 1 }, ['2026-03-09T21:00']);
  assert.equal(build(p, now)[0].at.getHours(), 21);
  const two = { meds: [{ id: 1, name: 'A', interval: 1 }, { id: 2, name: 'B', interval: 1 }], logs: [{ medId: 1, ts: ts('2026-03-09T09:00') }, { medId: 2, ts: ts('2026-03-09T09:00') }], care: { reminders: { on: true } } };
  assert.equal(build(two, now).length, 60);
  assert.ok(!/A|B/.test(build(two, now)[0].body));
  two.care.reminders.names = true;
  assert.equal(build(two, now)[0].body, 'Due today: A, B');
});
test('stays under Android\'s alarm limit', () => {
  const meds = Array.from({ length: 12 }, (_, i) => ({ id: i, name: 'm' + i, interval: 1 }));
  const times = Object.fromEntries(meds.map((m, i) => [i, String(8 + i).padStart(2, '0') + ':00']));
  const out = build({ meds, logs: meds.map(m => ({ medId: m.id, ts: ts('2026-03-09T09:00') })), care: { reminders: { on: true, times } } }, now);
  assert.ok(out.length <= 400);
  assert.equal(new Set(out.map(n => n.id)).size, out.length);
});
test('iPhone: keeps the soonest 64 and the last one says to open the app', () => {
  const meds = [{ id: 1, name: 'A', interval: 1 }, { id: 2, name: 'B', interval: 1 }, { id: 3, name: 'Pellet', interval: 84 }];
  const data = { meds, logs: meds.map(m => ({ medId: m.id, ts: ts('2026-03-09T07:00') })), care: { reminders: { on: true, times: { 1: '09:00', 2: '20:00', 3: '10:00' } } } };
  const out = build(data, now, 64);
  assert.equal(out.length, 64);
  assert.equal(dayKey(out[63].at), '2026-04-10');
  assert.match(out[63].body, /Open HRT Daily to keep/);
  assert.ok(out.slice(0, 63).every(n => !/Open HRT/.test(n.body)));
  const few = build(make({}, ['2026-03-09T08:00']), now, 64);
  assert.equal(few.length, 64);
  const planned = build(make({ planned: ['2026-03-12', '2026-03-15'] }, ['2026-03-09T08:00']), now, 64);
  assert.equal(planned.length, 2);
  assert.ok(planned.every(n => !/Open HRT/.test(n.body)));
});
test('widget: next day is planned, counted from the last dose, or overdue', () => {
  const at = data => nextDay(data, data.meds[0], now);
  assert.equal(at(make({ interval: 3.5 }, ['2026-03-10T07:00'])), '2026-03-13');
  assert.equal(at(make({ interval: 1 }, ['2026-03-05T09:00'])), '2026-03-06');
  assert.equal(at(make({ planned: ['2026-03-10', '2026-03-15'] }, ['2026-03-09T08:00'])), '2026-03-10');
  assert.equal(at(make({ planned: ['2026-03-10', '2026-03-15'] }, ['2026-03-10T07:00'])), '2026-03-15');
  assert.equal(at(make({ interval: 1 }, [])), null);
});
test('the button names no treatment, and says "All taken" when several are due together', () => {
  const data = make({ interval: 1 }, ['2026-03-09T09:00'], { names: true });
  assert.deepEqual([build(data, now)[0].button, build(data, now)[0].meds], ['Taken', [1]]);
  data.meds.push({ id: 2, name: 'Gel', interval: 1, planned: [] }); data.logs.push({ id: 9, medId: 2, ts: ts('2026-03-09T09:00') });
  assert.deepEqual([build(data, now)[0].button, build(data, now)[0].meds], ['All taken', [1, 2]]);
});
test('doses logged from a reminder are added once, and not for a deleted treatment', () => {
  const data = make({}, ['2026-03-09T09:00']), dose = { id: 50, medId: 1, ts: ts('2026-03-12T09:05') };
  const once = addTaken(data, [dose, { id: 51, medId: 7, ts: 1 }]);
  assert.deepEqual(once.logs.slice(1), [dose]);
  assert.equal(addTaken(once, [dose]).logs.length, 2);
});
test('after the next dose, the widget knows the one after', () => {
  assert.equal(dayAfterNext(make({ interval: 1 }, ['2026-03-09T09:00']), make({}).meds[0] && { id: 1, interval: 1 }, now), '2026-03-11');
  const planned = ['2026-03-12', '2026-03-20'];
  assert.equal(dayAfterNext(make({ planned }, ['2026-03-09T09:00']), { id: 1, interval: 3.5, planned }, now), '2026-03-20');
});
