// Runs the real app on an Android emulator (or a phone plugged in by USB): `node test/device.mjs app.apk`
// Checks: opens with no internet, saves data, reminders get set, survive a restart, and appear on time.
import { _android } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert';

const PKG = 'com.hrtdaily.app.test', apk = process.argv[2];
mkdirSync('screenshots', { recursive: true });
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1e8 });
const sh = c => adb('shell', c);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = n => { sh('screencap -p /sdcard/s.png'); adb('pull', '/sdcard/s.png', `screenshots/${n}.png`); console.log('screenshot', n); };
async function until(what, fn, secs = 60) {
  for (let i = 0; i < secs; i++) { try { const v = await fn(); if (v) { console.log('ok:', what); return v; } } catch { /* not ready */ } await sleep(1000); }
  shot('failed'); throw new Error('Never happened: ' + what);
}
const alarms = () => (sh('dumpsys alarm').match(new RegExp(`(RTC_WAKEUP|RTC|type=0)[^\\n]*${PKG}`, 'g')) || []).length;
const launch = () => sh(`am start -W -n ${PKG}/com.hrtdaily.app.MainActivity`);
async function page() { const [device] = await _android.devices(); device.setDefaultTimeout(30000); return (await device.webView({ pkg: PKG })).page(); }
function tap(label) {
  sh('uiautomator dump /sdcard/u.xml');
  const m = sh('cat /sdcard/u.xml').match(new RegExp(`text="${label}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`));
  if (!m) return false;
  const [x1, y1, x2, y2] = m.slice(1).map(Number);
  sh(`input tap ${(x1 + x2) / 2} ${(y1 + y2) / 2}`);
  return true;
}

adb('install', '-r', apk);
sh('svc wifi disable; svc data disable'); // no internet from the first launch
launch();
let p = await page();
p.on('pageerror', e => { console.error('page error', e.message); process.exitCode = 1; });
await p.getByRole('button', { name: /Estradiol patch/ }).waitFor();
shot('1-first-open');
await p.getByRole('button', { name: /Estradiol patch/ }).click();
await p.getByRole('button', { name: 'New patch' }).click();
await sleep(1000); shot('2-today');
await p.getByRole('button', { name: /Want a reminder/ }).click();
await p.getByRole('switch', { name: 'Treatment reminders' }).click();
await until('Android asks to allow notifications', () => tap('Allow'), 20);
await p.getByLabel('Reminder time for Estradiol patch').waitFor();
await sleep(2000); shot('3-reminders');
console.log('alarms set:', await until('reminders are set on the phone', alarms, 20));
await p.getByRole('button', { name: 'Unlock more treatments' }).click();
await p.getByRole('button', { name: 'Subscribe · $7.00 a month' }).waitFor();
await sleep(500); shot('4-unlock');
assert.equal(await p.getByText('$39').count(), 0, 'no outside price in the Android app');
assert.equal(await p.locator('#hrtd-code').count(), 0, 'no website codes in the Android app');
sh('input keyevent BACK'); await sleep(800);
assert.equal(await p.locator('#hrtd-paywall').count(), 0, 'back closes the unlock box');
sh('input keyevent BACK'); await sleep(800);
await p.getByText('Recent doses').waitFor(); console.log('ok: back returns to Today');
// Subscribing, in the test app's pretend store. The second treatment is the one that asks for it.
const meds = () => p.evaluate(() => JSON.parse(localStorage.getItem('hrt-daily-v1')).meds.length);
async function addTreatment(name) {
  await p.getByRole('button', { name: '+ Add', exact: true }).click();
  await p.getByPlaceholder('Name, e.g. Estradiol patch 50mcg').fill(name);
  await p.getByRole('button', { name: 'Add to my plan' }).click();
}
await addTreatment('Second treatment');
await p.getByRole('button', { name: /^Subscribe/ }).click();
await until('backing out of the store', () => tap('CANCEL') || tap('Cancel'), 20);
await sleep(500); assert.equal(await meds(), 1, 'nothing is added without paying');
await p.getByRole('button', { name: /^Subscribe/ }).click();
await sleep(1000); shot('4b-pretend-store');
await until('subscribing', () => tap('SUBSCRIBE') || tap('Subscribe'), 20);
await until('the waiting treatment is added', async () => await meds() === 2, 20);
await p.getByRole('button', { name: 'More' }).click();
await p.getByRole('button', { name: 'Manage your subscription' }).click();
await until('ending the subscription', () => tap('END IT') || tap('End it'), 20);
await p.getByRole('button', { name: 'Unlock more treatments' }).waitFor();
assert.equal(await meds(), 2, 'everything entered is kept');
await p.getByRole('button', { name: 'Today' }).click();
await addTreatment('Third treatment');
await p.getByRole('button', { name: /^Subscribe/ }).waitFor();
assert.equal(await meds(), 2, 'no more can be added');
console.log('ok: an ended subscription keeps entries and stops new treatments');
sh('input keyevent BACK'); await sleep(2500);
await p.getByRole('button', { name: 'Calendar' }).click(); await sleep(500); shot('5-calendar');
await p.getByRole('button', { name: 'Symptoms' }).click(); await sleep(500); shot('6-symptoms');

// The review request: not on a first day, but after two weeks and ten logged treatments. The app is restarted to load the made-up history.
assert.equal(await p.evaluate(() => localStorage.getItem('hrtd_review_asked')), null, 'no review request on the first day');
await p.evaluate(() => {
  const d = JSON.parse(localStorage.getItem('hrt-daily-v1')), id = d.meds[0].id;
  for (let i = 1; i <= 10; i++) d.logs.unshift({ id: i, medId: id, ts: Date.now() - i * 2 * 86400000 });
  localStorage.setItem('hrt-daily-v1', JSON.stringify(d)); location.reload();
});
await p.getByRole('button', { name: 'New patch' }).first().click();
await until('the review request', () => /review request can appear/.test(sh('uiautomator dump /sdcard/u.xml; cat /sdcard/u.xml')), 20);
shot('6b-review'); await until('closing it', () => tap('CLOSE') || tap('Close'), 10);
await p.getByRole('button', { name: 'New patch' }).first().click(); await sleep(3000);
assert.ok(!/review request can appear/.test(sh('uiautomator dump /sdcard/u.xml; cat /sdcard/u.xml')), 'asks once, not every time');
console.log('ok: asks for a review once');

adb('reboot'); await sleep(5000); adb('wait-for-device');
await until('phone restarted', () => sh('getprop sys.boot_completed').trim() === '1', 150);
await until('reminders are still set after a restart', alarms, 60);

adb('root'); await sleep(3000); adb('wait-for-device');
sh('settings put global auto_time 0');
// First patch day is 3 or 4 days on, at 09:00. Jump to 09:20 on the fourth day.
sh(`date $(date -d "@$(( $(date +%s) + 4*86400 ))" +%m%d)0920$(date +%Y).00`); sh('am broadcast -a android.intent.action.TIME_SET');
await until('the reminder appears', () => /You have something due today/.test(sh('dumpsys notification --noredact')), 60);
sh('wm dismiss-keyguard; input keyevent WAKEUP'); sh('cmd statusbar expand-notifications'); await sleep(2000); shot('7-notification');
sh('cmd statusbar collapse');

launch(); p = await page();
await p.getByText('Recent doses').waitFor();
assert.ok(await p.getByRole('button', { name: 'New patch' }).count() > 0, 'data is still there');
await sleep(1000); shot('8-after-restart');
console.log('All checks passed');
process.exit();
