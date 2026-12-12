# Proposal

## Why

The owner is job hunting and wants one private place to record where they applied and which resume version they sent, so they can follow up on time and learn which resume gets responses. The CRM already holds their contacts, follow-ups and sign-in, so the job search belongs there rather than in a separate spreadsheet.

## What Changes

- New **Jobs** tab in the private CRM (`/crm/`) listing job applications: company, role, posting link, date applied, resume version, source, status, salary range, location and work mode, cover letter sent, notes, and an optional linked contact.
- Seven statuses: Applied, Screening, Interviewing, Offer, Rejected, Withdrawn, No response. Each status change is recorded with its date and shown as a timeline on the application.
- One **next step** with an optional date per application. Dated next steps of open applications appear on the Today page beside contact follow-ups.
- A **resume versions** list (name, what is different, optional link to where the file lives). Versions that have been used can be retired instead of deleted. The CRM never stores resume files.
- A per-resume summary on the Jobs tab: applications sent and the share that reached Screening or later.
- Jobs list shows open applications first, newest first, with search, a status filter and a collapsed section of closed ones; CSV export of applications.
- Contact pages list the applications linked to that contact.
- Database: new owner-only tables for resume versions, applications and status history, added to `supabase/setup.sql`. The owner runs the updated file once in Supabase.

## Capabilities

### New Capabilities
- `job-applications`: recording job applications, their status history and next steps, listing, filtering and exporting them, and showing them on Today and on linked contacts.
- `resume-versions`: keeping a list of resume versions to attach to applications, retiring old ones, and summarizing response rates per version.

### Modified Capabilities
<!-- None: no existing specs in openspec/specs/. -->

## Impact

- `crm/index.html` (nav link, new script), `crm/app.js` (new views and routes, Today and contact page additions), new `crm/jobs.js` (pure helpers shared with tests), `crm/crm.css`.
- `supabase/setup.sql` (three tables, row-level security, indexes) and `supabase/README.md` (upgrade step).
- `tests/test_crm.py` (privacy checks extended to the new tables) and new `tests/crm-jobs.test.js`.
- No new dependencies. No real application data or resume files are committed; the repo and site are public, the data lives only in Supabase behind the owner's sign-in.
