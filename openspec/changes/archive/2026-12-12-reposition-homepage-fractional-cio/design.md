# Design

## Context

The homepage is one hand-written `index.html` with its page-specific CSS in an inline `<style>` block, shared header/footer styles in `site.css`, and `site.js` for the phone menu and contact form. There is no build step. `tests/test_site.py` checks markup, head tags, the contact form, links and the preview image. The approved copy lives in the Claude Doc "Headwaters site content: fractional leadership draft"; see proposal.md for why and specs/public-homepage/spec.md for the requirements.

## Goals / Non-Goals

**Goals:**
- Put the approved copy on the page in the Riverstone look, reusing existing patterns (editorial rules, Fraunces headings, the dark band, the widening stream).
- Add tests that keep the content rules true over time (no employer names, booking links safe, required sections present).

**Non-Goals:**
- No new pages, no blog, no analytics, no embedded booking widget.
- No change to the contact form's behavior, the API, the CRM or Azure resources.
- No restyle of the colors or logo.

## Decisions

1. **Link to Bookings instead of embedding it.** A plain link opening in a new tab adds no third-party script, iframe, cookies or CSP changes, and keeps the privacy story simple. An embedded iframe was considered and rejected for weight and privacy. The same URL is repeated in each booking link (no script needed); a test checks that every booking link on both pages uses one identical URL, so a partial edit fails.
2. **Header "Book a call" button lives in `site.css`.** It replaces the underlined `.nav-cta` "Get in touch" link on both public pages so the privacy page gets it too. On phones it stays visible next to the menu toggle rather than hidden inside the menu.
3. **Section order** follows the draft: hero (with map pins retitled), proof bar, who it's for, services, comparison (on the dark band that Project to product used), results, Meet Marty, how it works, lasting IT teams (shortened Project to product), industries, FAQ, contact (booking first, form second).
4. **Comparison as a real `<table>`** with caption and row/column headers. On narrow screens it becomes horizontally scrollable inside a focusable, labelled region rather than restacking into cards, which keeps one accessible structure.
5. **FAQ uses `<details>`/`<summary>`.** Works without JavaScript, keyboard-accessible by default, no new script.
6. **Headshot pipeline.** Resize the supplied 2944x4416 JPEG with Pillow to 1000 px and 640 px tall versions (4:5 crop), strip all EXIF/metadata, and serve with `srcset`, `width`/`height`, `loading="lazy"` and `decoding="async"`. JPEG (not WebP) keeps it simple and universally supported; target under 150 KB for the large file.
7. **Preview image.** Generate the new `og-image.png` (1200x630) by rendering a small local HTML file in the Riverstone palette and fonts with the preinstalled Playwright Chromium, then commit only the PNG. The generator file stays out of the repo.
8. **Voice.** "Headwaters" in section headings that describe the firm; "Marty" in third person for engagements and results; "I" only in Meet Marty and the closing call to action, as Marty decided.
9. **Content-rule tests.** Add to `tests/test_site.py`: employer names absent from public pages; every booking link has the expected host, `target="_blank"` and `rel` containing `noopener`; header booking link present on both pages; required section ids present; FAQ uses `details`; headshot has alt, width, height, lazy loading and no EXIF; title contains "Fractional CIO"; privacy notice mentions Microsoft Bookings and Cosmos DB and not Supabase.

## Risks / Trade-offs

- [Time figures still marked "confirm" in the draft (2 to 4 days a month, 6 month minimum, and so on)] → Built as written; they are plain text and easy to change before or after merge.
- [The page gets longer] → Calls to action after services and results, a sticky header button, and clear nav anchors keep booking one click away.
- [Bookings URL changes or the page is turned off] → One URL per page, covered by a test for its host; the contact form remains as a fallback.
- [Headshot adds weight] → Lazy-loaded, resized, below the fold.
- [Combined $36M figure] → Shown as "$13M + $23M" in the results card so the sum is transparent.

## Migration Plan

Work on branch `claude/project-thread-3yhvij`; the pull request gets an Azure preview site for Marty to review on desktop and phone. Merging to `main` publishes. Rollback is a revert of the merge commit.

## Revision (2026-12-12, after Marty's review of the preview)

- **Typography:** Marty disliked the serif headings with italic accents ("font changes in the same sentence"). The public pages now use Inter alone, weights 400 to 700, loaded as one variable font from Google Fonts. Headings are 600 weight with tight tracking; the hero accent is color only. Alternatives considered: Source Sans 3 alone (already loaded, but looks plain at display sizes) and keeping Fraunces without italics (still two families). A test guards against Fraunces, italics and `<em>` coming back.
- **Positioning:** "CIO" is downplayed. The offer is "senior technology leadership"; engagements are Fractional technology leadership and Interim technology leadership; the comparison uses "full-time technology executive". CIO and CTO titles remain only where they are factual history (Meet Marty) and in one FAQ answer for search.
