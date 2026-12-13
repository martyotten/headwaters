# Spec Delta

## MODIFIED Requirements

### Requirement: Booking is the primary call to action
The site SHALL link to Marty's Microsoft Bookings page from a "Book a call" button in the header on every public page, from the hero, from the closing call to action, and after the services and results sections. Booking links SHALL open in a new tab with `rel="noopener"`.

#### Scenario: Header button on every public page
- **WHEN** a visitor opens the homepage, the privacy notice or the AI readiness assessment, on desktop or in the phone menu
- **THEN** a "Book a call" link to the Bookings page is present in the header

#### Scenario: Booking link opens safely
- **WHEN** a visitor activates any booking link
- **THEN** the Bookings page opens in a new tab and the link carries `rel="noopener"`

### Requirement: Navigation matches the new sections
The homepage navigation SHALL link to Services, How it works, Results, About Marty and AI readiness, plus "Book a call", and every in-page link SHALL point to an existing section id. The header SHALL never wrap its links onto a second line: below the width where they fit on one line, the phone menu SHALL be used.

#### Scenario: Anchors resolve
- **WHEN** the site tests check in-page links
- **THEN** every `#` link on the homepage matches an element id

#### Scenario: FAQ link gone
- **WHEN** a visitor reads the header or footer on any public page
- **THEN** there is no FAQ link, and the header's fifth link is "AI readiness"

#### Scenario: Header fits on one line
- **WHEN** the homepage is shown at any width from 320 to 1440 pixels
- **THEN** the header shows either all links on one line or the phone menu button, never wrapped links

### Requirement: Privacy notice lists the services used
The privacy notice SHALL name Microsoft Bookings as the service used to schedule calls and SHALL name Azure Cosmos DB, not Supabase, as the contact database host. It SHALL describe what the AI readiness assessment collects: nothing unless the visitor asks for the full report, then name, email, optional organization, answers and scores.

#### Scenario: Privacy notice is current
- **WHEN** a visitor reads the privacy notice's list of services
- **THEN** it includes Microsoft Bookings and Azure Cosmos DB and does not mention Supabase

#### Scenario: Assessment covered
- **WHEN** a visitor reads what the privacy notice says is collected
- **THEN** it explains when the AI readiness assessment sends answers and what is sent

## REMOVED Requirements

### Requirement: FAQ with native disclosure
**Reason**: Marty asked on 2026-12-13 to remove the FAQ ("Common questions") section so the homepage is less busy.
**Migration**: None for visitors; the section, its `#faq` anchor and its links are removed. The "free 30-minute intro call" in How it works and the booking calls to action remain the way to ask questions.
