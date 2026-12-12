# Tasks

## 1. Tests for the content rules (written first, failing)

- [ ] 1.1 Add tests to `tests/test_site.py` for: no employer names on public pages, booking links (host, new tab, `noopener`), header booking link on both pages, required section ids (`services`, `how`, `results`, `about`, `faq`, `contact`), FAQ uses `<details>`, title contains "Fractional CIO", privacy notice names Microsoft Bookings and Cosmos DB and not Supabase; verify they fail against the current pages with `python -m unittest discover -s tests -v`

## 2. Assets

- [ ] 2.1 Create `marty-otten.jpg` (1280 px tall) and `marty-otten-640.jpg` from the supplied headshot with all metadata stripped; verify sizes and that Pillow reports no EXIF, and add a test that the files carry no EXIF
- [ ] 2.2 Generate a new 1200x630 `og-image.png` with the new headline in the Riverstone palette; verify the existing og-image size test passes and view the image

## 3. Shared header and privacy page

- [ ] 3.1 Replace the "Get in touch" header link with a "Book a call" button in `site.css` and both pages' headers, visible on phones beside the menu toggle; verify the header tests pass and check desktop and phone screenshots
- [ ] 3.2 Update `privacy.html`: add Microsoft Bookings to the services list, replace Supabase with Azure Cosmos DB, update the date; verify the privacy test passes

## 4. Homepage content

- [ ] 4.1 Update the head: title, meta description, Open Graph and Twitter text; verify head and social tests pass
- [ ] 4.2 Rewrite the hero (eyebrow, headline, lead, buttons, retitled map pins) and replace the facts row with the proof bar; verify in a desktop and phone screenshot
- [ ] 4.3 Add "Who it's for" with the revenue range and six signs, and the three-engagement Services section with "Most common" on Fractional CIO and a booking link after it; verify no price appears and screenshots look right
- [ ] 4.4 Add the comparison table on the dark band (caption, `th` headers, scrollable labelled region on phones); verify with a phone screenshot and a test for the caption and headers
- [ ] 4.5 Add the Results cards (four, plus the optional fifth) with the "from Marty's executive roles" note and a booking link after them; verify the employer-name test passes
- [ ] 4.6 Add Meet Marty with the headshot (`srcset`, alt, width, height, lazy), first-person story, credentials and LinkedIn link; verify the image tests pass
- [ ] 4.7 Rework How it works into four steps on the widening stream, shorten Project to product into "How I build lasting IT teams", and retitle Industries; verify screenshots
- [ ] 4.8 Add the FAQ with `<details>` and the closing call to action (booking first, the existing form second, unchanged); verify the contact form tests pass unmodified
- [ ] 4.9 Update the navigation and footer links to the new section ids; verify the in-page anchor test passes

## 5. Quality checks

- [ ] 5.1 Run the accessibility-engineering checks (axe-core via Playwright, keyboard pass, contrast) on desktop and phone, and fix findings
- [ ] 5.2 Run the performance-optimization checks on the headshot and page weight; verify the large headshot is under 150 KB
- [ ] 5.3 Correct `openspec/config.yaml` context from Netlify to Azure Static Web Apps; verify `openspec validate --strict` passes
- [ ] 5.4 Run the full suites (`python -m unittest discover -s tests -v` and `node --test tests/*.test.js` after `npm ci --prefix api`) and confirm all pass

## Workflow follow-up

- Run `/code-review` and `/security-review` on the branch, fix findings, and put their results in the PR description.
- Open the pull request, share the Azure preview link with Marty, and post the build log of skills and commands that ran.
- After Marty merges, Marty types `/openspec-archive-change` so `openspec/specs/public-homepage/spec.md` describes the live site.
