# Proposal

## Why

The homepage reads like a general transformation consultancy ("we", six services of equal weight, a facts row with no proof), so it does not sell what Marty actually offers: part-time executive IT leadership from a former divisional CIO and interim CIO. Marty reviewed and approved a new content direction on 2026-12-12 (Claude Doc "Headwaters site content: fractional leadership draft") built around the 12 attributes of a strong fractional IT leadership site.

## What Changes

- Rewrite `index.html` copy around fractional CIO leadership: new hero headline and lead ("The CIO your business needs, *for the time it needs one.*"), target clients (mid-market, roughly $25M to $500M revenue, plus divisions of larger enterprises) and a "signs it's time" list.
- Replace the facts row (3 industries, 6 ways, 2 days, 1 team) with a proof bar of real figures from Marty's resume: 25 years, $3B+ business led as divisional CIO, 400+ engineers, $36M new annual revenue.
- Replace the six-service list with three engagements (Technology assessment and roadmap, Fractional CIO marked "Most common", Interim CIO), each with what the client gets and typical time, plus a short "areas of focus" line.
- Add a comparison table: full-time CIO, large consulting firm, MSP, Headwaters fractional CIO.
- Add four results cards (challenge, approach, result) drawn from Marty's career, with no employer names.
- Add a "Meet Marty" section with his headshot, first-person story and credentials.
- Rework "How we work" into a four-step "How it works" on the existing widening-stream graphic; shorten "Project to product" into "How I build lasting IT teams"; keep Industries with a new heading.
- Add an FAQ (native expand/collapse) and a closing call to action.
- Add Microsoft Bookings as the primary call to action: a "Book a call" button in the header and links after major sections. The existing contact form stays as the backup, unchanged in behavior.
- Update page title, meta description, Open Graph/Twitter text, and regenerate `og-image.png` in the Riverstone look with the new headline.
- Update the privacy notice: name Microsoft Bookings as a service used to schedule calls, and correct the contact database provider (the CRM moved from Supabase to Azure Cosmos DB).
- Navigation becomes: Services, How it works, Results, About Marty, FAQ, Book a call.

Content rules for every section: no past-employer names (industries and hints only, such as "a Fortune 50 retailer", "a national health plan", "a global life sciences company"); only accomplishments from Marty's resume; no invented clients, testimonials or prices.

## Capabilities

### New Capabilities

- `public-homepage`: what the public homepage must present and how visitors act on it (positioning, proof, engagements, comparison, results, about, FAQ, calls to action, content rules, and link previews).

### Modified Capabilities

None. `openspec/specs/` has no existing specs.

## Impact

- Files: `index.html` (most of the change), `site.css` (shared header button), `privacy.html`, `og-image.png`, new `marty-otten.jpg` and `marty-otten-640.jpg` (resized, metadata stripped), `tests/test_site.py`.
- No change to `api/`, `crm/`, the contact form's fields or endpoint, `staticwebapp.config.json`, or Azure infrastructure.
- New outbound link to `bookings.cloud.microsoft` (opens in a new tab). No third-party scripts or embeds are added.
- `openspec/config.yaml` still says the site is on Netlify; it is now on Azure Static Web Apps. Correcting that line is included as a small task.
