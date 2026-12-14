# HRT Daily — Process Model (Rev A)

> ⚠️ **This is a target design, not a statement that all of it is built.** Some of this model is
> running today (local-first storage, the paywall gate, the service worker, TLS + some headers);
> the control loops and most security layers are **recommendations**. For exactly what exists vs.
> what's proposed — every item flagged ✅ built / ◐ partial / ○ proposed — see **[`STATE.md`](./STATE.md)**.

HRT Daily read the way a process engineer would read a plant: raw material streams in, unit
operations in series, products out, with a **control layer** for quality and a **protection
layer** for safety. It just runs in a browser instead of on a skid.

- **Unit:** single-user batch, local-first PWA
- **Feed:** self-reported data (treatments, doses, symptoms, journal)
- **Hold-up:** `localStorage['hrt-daily-v1']` (one JSON inventory)
- **Battery limits:** the user's device — there is no pipe to a server

> Interactive version (themed, scrollable): [`docs/process-model.html`](./process-model.html).
> Editable vector source for each figure is in [`docs/diagrams/`](./diagrams/).

---

## 1 · Process Flow Diagram

![HRT Daily process flow diagram](./diagrams/pfd.png)

Solid = process flow · **amber dashed** = control signal · **blue dashed** = recycle · grey dashed = utility.

### Stream table

| Tag | Stream | Phase | Composition / medium | To |
|----|--------|-------|----------------------|----|
| S1 | Treatment definitions | feed | name, type, schedule, colour (`meds[]`) | U-100 |
| S2 | Dose events | feed | one-tap timestamps (`logs[]`) | U-100 |
| S3 | Symptom check-ins | feed | flushes, sleep, mood ratings (`symptoms[]`) | U-100 |
| S4 | Journal entries | feed / product | free text: food, movement, sleep, mood (`journal[]`) | U-100 / view |
| S5 | Self-care / settings | feed | preferences, milestones (`care{}`) | U-100 |
| S6 | Unlock code | control | string → SHA-256 vs stored hash | U-410 |
| S7 | Persisted state | hold-up | one JSON blob `hrt-daily-v1` | U-400 / U-500 |
| S8 | Due-today list | intermediate | computed doses due now | Today |
| S9 | Month render | product | colour-coded calendar | Calendar |
| S10 | Planned dates | recycle | tap-selected dates → back to S7 | U-300 |
| S11 | Review export | product | summary for a clinician appointment | off-plant |
| S12 | Offline bundle | utility | cached HTML/JS/images, versioned | U-600 |

### Unit operations

| Tag | Unit | Chem-eng analogue | Function |
|----|------|-------------------|----------|
| U-100 | Capture | feed metering | Raw input from forms and one-tap controls |
| U-200 | Validate & normalise | filtration / guard bed | Parse, type-check, shape data before inventory |
| U-300 | Store | hold-up tank | Single JSON inventory in `localStorage` |
| U-400 | Scheduler | reactor / compute | Treatments + plan → "what's due today" |
| U-410 | Paywall gate | control valve | Throttles output past the free limit until S6 opens it |
| U-500 | Render | product finishing | Draws the four views |
| U-600 | Service worker | utility loop | Offline buffer + versioned cache |
| U-700 | Export | packaging / shipping | Review summary that leaves the battery limits |

---

## 2 · Control & Quality System

![Generic feedback control loop](./diagrams/control-loop.png)

Every loop follows the same pattern: a **setpoint**, a **measurement**, a **controller**, a **final control element**.

| Loop | Controlled variable | Measured | Controller | Final element | Layer |
|----|--------------------|----------|------------|---------------|-------|
| LC-1 | Data integrity | schema + JSON parse | validation layer | accept / reject write | regulatory (in-app) |
| LC-2 | Dose-count gate | `meds.length` vs limit | `paywall.js` | block `setItem` | regulatory (in-app) |
| LC-3 | Release freshness | cache version | service worker | network-first + cache bust | supervisory |
| LC-4 | Change control | tests / preview / checks | PR review + CI | merge gate | supervisory / QA |
| LC-5 | Content on-spec | JSON-LD valid, price consistent | audit script | block publish / fix | QA |
| LC-6 | Outcome KPIs | activation, unlock %, retention | weekly review | backlog decisions | statistical (SPC) |

**What I'd actually run (preference):**
1. **Regulatory, in the app (keep):** versioned schema (`schemaVersion` + migration on load), idempotent writes, the existing data-layer gate. Runs every batch, free.
2. **Supervisory, in CI (add):** one Playwright smoke test proving the gate (1 free, 2nd blocked, unlock works) + HTML/JSON-LD/sitemap validators on every PR. This is the online analyzer — it catches exactly the off-spec we hit with price edits and merge conflicts.
3. **Statistical (add later):** privacy-first, aggregate-only analytics (Plausible/Umami — no cookies, no PII) → ~4 KPIs with rough control limits. Opt-in, off the critical path.

Invest in LC-1/LC-2/LC-4 first (deterministic, cheap). Treat LC-6 as a dashboard, never a gate.

---

## 3 · Security Management

![Security layers of protection](./diagrams/security-lopa.png)

Health data, so it's modelled as **independent layers of protection** (LOPA). Each ring should hold on its own if the one outside fails; the strongest and cheapest is the innermost — the hazard designed out.

| Layer | Control | Protects against | Status |
|----|---------|------------------|--------|
| L1 | Local-first: no account, no backend, data never leaves device | breach, mass data loss, central subpoena | in place |
| L2 | TLS, Content-Security-Policy, security headers, SW scope | injection, tampering, mixed content | partial |
| L3 | Device lock; optional in-app passcode / WebAuthn | shared-device snooping | proposed |
| L4 | SHA-256 unlock check, Subresource Integrity, pinned deps | supply-chain swap, altered assets | partial |
| L5 | Dependabot, header scans, data export + one-tap wipe | known CVEs, lost device, recovery | proposed |

**What I'd actually run (preference):**
- **Bank L1 — it's the moat.** No server means no central breach. Don't add a backend (accounts, cloud sync) without a deliberate re-assessment; that moves the hazard from "one lost phone" to "everyone at once".
- **Harden L2 now:** strict `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, frame-ancestors — set in `vercel.json`; add Subresource-Integrity to third-party scripts. Cheap, high value.
- **L3 when it earns it:** optional passcode / WebAuthn (often a shared family phone). Keep it optional; a forgotten code must never lock someone out of their own data.
- **L5 hygiene:** Dependabot, plus **Export/Backup** and **Erase all data** in settings — that's disaster recovery and a data-portability answer in one.

> **Honesty note:** the paywall (U-410) is a **revenue control, not a security control**. A client-side gate deters, it does not enforce — real enforcement belongs to app-store billing. It is deliberately kept off the security LOPA.

---

*Model of software architecture, not clinical guidance. "On-spec" here means data integrity and privacy, not medical correctness — dosing decisions stay with a prescriber.*
