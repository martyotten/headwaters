# Proposal

## Why

Marty wants a lead-generating tool that shows how he thinks: a short, self-serve AI readiness assessment gives mid-market prospects an instant, useful score, gives Marty a warm lead with context for the first call, and fits the "AI and data" positioning of the site. At the same time the homepage feels busy, and Marty asked (2026-12-13) to remove the FAQ ("Common questions") section as part of this change.

## What Changes

- Add a public page, `ai-readiness.html`, with a five-minute assessment: 15 multiple-choice questions across five areas (Strategy and use cases, Data, Technology and infrastructure, People and skills, Governance and risk), one area per step.
- Score the answers in the browser and show results at once, without sign-up and without sending anything: an overall score out of 100, a maturity level (Exploring, Emerging, Ready), a score and level for each area, and the three best places to start.
- Offer a "full report" (two or three next steps for each area, printable or savable as PDF, plus a booking call to action) in exchange for name, work email and optional organization.
- Add an Azure Function, `POST /api/assessment`, that validates the request, re-scores the answers on the server, and saves the visitor to the existing CRM in Cosmos DB as a lead tagged "AI assessment", with the scores and answers on the contact's actions log and a follow-up due in 3 days. No email is sent and no new Azure service is added.
- **BREAKING (content)**: Remove the homepage FAQ section ("Common questions") and its links from the navigation and footer on every public page. This also removes the site's one FAQ mention of "CIO".
- Replace "FAQ" in the header navigation with "AI readiness" on every public page, and add "AI readiness assessment" to the footer's Services list.
- Update the privacy notice to describe what the assessment collects and when.

Content rules carry over: Inter only, no italics; no past-employer names; no invented claims, clients, testimonials or prices; the contact form and `/crm` behave exactly as before.

## Capabilities

### New Capabilities

- `ai-readiness-assessment`: the public self-assessment page, its scoring model, the results and full report, and how a report request becomes a CRM lead.

### Modified Capabilities

- `public-homepage`: the FAQ requirement is removed; navigation changes from FAQ to AI readiness; the privacy-notice requirement adds the assessment; the header requirement applies to the new page too.

## Impact

- New files: `ai-readiness.html`, `ai-readiness.js`, `api/src/lib/assessment-model.js` (shared scoring model; the root `assessment-model.js` is a symlink to it so `scripts/build-site.sh` ships it as a real file), `api/src/lib/assessment.js`, `api/src/functions/assessment.js`, `tests/assessment.test.js`.
- Changed: `index.html` (FAQ removed, nav and footer), `privacy.html`, `site.css` and `site.js` (header menu breakpoint so six header items never wrap), `api/src/lib/crm-leads.js` (optional tag, log text and follow-up settings; contact-form defaults unchanged), `tests/test_site.py`, `docs/azure.md`.
- No change to `staticwebapp.config.json`, `infra/`, `crm/`, the contact form's fields or endpoint. The new endpoint is anonymous like `/api/contact` and protected the same way (size limit, honeypot, validation).
- A working prototype of the assessment already exists on branch `claude/project-thread-5vmas2`; applying this change reconciles it with these specs and adds the FAQ removal.
