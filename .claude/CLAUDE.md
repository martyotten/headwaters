# Headwaters site: notes for Claude Code

A small static marketing site (plain HTML, CSS and JS at the repo root) hosted on
Netlify, with a contact-form function in `netlify/functions/` and a private CRM in
`crm/`. Tests: `python -m unittest discover -s tests -v` and `node --test tests/*.test.js`.

## Deploys

Every push to `main` can trigger a Netlify production build, and builds cost
credits. Work on a branch, open a pull request, and leave merging to the owner.

## Workflow: plan, spec, build

Three tools are installed in this repo. Use them in this order for any change bigger
than a typo.

1. **Plan with Grill Me.** Type `/grill-me` in a fresh conversation (plan mode off)
   and describe the idea. Claude asks numbered rounds of questions, each with a
   recommended answer, until every decision is settled. It writes no files.
2. **Spec with OpenSpec.** Run `/openspec-propose <the settled idea>`. It writes a
   change folder under `openspec/changes/` with `proposal.md`, `design.md`,
   `tasks.md` and spec deltas. Review and edit those files, or use
   `/openspec-explore` first if the idea is still fuzzy.
3. **Build with OpenSpec plus agent-skills.** Run `/openspec-apply-change` to work
   through `tasks.md`. While it builds, the agent-skills below load on their own
   when the work matches them; you can also name one ("use the
   accessibility-engineering skill").
4. **Finish.** Ask for a review with the `code-review-and-quality` skill, open a PR,
   and after it merges run `/openspec-archive-change` so the specs in
   `openspec/specs/` describe the site as it now is.

Small fixes can skip straight to step 3 without a spec.

## Installed skills (`.claude/skills/`)

- Grill Me (mattpocock/skills, MIT): `grill-me`, `grilling`
- OpenSpec 2.3 (Fission-AI, MIT), core profile: `openspec`, `openspec-explore`,
  `openspec-propose`, `openspec-apply-change`, `openspec-update-change`,
  `openspec-sync-specs`, `openspec-archive-change`
- agent-skills (addyosmani, MIT), subset for a static site:
  `frontend-ui-engineering`, `accessibility-engineering`, `performance-optimization`,
  `incremental-implementation`, `test-driven-development`, `code-review-and-quality`,
  `security-and-hardening`

Versions are pinned in `skills-lock.json`. Update with `npx skills update -p`, and
OpenSpec with `openspec update` (needs Node 22.20+; set `OPENSPEC_TELEMETRY=0` to
turn off its anonymous usage stats).
