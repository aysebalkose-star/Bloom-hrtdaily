const test = require('node:test');
const assert = require('node:assert');
process.env.TZ = 'Europe/London';
const { goodTime } = require('../web/reviews.js');

const DAY = 86400000, now = new Date('2026-06-17T09:00:00'); // a Wednesday
const make = (count, firstDaysAgo, symptoms) => ({
  logs: Array.from({ length: count }, (_, i) => ({ id: i, medId: 1, ts: i ? now.getTime() : now.getTime() - firstDaysAgo * DAY })), symptoms });

test('waits for ten logged treatments over two weeks', () => {
  assert.equal(goodTime({}, 0, now), false);
  assert.equal(goodTime(make(9, 30), 0, now), false);
  assert.equal(goodTime(make(10, 13), 0, now), false);
  assert.equal(goodTime(make(10, 14), 0, now), true);
});
test('asks again after 122 days, not before', () => {
  assert.equal(goodTime(make(50, 300), now.getTime() - 121 * DAY, now), false);
  assert.equal(goodTime(make(50, 300), now.getTime() - 122 * DAY, now), true);
});
test('never in a hard spell', () => {
  const ok = s => goodTime(make(20, 30, s), 0, now);
  assert.equal(ok({ '2026-06-17': { 'Night sweats': 3 } }), false);
  assert.equal(ok({ '2026-06-16': { mood: 0 } }), false);
  assert.equal(ok({ 'W:2026-06-15': { c123: 3 } }), false, 'own symptom, weekly');
  assert.equal(ok({ 'M:2026-06': { sleep: 0 } }), false, 'monthly');
  assert.equal(ok({ '2026-06-17': { mood: 3, 'Night sweats': 0, flushes: 2 } }), true, 'a good day');
  assert.equal(ok({ '2026-06-05': { flushes: 3 }, 'M:2026-04': { flushes: 3 } }), true, 'long past');
});
