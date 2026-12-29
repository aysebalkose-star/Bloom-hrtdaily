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
  shot('failed');
  const seen = [...sh('uiautomator dump /sdcard/u.xml >/dev/null; cat /sdcard/u.xml').matchAll(/(?:text|content-desc)="([^"]+)"/g)].map(m => m[1]).join(' | ');
  throw new Error(`Never happened: ${what}. On screen: ${seen.slice(0, 1500)}`);
}
const alarms = () => (sh('dumpsys alarm').match(new RegExp(`(RTC_WAKEUP|RTC|type=0)[^\\n]*${PKG}`, 'g')) || []).length;
const launch = () => sh(`am start -W -n ${PKG}/com.hrtdaily.app.MainActivity`);
// Waits for a page that answers: just after the app was wiped or restarted, the old one can still be listed.
async function page() {
  const [device] = await _android.devices(); device.setDefaultTimeout(30000);
  return until('the app is open', async () => {
    const found = await (await device.webView({ pkg: PKG }, { timeout: 5000 })).page();
    await found.evaluate(() => document.readyState);
    return found;
  }, 30);
}
// Parts that don't depend on each other: if one fails, the rest still run, and the test fails at the end.
const failed = [];
async function part(name, run) {
  try { await run(); } catch (e) { failed.push(name); console.error(`FAILED PART: ${name}\n${e.stack}`); shot(`failed-${name}`); sh('input keyevent BACK'); await sleep(1500); }
}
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
const screen = () => sh('uiautomator dump /sdcard/u.xml >/dev/null; cat /sdcard/u.xml');
const doses = () => p.evaluate(() => JSON.parse(localStorage.getItem('hrt-daily-v1')).logs.length);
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
await p.getByRole('button', { name: 'More', exact: true }).click();
await p.getByRole('button', { name: 'Manage your subscription' }).click();
await until('ending the subscription', () => tap('END IT') || tap('End it'), 20);
await p.getByRole('button', { name: 'Unlock more treatments' }).waitFor();
assert.equal(await meds(), 2, 'everything entered is kept');
await p.getByRole('button', { name: 'Today', exact: true }).click();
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

// A new phone: save a backup, wipe the app, and open the backup.
const entries = () => p.evaluate(() => { const d = JSON.parse(localStorage.getItem('hrt-daily-v1') || '{}'); return JSON.stringify([d.meds, d.logs, d.symptoms, d.journal, d.care]); });
const before = await entries();
await p.getByRole('button', { name: 'More', exact: true }).click();
await p.getByRole('button', { name: 'Save a backup' }).click();
await sleep(2000); shot('6c-save-backup');
await until('choosing where to save', () => tap('SAVE') || tap('Save'), 20);
await p.getByText('Backup saved.').waitFor(); shot('6d-backup-saved');
sh(`pm clear ${PKG}`); await sleep(3000); launch(); await sleep(2000); p = await page();
await p.getByRole('button', { name: /Moving from another phone/ }).click();
await p.getByRole('button', { name: 'Open a backup' }).click();
await until('choosing the backup file', () => tap('HRT-Daily-backup-[-0-9]+\\.json'), 30);
await p.getByText('Backup from').waitFor(); await sleep(500); shot('6e-open-backup');
await p.getByRole('button', { name: 'Use this backup' }).click();
await until('Android asks to allow notifications again', () => tap('Allow'), 20);
assert.equal(await entries(), before, 'everything comes back');
assert.equal(await p.locator('#hrtd-paywall').count(), 0, 'no payment needed to get entries back');
await until('reminders are set again', alarms, 20);

// The Home Screen widget, added from the app.
await part('widget', async () => {
await p.getByRole('button', { name: 'More', exact: true }).click();
await p.getByRole('button', { name: 'Add the widget' }).click();
await sleep(1500); shot('6f-add-widget');
await until('adding the widget', () => tap('Add to home screen') || tap('Add automatically') || tap('Add to Home screen') || tap('ADD AUTOMATICALLY'), 20);
sh('input keyevent HOME');
await until('the widget shows the treatment', () => /Next treatment[^]*Estradiol patch/.test(screen()), 30);
shot('6g-widget');
});

