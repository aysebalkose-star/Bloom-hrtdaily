# HRT Daily for Android

The Android app is the website's app (`../app.html`), bundled inside a small native shell
([Capacitor](https://capacitorjs.com)). It opens with no internet and adds reminders that run on the phone.
There is one app to maintain: change `../app.html` and the next Android build picks it up.

| File | What it does |
|---|---|
| `build-web.mjs` | Copies `app.html` into `www/`, with React and fonts bundled and website-only parts removed |
| `web/reminders.js` | Works out when treatments are due (tested by `npm test`) |
| `web/native.js` | Sets the phone's notifications and handles the back button |
| `android/` | The Android project |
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
