# Tasks

## 1. Database

- [x] 1.1 Add `resumes`, `applications` and `application_events` to `supabase/setup.sql` with checks, indexes, foreign keys, forced RLS, owner-only policies and no anon access; extend `tests/test_crm.py` so the privacy checks cover the new tables and verify `python -m unittest discover -s tests` passes
- [x] 1.2 Add the one-time upgrade step to `supabase/README.md` and verify it names the file and the SQL editor

## 2. Shared logic

- [x] 2.1 Create `crm/jobs.js` with status/source lists, `isOpen`, `filterApps`, `resumeSummary`, `jobNextSteps` and `applicationsCsv` (with formula-safe cells), written test-first in `tests/crm-jobs.test.js`; verify `node --test tests/*.test.js` passes
- [x] 2.2 Load `jobs.js` from `crm/index.html` and switch the contacts CSV export to the shared cell escaping; verify the page tests still pass

## 3. Resume versions

- [x] 3.1 Add the `#/resumes` view to list, add, edit, retire, restore and delete (unused only) versions; verify in the browser harness that a used version shows Retire and no Delete

## 4. Jobs tab

- [x] 4.1 Add the Jobs nav link and `#/jobs` list: per-resume summary, search, status filter, open list, collapsed closed section, Export CSV; verify with the browser harness and sample data
- [x] 4.2 Add the new/edit form (`#/jobs/new`, `#/job/<id>/edit`) that records Applied history on create; verify a created application shows a one-entry timeline
- [x] 4.3 Add the application page `#/job/<id>`: details, Move to (status + date), timeline, next step with Done, delete with confirmation; verify moving status adds a timeline entry
- [x] 4.4 Show a clear "run the updated setup.sql" message when the new tables are missing; verify by stubbing the error

## 5. Today and contacts

- [x] 5.1 Merge dated next steps of open applications into Today's Overdue and next-7-days lists with a Done button; verify in the harness
- [x] 5.2 List linked applications on the contact page; verify in the harness

## 6. Integration

- [x] 6.1 Run both test suites and take desktop and phone screenshots of Jobs, an application, resume versions and Today with invented data; save to `/mnt/project-files/crm/`

## Workflow follow-up

- ~~Owner runs the updated `supabase/setup.sql` once in Supabase before using the Jobs tab.~~ Superseded (December 2026): the CRM moved to Azure Cosmos DB. The job search collections are created by `scripts/azure/03-deploy.sh --apply database`, and `supabase/` was removed. See `docs/azure.md`.
- Open a PR for review; leave merging to the owner. After it merges, run `/openspec-archive-change`.
