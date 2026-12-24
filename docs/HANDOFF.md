# HRT Daily — Handoff for a new Claude project / chat

Use this when you move this work to a **fresh Claude project or chat**. It gets a new session
productive in one read, with no need to scroll old conversations.

---

## 1 · First thing to do in the new project

1. Connect the GitHub repo **`aysebalkose-star/Bloom-hrtdaily`** to the project.
2. Tell the new chat to read, in order:
   - [`AGENTS.md`](../AGENTS.md) → [`CLAUDE.md`](../CLAUDE.md) (entry points)
   - [`docs/STATE.md`](./STATE.md) — **source of truth**: what's built ✅ / partial ◐ / proposed ○, the
     stack & integrations map (§2), and the prioritised backlog (§6)
   - [`docs/PROCESS-MODEL.md`](./PROCESS-MODEL.md) — architecture diagrams (a *target design*)

Everything below is a quick summary; `docs/STATE.md` is authoritative if they ever disagree.

---

## 2 · Copy-paste kickoff prompt for the new chat

> This is **HRT Daily**, a private, local-first menopause HRT tracker (static PWA on Vercel, live at
> hrtdaily.com; repo `aysebalkose-star/Bloom-hrtdaily`). Before doing anything, read `AGENTS.md`,
> then `docs/STATE.md` (source of truth — built vs. proposed, the stack map in §2, backlog in §6)
> and `docs/PROCESS-MODEL.md`. Treat the status flags as truth; don't describe a proposed layer or
> integration as if it's live. Work on branch `claude/hrt-tracker-github-vercel-zmj8h7` (restart it
> from `main` after each merge), open **draft PRs**, and let me merge. Then tell me what you think
> the best next step is from the §6 backlog.

---

## 3 · Where things live (quick index)

| You want… | Look at |
|---|---|
| Landing page | `index.html` |
| The app | `app.html` + `support.js` |
| Paywall / unlock gate | `paywall.js` |
| Offline / PWA cache | `sw.js` |
| Blog + articles | `blog.html`, `*.html`, `sitemap.xml`, `llms.txt`, `robots.txt` |
| Hosting / headers config | `vercel.json`, `.vercelignore` |
| Marketing assets | `marketing/` |
| Engineering model + this handoff | `docs/` |
| App store (Android) notes | `PLAY.md`, `.well-known/assetlinks.json` |

---

## 4 · State at handoff (2026-12-24)

- **Live & stable:** landing, app, paywall gate ($39 one-time via Payhip), blog (~46 articles),
  SEO/AEO/GEO (robots, llms.txt, sitemap).
- **Most recent change:** landing hero slimmed to header + headline + app screenshot (paragraphs and
  CTA buttons removed); added the stack & integrations map (`docs/STATE.md` §2 + diagram).
- **Top of the backlog (not started):** L2 security headers (CSP/HSTS/SRI), LC-4 CI smoke test.
  Full list in `docs/STATE.md` §6.

---

## 5 · Rules that must survive the move

- **Keep it honest:** when you build a backlog item, flip its flag in `docs/STATE.md` §2–5 in the
  same PR, and move its integration card between lanes in §2.
- **Never commit the plaintext unlock code.** It lives only as a SHA-256 hash in `paywall.js`; the
  plaintext buyers receive is in the Payhip Welcome Guide (`marketing/payhip/`). Keep it out of docs
  and commits.
- **Price is $39** (one-time), managed in Payhip; keep the site in sync.
- **Branch/PR flow:** draft PR per change, Vercel preview, owner merges, restart branch from `main`.
- GitHub automation uses `gh api` (REST), not the GraphQL porcelain.
</content>
