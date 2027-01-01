# HRT Daily — System State & Next Steps

**This is the source of truth.** If you are a person or an AI picking this project up, read this
file first, then [`PROCESS-MODEL.md`](./PROCESS-MODEL.md) for the architecture diagrams.

> **Legend:** ✅ Built & live · ◐ Partial · ○ Proposed (design only, not in the code yet)
>
> The process model (PFD, control loops, security layers) is a **target design**. Some of it is
> real today and some is a recommendation. This page is what separates the two. When you change
> what's built, update the status flags here in the same PR.

_Last verified against the code: 2027-01-01._

---

## 1 · What this is

HRT Daily is a private, **local-first** menopause HRT tracker. It is a static PWA (no backend, no
accounts); all user data lives in the browser in `localStorage['hrt-daily-v1']`
(`{meds, logs, symptoms, journal, care}`). Free to track one treatment; a one-time **$39** unlocks
unlimited treatments via a soft client-side gate + Payhip checkout.

| | |
|---|---|
| **Live site** | https://hrtdaily.com (Vercel) |
| **Repo** | `aysebalkose-star/Bloom-hrtdaily` |
| **Checkout** | Payhip product `payhip.com/b/1Rwq8` (price managed in Payhip — keep at $39) |
| **Unlock code** | stored only as a SHA-256 hash in `paywall.js`; the plaintext buyers receive is in the Payhip Welcome Guide (`marketing/payhip/`) |
| **Deploy** | Vercel auto-deploys `main`; every PR gets a preview URL |
| **Work branch** | `claude/hrt-tracker-github-vercel-zmj8h7` (restart from `main` after each merge) |
| **Also** | Cross-posts on `aysebalkose-star/balkose` → `/blog/hrt-daily/` (canonical → hrtdaily.com) |

---

## 2 · Stack & integrations (what it runs on + what's on the shelf)

Diagram: [`diagrams/stack-integrations.png`](./diagrams/stack-integrations.png)
(source: [`diagrams/stack-integrations.svg`](./diagrams/stack-integrations.svg)).

![HRT Daily stack and integrations map](./diagrams/stack-integrations.png)

**In use today ✅** — wired into the project and relied on:

