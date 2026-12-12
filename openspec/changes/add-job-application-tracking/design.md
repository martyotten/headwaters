> Note (December 2026): the CRM has since moved from Supabase to Azure Cosmos DB behind `/api/crm` (see `docs/azure.md`). The data model and screens below are unchanged; where this says Supabase tables or `setup.sql`, read Cosmos DB containers and `infra/database.bicep`.

# Design

## Context

The CRM (`crm/`) is a no-build, single-page app: `app.js` renders views with a small `h()` helper (text only, never HTML) and talks to Supabase with the publishable key. Row-level security in `supabase/setup.sql` limits every row to its `owner_id`. The site is public on Netlify, so the repo must hold no personal data. Tests are standard-library Python (static checks) and `node --test`.

## Goals / Non-Goals

**Goals:**
- Fit the existing patterns: same helpers, routes in the hash router, same look.
- Keep the privacy model identical for the new tables.
- Put the logic worth unit testing (summary, Today merge, CSV, filtering) in pure functions.

**Non-Goals:**
- File storage for resumes, email or calendar integration, multiple next steps per application, charts.

## Decisions

**Three tables.** `resumes` (name, notes, link_url, retired), `applications` (the fields in the spec, plus `status`, `next_step`, `next_step_on`, `contact_id`, `resume_id`, `updated_at`), and `application_events` (application_id, status, changed_on). A separate events table, rather than a JSON array on the application, keeps history queryable and covered by the same RLS pattern. Status, source and work mode use `check` constraints, matching `actions.kind`.

**Foreign keys.** `application_events.application_id` cascades on delete. `applications.contact_id` is `on delete set null` (deleting a recruiter keeps the application). `applications.resume_id` is `on delete restrict`, which enforces "used versions are retired, not deleted" in the database as well as the UI.

**RLS.** Each table: enable and force RLS, revoke from `anon`, grant to `authenticated`, one "owner only" policy whose `with check` also requires any referenced contact, resume or application to belong to the owner. No `service_role` grant: the contact form function does not touch these tables.

**History is written by the page, not a trigger.** The page inserts an `application_events` row when it creates an application (Applied, on `applied_on`) and when the owner uses "Move to" on an application (chosen status and date, then updates `applications.status`). A trigger could not know a back-dated change date. Status is not editable in the edit form, so history can't be skipped.

**Pure helpers in `crm/jobs.js`.** Exposes `window.CRM_JOBS` in the browser and `module.exports` under Node: status/source lists, `isOpen`, `resumeSummary(apps, events, resumes)`, `jobNextSteps(apps)` for Today, `filterApps(apps, query, status)`, and `applicationsCsv(apps, resumes, contacts)`. `app.js` keeps rendering only. The CSV cell escaping moves here and contacts export reuses it.

**Routes.** `#/jobs`, `#/jobs/new`, `#/job/<id>`, `#/job/<id>/edit`, `#/resumes`. Nav gains "Jobs" between Contacts and "+ Contact". The resume manager is reached from the Jobs tab.

**Today.** Job next steps are merged into the existing Overdue and Due in the next 7 days lists, sorted by date, rendered as a row with a "Job" marker, company and role linking to the application, and a Done button that clears the step.

## Risks / Trade-offs

- [The owner forgets to run the SQL upgrade] → The Jobs tab detects the missing-table error and shows "Run the updated supabase/setup.sql" instead of a generic failure; README documents the step.
- [Response rate is misleading with few applications] → Show counts next to the percentage.
- [Data on screenshots or in tests] → Screenshots and tests use invented sample data only; nothing real is committed.

## Migration Plan

1. Owner pastes the updated `setup.sql` into Supabase's SQL editor and runs it. It is idempotent and only adds tables, so existing contacts are untouched.
2. Merge and deploy when the owner chooses (deploys are on hold for Netlify credits).
3. Rollback: revert the PR; the extra tables are harmless if left, or can be dropped.
