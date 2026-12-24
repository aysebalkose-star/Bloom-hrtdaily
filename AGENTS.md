# Start here (for any AI or new chat)

This repo is **HRT Daily** — a private, local-first menopause HRT tracker (static PWA on Vercel,
live at hrtdaily.com). There is no backend and no account; user data stays in the browser.

**Before doing anything, read these two files — they are the source of truth:**

1. **[`docs/STATE.md`](docs/STATE.md)** — what is actually built vs. only proposed (every item
   flagged ✅ built / ◐ partial / ○ proposed), plus the prioritised next-steps backlog and the
   working conventions.
2. **[`docs/PROCESS-MODEL.md`](docs/PROCESS-MODEL.md)** — the architecture as a process-flow
   diagram, control loops and security layers (a *target design*, not all built).

For the tool/service picture — what the app uses, what it would benefit from — see `docs/STATE.md`
§2 (Stack & integrations) and its diagram. **Moving to a new Claude project/chat?** Start from
[`docs/HANDOFF.md`](docs/HANDOFF.md).

## Ground rules
- The diagrams describe a **design**. Do **not** assume a control or security layer is live —
  check its flag in `docs/STATE.md` first. If you build one, flip its flag in the same PR.
- Work on branch `claude/hrt-tracker-github-vercel-zmj8h7`; restart it from `main` after each merge.
  Open a **draft PR** (Vercel builds a preview); the owner merges.
- `docs/` and `marketing/` are in `.vercelignore` — reference only, never served on the live site.
- Price is **$39** (one-time), via Payhip; the unlock code is stored hashed in `paywall.js`.

_If you are a person: same thing — `docs/STATE.md` tells you where the project stands and what's next._
