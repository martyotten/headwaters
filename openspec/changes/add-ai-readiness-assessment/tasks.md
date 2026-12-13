# Tasks

Most of groups 1 to 3 exist as a prototype on this branch; each task means "make it match the specs and prove it with tests".

## 1. Scoring model

- [x] 1.1 Tests for the model: five areas, three questions each, four options each, unique ids, 2–3 next steps per area per level
- [x] 1.2 Tests for scoring: 0/100 extremes, 39/40/69/70 level boundaries, rounded area shares, top three priorities from the weakest areas, answer validation (gaps, extras, 4, "1", null, arrays)
- [x] 1.3 `api/src/lib/assessment-model.js` (UMD, browser and Node) with the questions, levels, next steps and scoring; root `assessment-model.js` symlink and a byte-equality test

## 2. Assessment endpoint

- [x] 2.1 Extend `saveLead` with optional tags, log text, follow-up title and days; add a regression test pinning the contact form's current values
- [x] 2.2 Tests for `POST /api/assessment`: new lead, returning contact, server re-scoring ignores client scores, 400s for bad fields and answers, 413, honeypot, 503 and 502
- [x] 2.3 `api/src/lib/assessment.js` and `api/src/functions/assessment.js`
- [x] 2.4 Add the endpoint to the resources table in `docs/azure.md`

## 3. Assessment page

- [x] 3.1 `ai-readiness.html` with shared header/footer, intro and privacy line, one area per step with progress, results, report request form, full report, booking call to action, print button, `noscript` message and print styles
- [x] 3.2 `ai-readiness.js`: steps, validation with announced errors and focus, local scoring and results, report request, reveal on success or failure, session memory, start over; no `innerHTML`
- [x] 3.3 Site tests: page in `PAGES`, loads the model before the page script, honeypot/status/privacy link on the form, script posts only to `/api/assessment`

## 4. Homepage and shared pages

- [x] 4.1 Remove the FAQ section, its styles and `#faq` links from `index.html`, `privacy.html` and `ai-readiness.html`; replace the header FAQ link with "AI readiness"; add "AI readiness assessment" to the footer Services list
- [x] 4.2 Update `tests/test_site.py`: drop the FAQ checks and `faq` from required sections, add a no-FAQ-link test and a header-links-to-assessment test
- [x] 4.3 Set the phone-menu breakpoint in `site.css` and `site.js` by rendering the header at 1024–1280 px so links never wrap
- [x] 4.4 Privacy notice: what the assessment collects and when, the session memory, and the updated date

## 5. Verify and ship

- [x] 5.1 Run `python -m unittest discover -s tests -v` and `node --test tests/*.test.js` (after `npm ci --prefix api`)
- [x] 5.2 Build with `scripts/build-site.sh`, render locally, and screenshot the homepage and each assessment state on desktop and phone; run axe-core in each state
- [x] 5.3 Run `/code-review` and `/security-review` on the branch and fix findings
- [ ] 5.4 Open the PR with review results and the skills log; Marty merges

## Workflow follow-up

- After merge, Marty types `/openspec-archive-change` so `openspec/specs/` gains `ai-readiness-assessment` and the updated `public-homepage`.
