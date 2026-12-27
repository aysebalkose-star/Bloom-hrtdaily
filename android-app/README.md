# HRT Daily for Android and iPhone

_The folder is called `android-app` because Android came first. It holds both._

Both apps are the website's app (`../app.html`), bundled inside a small native shell
([Capacitor](https://capacitorjs.com)). They open with no internet and add reminders that run on the phone.
There is one app to maintain: change `../app.html` and the next build of each picks it up.

| File | What it does |
|---|---|
| `build-web.mjs` | Copies `app.html` into `www/`, with React and fonts bundled and website-only parts removed |
| `web/reminders.js` | Works out when treatments are due (tested by `npm test`) |
| `web/native.js` | Sets the phone's notifications and handles the back button |
| `android/` | The Android project |
| `ios/` | The iPhone project. `HrtDailyPlugin.swift` holds buying through Apple and the second copy of entries, `TabsViewController.swift` the tab bar, `AppLock.swift` the Face ID lock, `Widget/` the Home Screen widget |
| `test/device.mjs` | Runs the app on an emulator and checks it |

**Build:** GitHub Actions ("Android app") builds and tests every pull request that touches the app. Open the run
and download `HRT-Daily-test-app`. To build locally you need Node 24, Java 21 and the Android SDK:
`npm ci && npm run sync && cd android && ./gradlew assembleDebug`.

**Test and store versions:** the test app is called "HRT Daily Test" (`com.hrtdaily.app.test`) and is signed with the
throwaway key in this folder. The Google Play version is `com.hrtdaily.app` and needs its own private signing key,
which must never be committed.

**Privacy:** entries stay on the phone. Cloud backup is switched off; copying directly to a new phone still works.
Notifications say only "You have something due today" unless the user chooses to show treatment names.
Reminders are not to-the-minute, so the app doesn't need Android's exact-alarm permission.

## iPhone

**Build:** GitHub Actions ("iPhone app") builds it and uses it on a simulated iPhone with a pretend App Store. On a Mac
with Xcode 26 or later: `npm ci && npm run sync:ios`, then open `ios/App/App.xcodeproj`.

**What differs from Android, and why**
- **Paying:** a monthly subscription through Apple, `com.hrtdaily.app.unlimited.monthly`. The price is set in App Store
  Connect, not in the code. When it ends, people keep their entries but can't add more treatments. Unlock codes are left out
  because Apple's [rule 3.1.1](https://developer.apple.com/app-store/review/guidelines/) doesn't allow them.
- **Links:** no blog or sign-up links, because the website sells access. Outside the US, Apple doesn't allow an app to
  lead people to other ways of paying.
- **iPhone features:** Apple's tab bar replaces the page's own, a dose logged gives a tap you can feel, More has a lock with
  Face ID, and there is a Home Screen and Lock Screen widget with the next treatment. The app writes the next dates to a
  shared file for the widget, without treatment names while the lock is on. Apple rejects apps that are only a repackaged
  website ([rule 4.2](https://developer.apple.com/app-store/review/guidelines/)), so keep these working.
- **Reminders:** an iPhone keeps 64 per app. If the list is full, the last one asks the person to open the app, which plans more.
- **Storage:** iOS can clear a web view's storage, so a second copy of the entries is kept in a file on the phone and put
  back if needed. Both are left out of backups, because Apple doesn't allow health information in iCloud. Someone changing
  phones may therefore lose their entries until the app can save and load a copy.

**Before the App Store**
- [ ] Apple Developer account. Ask Apple whether a personal HRT tracker needs a company account (rule 5.1.1(ix)).
- [ ] In App Store Connect: the app `com.hrtdaily.app`, and a monthly auto-renewing subscription `com.hrtdaily.app.unlimited.monthly` at $7 (Ayse's price for now)
      in a group called "HRT Daily Unlimited".
- [ ] Signing, with the App Group `group.com.hrtdaily.app` for the app and its widget (`com.hrtdaily.app.widget`), and a first upload to TestFlight.
- [ ] `../privacy.html`: say that iPhone subscriptions are handled by Apple.
- [ ] `hrtdaily.com/phone-app.html` live (PR #31): it is the support page and the privacy link Apple requires.
- [ ] In App Store Connect: the paid apps agreement with bank and tax details, age rating, privacy answers ("no data collected"),
      "not a regulated medical device" (required for new Health & Fitness apps), and EU trader status (shows an address, phone and email).
- [ ] Listing text, review notes and screenshots (one iPhone size is enough, the app isn't made for iPad).
- [ ] Try on a real iPhone: subscribing, restoring, cancelling, reminders.
