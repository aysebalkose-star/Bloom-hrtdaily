# HRT Daily for Android and iPhone

_The folder is called `android-app` because Android came first. It holds both._

Both apps are the website's app (`../app.html`), bundled inside a small native shell
([Capacitor](https://capacitorjs.com)). They open with no internet and add reminders that run on the phone.
There is one app to maintain: change `../app.html` and the next build of each picks it up.

| File | What it does |
|---|---|
| `build-web.mjs` | Copies `app.html` into `www/`, with React and fonts bundled and website-only parts removed |
| `web/reminders.js` | Works out when treatments are due (tested by `npm test`) |
| `web/reviews.js` | Decides when to ask for a store review (tested by `npm test`) |
| `web/backup.js` | Makes the backup file, and checks one before it replaces anything (tested by `npm test`) |
| `web/summary.js` | Makes the page for an appointment (tested by `npm test`) |
| `web/native.js` | Joins the page to the phone: reminders, backup, lock, widget, buying, the back button |
| `android/` | The Android project. `Reminders.java` shows reminders and handles "Taken", `NextWidget.java` is the Home Screen widget, `AppLock.java` the lock |
| `ios/` | The iPhone project. `HrtDailyPlugin.swift` holds buying through Apple and the second copy of entries, `TabsViewController.swift` the tab bar, `AppLock.swift` the Face ID lock, `Widget/` the Home Screen widget |
| `../phone-app.html` | Terms and privacy for both phone apps, with no prices or shop links |
| `test/device.mjs` | Runs the app on an emulator and checks it |

**Build:** GitHub Actions ("Android app") builds and tests every pull request that touches the app. Open the run
and download `HRT-Daily-test-app`. To build locally you need Node 24, Java 21 and the Android SDK:
`npm ci && npm run sync && cd android && ./gradlew assembleDebug`.

**Test and store versions:** the test app is called "HRT Daily Test" (`com.hrtdaily.app.test`) and is signed with the
throwaway key in this folder. The Google Play version is `com.hrtdaily.app` and needs its own private signing key,
which must never be committed.

**Links:** neither app links to the blog or sign-up form, because the website sells access and the stores don't let an app
lead people to other ways of paying.

**Privacy:** entries stay on the phone. Cloud backup is switched off; copying directly to a new phone still works.
Notifications say only "You have something due today" unless the user chooses to show treatment names.
Reminders are not to-the-minute, so the app doesn't need Android's exact-alarm permission.

**Backup:** More has "Save a backup" and "Open a backup". The person picks the place on the phone's own screen; nothing is sent
anywhere by itself. The file is plain JSON and not locked. Opening one replaces what is on the phone, after asking, and works
without a subscription. On iPhone never suggest iCloud: Apple doesn't allow health information there.

**"Taken" on a reminder** logs the dose without opening the app. The phone writes it down, and `web/native.js` adds it to the
entries when the page next runs. The button never names a treatment. With the lock on, the phone has to be unlocked first.
Later reminders are worked out again when the app opens.

**Summary:** only lists what was entered. Keep it free of advice, scores and dose sums, or the stores may treat the app as a
medical device.

**Paying:** a monthly subscription through Google Play (`PlayStore.java`). The price comes from Play Console, so changing
it needs no new app version. When it ends, people keep their entries but can't add more treatments. Google only sells
inside published apps, so the test app uses a pretend store and never takes money. **The real purchase has not been tried
yet**; that needs a Play Console account.

**Reviews:** `web/reviews.js` decides when to ask, `web/native.js` asks just after a treatment is logged, and the store shows its
own prompt or nothing at all. At the earliest after two weeks and ten logged treatments, at most every 122 days, never within
a few days of a hardest-level symptom. Don't add a question first, a reward, or a button that opens the prompt: Google
[doesn't allow](https://developer.android.com/guide/playcore/in-app-review) it.

**Before Google Play**
- [ ] Google Play developer account. Ask Google whether a personal HRT tracker needs an Organization account.
- [ ] A private signing key, and the app `com.hrtdaily.app` uploaded to internal testing.
- [ ] In Play Console, *Monetize with Play > Subscriptions*: product ID `com.hrtdaily.app.unlimited.monthly`, name "HRT Daily
      Unlimited", one auto-renewing monthly base plan at $7 (Ayse's price for now). Activate it.
- [ ] Add your own Google account as a licence tester, then try subscribing, cancelling and restoring with no real charge.
- [ ] Store listing, data safety, health declaration and the rest: see "Android app: ready for Google Play?" in the project.

**Unlock codes from the website don't work in the phone apps.** Apple forbids them. Google requires its own billing for paid
features, and its [payments policy](https://support.google.com/googleplay/android-developer/answer/9858738) doesn't say codes are
allowed, so the box was taken out to avoid a rejection. To bring it back on Android if Google says yes, change `CODES` in `../paywall.js`.

## iPhone

**Build:** GitHub Actions ("iPhone app") builds it and uses it on a simulated iPhone with a pretend App Store. On a Mac
with Xcode 26 or later: `npm ci && npm run sync:ios`, then open `ios/App/App.xcodeproj`.

**What differs from Android, and why**
- **Paying:** a monthly subscription through Apple, `com.hrtdaily.app.unlimited.monthly`. The price is set in App Store
  Connect, not in the code. When it ends, people keep their entries but can't add more treatments. Unlock codes are left out
  because Apple's [rule 3.1.1](https://developer.apple.com/app-store/review/guidelines/) doesn't allow them.
- **iPhone features** (Android has its own lock and widget too)**:** Apple's tab bar replaces the page's own, a dose logged gives a tap you can feel, More has a lock with
  Face ID, and there is a Home Screen and Lock Screen widget with the next treatment. The app writes the next dates to a
  shared file for the widget, without treatment names while the lock is on. Apple rejects apps that are only a repackaged
  website ([rule 4.2](https://developer.apple.com/app-store/review/guidelines/)), so keep these working.
- **Reminders:** an iPhone keeps 64 per app. If the list is full, the last one asks the person to open the app, which plans more.
- **Storage:** iOS can clear a web view's storage, so a second copy of the entries is kept in a file on the phone and put
  back if needed. Both are left out of backups, because Apple doesn't allow health information in iCloud. Someone changing
  phones moves their entries with a backup file.

**Before the App Store**
- [ ] Apple Developer account. Ask Apple whether a personal HRT tracker needs a company account (rule 5.1.1(ix)).
- [ ] In App Store Connect: the app `com.hrtdaily.app`, and a monthly auto-renewing subscription `com.hrtdaily.app.unlimited.monthly` at $7 (Ayse's price for now)
      in a group called "HRT Daily Unlimited".
- [ ] Signing, with the App Group `group.com.hrtdaily.app` for the app and its widget (`com.hrtdaily.app.widget`), and a first upload to TestFlight.
- [ ] `hrtdaily.com/phone-app.html` live (PR #31): it is the support page and the privacy link Apple requires.
- [ ] In App Store Connect: the paid apps agreement with bank and tax details, age rating, privacy answers ("no data collected"),
      "not a regulated medical device" (required for new Health & Fitness apps), and EU trader status (shows an address, phone and email).
- [ ] Listing text, review notes and screenshots (one iPhone size is enough, the app isn't made for iPad).
- [ ] Try on a real iPhone: subscribing, restoring, cancelling, reminders.