// The summary for an appointment, on Android's print screen.
await part('summary', async () => {
launch(); p = await page();
await p.getByRole('button', { name: 'More', exact: true }).click();
await p.getByRole('button', { name: 'Make my summary' }).click();
await until('the print screen', () => /com.android.printspooler/.test(screen()), 30);
await sleep(4000); shot('6h-summary');
sh('input keyevent BACK'); await sleep(2000);
});

// The lock. The emulator has a PIN instead of a finger.
launch(); p = await page();
await p.getByRole('button', { name: 'More', exact: true }).click();
await part('lock', async () => {
const pin = async () => { await sleep(2500); sh('input text 1234'); sh('input keyevent ENTER'); await sleep(2500); };
const lock = () => p.getByRole('switch', { name: /Lock with/ });
assert.equal(await lock().count(), 0, 'no lock offered on a phone without a screen lock');
sh('locksettings set-pin 1234'); sh('input keyevent HOME'); await sleep(1000); launch();
await lock().click(); await pin();
await until('the lock turns on', async () => await lock().getAttribute('aria-checked') === 'true', 20);
shot('6i-lock-on');
sh('input keyevent HOME');
await until('the widget hides the name', () => { const s = screen(); return /Next treatment/.test(s) && !/Estradiol patch/.test(s); }, 20);
shot('6j-widget-locked');
launch(); await sleep(2500); shot('6k-asks'); sh('input keyevent BACK');
await until('the locked screen', () => /HRT Daily is locked/.test(screen()), 20);
assert.ok(!/Treatment reminders/.test(screen()), 'entries can be reached behind the lock');
shot('6l-locked');
await until('tapping Unlock', () => tap('Unlock'), 10); await pin();
await until('it opens with the PIN', () => { const s = screen(); return /Treatment reminders/.test(s) && !/HRT Daily is locked/.test(s); }, 20);
await lock().click(); await pin();
await until('the lock turns off', async () => await lock().getAttribute('aria-checked') === 'false', 20);
});
sh('locksettings clear --old 1234');
launch(); p = await page();
const dosesBefore = await doses();

adb('reboot'); await sleep(5000); adb('wait-for-device');
await until('phone restarted', () => sh('getprop sys.boot_completed').trim() === '1', 150);
await until('reminders are still set after a restart', alarms, 60);

adb('root'); await sleep(3000); adb('wait-for-device');
sh('settings put global auto_time 0');
// First patch day is 3 or 4 days on, at 09:00. Jump to 09:20 on the fourth day.
sh(`date $(date -d "@$(( $(date +%s) + 4*86400 ))" +%m%d0920%Y).00`); sh('am broadcast -a android.intent.action.TIME_SET');
await until('the reminder appears', () => /You have something due today/.test(sh('dumpsys notification --noredact')), 60);
sh('wm dismiss-keyguard; input keyevent WAKEUP'); sh('cmd statusbar expand-notifications'); await sleep(2000); shot('7-notification');
// "Taken", with the app closed. It hasn't been opened since the restart.
await until('tapping Taken', () => tap('Taken') || tap('TAKEN'), 20);
await until('the reminder goes away', () => !/You have something due today/.test(sh('dumpsys notification --noredact').split('Historical')[0].split('mArchive')[0]), 20);
sh('cmd statusbar collapse'); sh('input keyevent HOME');
await part('widget-after-taken', async () => {
  if (!/Next treatment/.test(screen())) { sh('input swipe 900 1100 150 1100 200'); await sleep(1500); } // Android put it on the second Home Screen page
  await until('the widget moves on to the next date', () => { const s = screen(); return /Estradiol patch/.test(s) && !/"(Today|Overdue)"/.test(s); }, 20);
  shot('7b-widget-after-taken');
});

launch(); p = await page();
await p.getByText('Recent doses').waitFor();
assert.ok(await p.getByRole('button', { name: 'New patch' }).count() > 0, 'data is still there');
await until('the dose from the reminder is logged once', async () => await doses() === dosesBefore + 1, 20);
await sleep(1000); shot('8-after-restart');
console.log(failed.length ? `Failed: ${failed.join(', ')}` : 'All checks passed');
process.exit(failed.length ? 1 : process.exitCode);