| Service | Role | Where it shows up |
|---|---|---|
| Vercel | Hosting + CI/CD (auto-deploy `main`, PR previews) | `vercel.json`, `.vercelignore` |
| GitHub | Source control + draft-PR review flow | the repo itself |
| Tally | "Get notified" sign-up form | linked from `notify.html` (opened from the app's More tab) |
| Payhip | Checkout / payments ($39 one-time) | buy buttons in `index.html`, `paywall.js` |
| balkose.com (`aysebalkose-star/balkose`) | Canonical content cross-posts | `/blog/hrt-daily/` on that repo |
| Browser `localStorage` | The only datastore (no backend) | `app.html` + `support.js` |
| Service worker | Offline / PWA cache | `sw.js` (cache `hrtdaily-v22`) |

**Target ○** — planned, not live:

| Service | Role | State |
|---|---|---|
| Android app | `android-app/`, `.github/workflows/android.yml` | ◐ | Capacitor shell around `app.html` with on-phone reminders (with a "Taken" button), backup files, a lock, a Home Screen widget, an appointment summary, a monthly Google Play subscription and Google's own review prompt. Tested on an emulator with a pretend store. **Not on Google Play; the real purchase is untried** |
| iPhone app | `android-app/ios/`, `.github/workflows/ios.yml` | ◐ | Same Capacitor project as Android, plus Apple's tab bar, a Face ID lock, a Home Screen widget, the same backup, "Taken" button and summary, and a monthly subscription through Apple (StoreKit). Tested on a simulated iPhone only. **Not in the App Store; needs an Apple Developer account and the subscription set up there** |

**On the shelf — available, would help ○** — not yet wired in:

| Service | What it would add | Backlog link |
|---|---|---|
| GitHub Actions CI | Gate smoke test + HTML/JSON-LD/sitemap validators | §6 item 2 (LC-4) |
| Dependabot | Dependency CVE alerts | §6 item 5 (L5) |
| Buffer | Schedule blog → social (Pinterest/Reddit drafts already in `marketing/`) | content ops |
| Vercel Web Analytics | Visit counts, if the owner changes their mind | §6 item 7 (LC-6), on hold |
| Google Search Console | Index coverage + search analytics | SEO ops |
| Canva / Adobe Express | Cover art, pins, store/listing assets | marketing assets |

> Keep this honest the same way as the rest of the file: when you wire an integration in, move its
> row up to **In use ✅** and update the diagram; when you retire one, move it down.

---

## 3 · Component inventory (what's actually in the repo)

| Area | File(s) | Status | Notes |
|---|---|---|---|
| Landing page | `index.html` | ✅ | header (logo + Download app + Open the app), headline, app screenshot, FAQ, JSON-LD |
| The app | `app.html` + `support.js` | ✅ | Today / Calendar / Journal / Symptoms / More; ✦ Unlock in header + More; calendar tap → log/plan/add; Symptoms check-in (daily/weekly/monthly) uses `symptoms` + `care.symptomFreq`; own/hidden symptoms in `care.customSymptoms` + `care.hiddenSymptoms`; check-in notes save to `journal`, and Journal entries show the check-in for their date; exported from Claude Design |
| Paywall gate | `paywall.js` | ✅ | `FREE_LIMIT=1`, SHA-256 unlock, floating unlock button, modal |
| Offline / cache | `sw.js` | ✅ | network-first HTML/JS, cache-first images, cache `hrtdaily-v22` |
| Data store | `localStorage['hrt-daily-v1']` | ✅ | one JSON blob on the device |
| Blog | `blog.html` + 62 `*.html` articles | ✅ | Article + FAQ + Breadcrumb JSON-LD; FAQ data must match the visible page. Mental-health pages carry crisis lines, and the dark-thoughts page has no sales box on purpose |
| SEO / AEO / GEO | `robots.txt`, `llms.txt`, `sitemap.xml` | ✅ | AI crawlers allowed; all pages indexed |
| Security headers | `vercel.json` | ◐ | has `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`. **Missing: CSP, HSTS, SRI** |
| Google Play (TWA) | `.well-known/assetlinks.json`, `PLAY.md` | ○ | placeholder fingerprint; Android app not published |
| Marketing | `marketing/` | ✅ | listing kit, Pinterest pins, Reddit drafts (not deployed) |
| Engineering model | `docs/` | ✅ | this file + process model + diagrams (not deployed) |

---

## 4 · Control / quality system — status

Full design in [`PROCESS-MODEL.md` §2](./PROCESS-MODEL.md#2--control--quality-system).

| Loop | What | Status | Reality |
|---|---|---|---|
| LC-1 | Data integrity / validation | ◐ | app does basic `JSON.parse`; **no schema version or migration layer** |
| LC-2 | Dose-count gate (free vs paid) | ✅ | `paywall.js` blocks the 2nd treatment until unlock |
| LC-3 | Release freshness | ✅ | service worker network-first + versioned cache |
| LC-4 | Change control | ◐ | PRs + Vercel previews are used; **no automated tests / CI** |
| LC-5 | Content QA (JSON-LD, price, sitemap) | ○ | done **manually/ad-hoc** so far; not automated in the repo |
| LC-6 | Outcome KPIs / analytics | ○ | not built. A visit counter was added and then removed on 2026-12-26 (owner decision: no analytics for now). Sales come from Payhip; search visits from Search Console |

---

## 5 · Security system — status

Full design in [`PROCESS-MODEL.md` §3](./PROCESS-MODEL.md#3--security-management). Modelled as layers of protection.

| Layer | Control | Status | Reality |
|---|---|---|---|
| L1 | Local-first: no server, no account, no data egress | ✅ | **this is the main protection and it is real** |
| L2 | TLS + security headers + SW scope | ◐ | TLS ✅; 4 headers ✅; **CSP + HSTS + SRI not set** |
| L3 | Device lock; optional app passcode / WebAuthn | ○ | not built (relies on the phone's own lock) |
| L4 | Integrity: SHA-256 unlock, SRI, pinned deps | ◐ | unlock check ✅; **no SRI on third-party scripts (e.g. payhip.js)** |
| L5 | Dependabot, data export/backup, erase-all, incident plan | ○ | none built; `app.html` has no export or wipe |

> **Important, stated plainly:** the paywall is a **revenue control, not a security control**. A
> client-side gate can be bypassed by a determined user; real purchase enforcement would need an
> app store or a backend. Do not treat it as protecting data.

---

## 6 · Next steps (prioritised backlog)

Ordered by value-for-effort. Each is a small, self-contained PR.

1. **◐→✅ Harden L2 (headers).** Add `Content-Security-Policy` and `Strict-Transport-Security` to
   `vercel.json`, and Subresource-Integrity to `payhip.js`. _~1 PR, low risk, high value._
2. **◐→✅ LC-4 CI smoke test.** A GitHub Action running a Playwright test of the gate (1 free, 2nd
   blocked, unlock works) + HTML/JSON-LD/sitemap validators on every PR. Catches the price/merge
   class of bug we hit before. _~1 PR._
3. **◐→✅ LC-1 schema versioning.** Add `schemaVersion` to the stored blob + a migration step on
   load, so future data-shape changes don't corrupt existing users. _App change._
4. **○→✅ L5 data export + erase.** "Export / Backup" and "Erase all data" in the app settings —
   doubles as disaster recovery and a GDPR/portability answer. _App change._
5. **○→✅ L5 Dependabot.** Add `.github/dependabot.yml`. _Trivial._
6. **○ L3 optional passcode / WebAuthn.** Only if the shared-device risk matters to you. _Larger._
7. **○ LC-6 analytics.** On hold by owner decision (2026-12-26). Four-week marketing plan: `marketing/FOUR-WEEK-PLAN.md`.
8. **◐ Google Play.** The Android app is built (`android-app/`). Left: see "Before Google Play" in `android-app/README.md`, then the store listing. _Larger._
9. **◐ App Store.** The iPhone app is built (`android-app/ios/`). Left: see "Before the App Store" in `android-app/README.md`. _Larger._

---

## 7 · How to work in this repo (conventions)

- Branch: do work on `claude/hrt-tracker-github-vercel-zmj8h7`; after a PR merges, restart it from
  `main` (`git fetch origin main && git checkout -B <branch> origin/main`).
- Open a **draft PR** for every change; Vercel builds a preview automatically. The owner merges.
- `docs/` and `marketing/` are in `.vercelignore` → reference only, never served on the live site.
- GitHub API in automation is via `gh api` (REST), not the GraphQL porcelain.
- Keep this file honest: when you build something from §6, flip its flag in §2–5 **in the same PR**.

---

## 8 · For a fresh AI / new chat — start here

1. Read this file, then `docs/PROCESS-MODEL.md`.
2. Treat the flags as truth: ✅ exists, ◐ half-done, ○ not built.
3. For the tool/service picture at a glance, read §2 (and its diagram) — in use vs. target vs. shelf.
4. If asked to "improve security" or "add quality control", pick the next ○/◐ item from §6 rather
   than assuming any of it already runs.
5. Don't describe a proposed layer or integration as if it's live. If you build one, update §2–5 here.
</content>
