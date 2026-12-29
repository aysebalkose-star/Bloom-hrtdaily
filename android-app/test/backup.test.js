const test = require('node:test');
const assert = require('node:assert');
process.env.TZ = 'Europe/London';
const { make, read, describe } = require('../web/backup.js');

const now = new Date('2026-12-31T23:30:00');
const data = {
  meds: [{ id: 1, name: 'Estradiol patch', method: 'patch', interval: 3.5, colorIdx: 0, planned: ['2027-01-02'] }, { id: 2, name: 'Progesterone “nightly” 💊', method: 'pill', interval: 1, planned: [] }],
  logs: [{ id: 5, medId: 1, ts: now.getTime() }],
  symptoms: { '2026-12-31': { flushes: 2, c1: 0 }, 'W:2026-12-28': { sleep: 0 }, 'M:2026-12': { mood: 3 } },
  journal: [{ ts: 1, text: 'line one\nline two <b>', milestone: true }],
  care: { symptomFreq: 'weekly', customSymptoms: [{ key: 'c1', label: 'Itchy skin' }], hiddenSymptoms: ['mood'], reminders: { on: true, names: false, times: { 1: '08:15' } } }
};
const wrap = (d, more) => JSON.stringify({ app: 'HRT Daily', format: 1, savedAt: now.toISOString(), data: d, ...more });

test('everything comes back exactly as it was saved', () => {
  const file = make(data, now), back = read(file.text);
  assert.equal(file.name, 'HRT-Daily-backup-2026-12-31.json');
  assert.deepEqual(back, { data, savedAt: now, skipped: 0 });
});
test('other files are refused', () => {
  for (const t of ['', 'hello', '[]', 'null', '{}', '{"meds":[]}', wrap([]), wrap(null), wrap(data, { app: 'Other' })]) assert.deepEqual(read(t), { error: 'unreadable' });
  assert.deepEqual(read(wrap(data, { format: 2 })), { error: 'newer' });
});
test('entries the app could not show are left out and counted', () => {
  const back = read(wrap({
    meds: [data.meds[0], { id: 1, name: 'Same id', interval: 1 }, { id: 3, name: 'No rhythm' }, null, { id: 4, name: 'Odd colour', interval: 7, colorIdx: 99, planned: 'x' }],
    logs: [data.logs[0], { id: 6, medId: 1, ts: 'soon' }], symptoms: { today: {}, '2026-12-01': { flushes: 1 } }, journal: {}
  }));
  assert.deepEqual(back.data.meds, [data.meds[0], { id: 4, name: 'Odd colour', interval: 7, planned: [] }]);
  assert.equal(back.data.logs.length, 1);
  assert.deepEqual(back.data.symptoms, { '2026-12-01': { flushes: 1 } });
  assert.deepEqual(back.data.journal, []);
  assert.equal(back.skipped, 6);
});
test('describes what is inside', () => {
  assert.equal(describe(data), '2 treatments, 1 dose, 3 check-ins and 1 journal entry');
  assert.equal(describe({ meds: [{}] }), '1 treatment');
  assert.equal(describe({}), '');
});
