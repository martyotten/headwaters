# Design

## Context

The site is static HTML/CSS/JS at the repo root, copied into `dist/` by `scripts/build-site.sh`, with Azure Functions in `api/` deployed from that folder. The contact form already saves leads to the Cosmos DB CRM through `api/src/lib/crm-leads.js` (`saveLead`). There is no email-sending service, and the brief is to add no new services or cost. See proposal.md for why.

## Goals / Non-Goals

**Goals:**
- One scoring model used by both the browser and the function, so CRM results can't be faked or drift from what the visitor saw.
- Works with keyboard and screen readers; passes axe-core with no violations in every state.
- The homepage gets simpler (FAQ removed) and the header never wraps.

**Non-Goals:**
- Emailing the report, a PDF generator, analytics, saving partial progress, or an admin view of assessments beyond what the CRM already shows.
- Changing the contact form, `/crm`, `staticwebapp.config.json` or `infra/`.

## Decisions

- **Shared UMD model in `api/src/lib/assessment-model.js`, symlinked at the root as `assessment-model.js`.** The function requires it directly; the page loads `/assessment-model.js`. `build-site.sh` already copies `./*.js`, and `cp` follows the link, so `dist/` holds a real file. A test asserts the two paths read the same bytes. Alternatives: duplicating the file (drift risk), or copying it at build time into `api/` (mutates source during CI, breaks running tests before the build).
- **Scoring is a share of points with fixed bands (40/70).** Easy to explain on a sales call and to test. Weighted questions were considered and rejected as false precision without data.
- **Gate the detailed per-area steps, not the score.** Visitors get real value (score, levels, top three steps) without sign-up; the full report is the reason to leave an email. The full report is shown even if saving fails, so a visitor is never punished for a server problem. Alternative: no gate, asking only "want to talk it over?" — fewer leads; easy to switch later since it is one `hidden` flag.
- **Generalize `saveLead` with an options object** (tags, log text, follow-up title and days) whose defaults are exactly today's contact-form values, instead of a second copy of the lead logic. A regression test pins the contact form's tag, text, title and 7-day follow-up.
- **JSON-only endpoint with the contact form's protections** (20 KB cap, honeypot, strict validation, server-side re-scoring, CRM owner partition). No no-JS fallback: the assessment itself needs JavaScript, and the page says so in a `<noscript>` message with Marty's email.
- **DOM built with `createElement`/`textContent`, never `innerHTML`.** A test fails if `innerHTML` appears in the page script.
- **Remember the report request in page memory only** (no cookies or browser storage), and only after the save succeeded, so "Start over" shows the report again and re-sends the new answers, while a failed save asks again next time. Disclosed in the privacy notice. Page scripts carry a `?v=` query so a cached old model can't send answers the new server rejects; bump it when the questions change.
- **Header:** replacing FAQ with "AI readiness" keeps five links but makes them wider. Move the phone-menu breakpoint (CSS and the `matchMedia` in `site.js` together) to the smallest width where the header fits on one line, measured by rendering at 1024–1280 px; tighten link spacing just above it. Final value is set during apply by measurement (the prototype used 1080 px with six links).

## Risks / Trade-offs

- [Visitors put a personal or fake email in to see the report] → Accepted; the CRM tag lets Marty filter, and the 3-day follow-up keeps real leads warm.
- [Question wording reads as generic] → Marty reviews the questions and next steps before merge; they live in one file and are easy to edit.
- [Removing the FAQ loses answers on cost, time and MSPs] → Services, the comparison table and How it works still cover time and approach; the intro call covers the rest. Content can return later if Marty wants.
- [Symlink not followed on a Windows checkout] → CI and deploy run on Linux; the byte-equality test fails loudly if the link breaks.
- [Spam submissions create CRM contacts] → Honeypot plus strict validation, same as the contact form; revisit with rate limiting only if it happens.

## Migration Plan

Ship through a PR as usual: the preview site gets the page and function; merging deploys both. Rollback is reverting the PR; CRM records already saved stay and are harmless. No settings or infrastructure changes are needed (the function uses the existing `COSMOS_*` and `CRM_OWNER_EMAIL` settings).
