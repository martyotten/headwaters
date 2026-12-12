# public-homepage Specification

## Purpose

Defines what the public Headwaters homepage presents to prospective clients and how they act on it: fractional and interim senior technology leadership positioning, proof drawn from Marty Otten's career, engagement options, and an easy way to book an introductory call.

## Requirements

### Requirement: Hero states the offer and the buyer
The homepage hero SHALL name senior technology leadership, part-time, as the offer, name the industries served (retail, healthcare, life sciences), name Marty Otten as the executive clients work with, and offer a "Book a call" action and a link to how engagements work.

#### Scenario: First screen explains the offer
- **WHEN** a visitor opens the homepage
- **THEN** the hero headline reads "Senior technology leadership, sized to your business." and the lead names a part-time technology executive, the three industries and Marty Otten

#### Scenario: Hero actions
- **WHEN** a visitor looks at the hero buttons
- **THEN** one opens the booking page and one jumps to the "How it works" section

### Requirement: Booking is the primary call to action
The site SHALL link to Marty's Microsoft Bookings page from a "Book a call" button in the header on every public page, from the hero, from the closing call to action, and after the services and results sections. Booking links SHALL open in a new tab with `rel="noopener"`.

#### Scenario: Header button on every public page
- **WHEN** a visitor opens the homepage or the privacy notice, on desktop or in the phone menu
- **THEN** a "Book a call" link to the Bookings page is present in the header

#### Scenario: Booking link opens safely
- **WHEN** a visitor activates any booking link
- **THEN** the Bookings page opens in a new tab and the link carries `rel="noopener"`

### Requirement: Contact form remains as the backup
The homepage SHALL keep the existing contact form, posting to `/api/contact` with the same fields, honeypot and status message, presented as the alternative to booking.

#### Scenario: Form unchanged
- **WHEN** the homepage is checked by the existing contact form tests
- **THEN** they pass without modification

### Requirement: Proof bar uses real figures
Below the hero, the homepage SHALL show four figures taken from Marty's resume: (1) 25 years leading technology; (2) a $3B+ business whose technology Marty led, which serves 6M+ members; (3) 400+ engineers and product people led; (4) $36M in new annual revenue from customer data and e-commerce work.

#### Scenario: Old facts row is gone
- **WHEN** a visitor views the area below the hero
- **THEN** the four resume figures appear and "Ways we help" and "Business days to hear back" do not

### Requirement: Target clients are named
The homepage SHALL say it serves mid-market companies of roughly $25M to $500M in revenue and divisions of larger enterprises, and SHALL list signs that a company needs fractional technology leadership.

#### Scenario: Who it's for
- **WHEN** a visitor reads the "Who it's for" section
- **THEN** it states the revenue range and lists six signs, including a departed head of technology and a board asking about AI

### Requirement: Three engagements are described
The homepage SHALL describe three engagements, in this order: Technology assessment and roadmap, Fractional technology leadership (labelled "Most common"), and Interim technology leadership. Each SHALL state what the client receives and its typical time commitment, and SHALL NOT state a price.

#### Scenario: Engagement cards
- **WHEN** a visitor reads the Services section
- **THEN** three engagements appear with deliverables and typical time, Fractional technology leadership is marked "Most common", and no dollar price is shown

### Requirement: Comparison with alternatives
The homepage SHALL compare a full-time technology executive, a large consulting firm, a managed service provider and Headwaters fractional leadership in an accessible data table with column and row headers.

#### Scenario: Table is readable by assistive technology
- **WHEN** a screen reader user reaches the comparison
- **THEN** it is a `<table>` with a caption and `<th>` headers for each option and each attribute

### Requirement: Results cards
The homepage SHALL show results from Marty's executive career as cards with challenge, approach and result, and SHALL say the results come from his executive roles.

#### Scenario: Results shown
- **WHEN** a visitor reads the Results section
- **THEN** at least four cards appear, including $13M in annual revenue from a single customer view and $2M+ cut from the annual delivery run rate

### Requirement: No past-employer names
The public pages SHALL NOT name Marty's past or current employers or use their logos; they SHALL describe them by industry instead (for example "a Fortune 50 retailer", "a national health plan", "a global life sciences company").

#### Scenario: Employer names absent
- **WHEN** the public pages are searched for Target, Gander Mountain, Bellacor, UnitedHealth, UnitedHealthcare, UMR, Optum or Illumina
- **THEN** none are found

### Requirement: Meet Marty section
The homepage SHALL include a section introducing Marty Otten with his photo, a first-person summary of his experience, his credentials, and a link to his LinkedIn profile.

#### Scenario: Photo is accessible and light
- **WHEN** the Meet Marty section loads
- **THEN** the photo has alt text naming Marty Otten, declared width and height, lazy loading, and the image file carries no camera or location metadata

### Requirement: How engagements work
The homepage SHALL explain how an engagement runs in four steps: a free 30-minute intro call, the first 30 days, days 30 to 90, and ongoing work including handover to a full-time leader.

#### Scenario: Four steps
- **WHEN** a visitor reads "How it works"
- **THEN** four steps appear in that order

### Requirement: FAQ with native disclosure
The homepage SHALL answer common questions (what fractional technology leadership is, time commitment, difference from an MSP, working with an existing IT leader, on-site work, cost, ending the engagement) using native expand/collapse elements that work without JavaScript.

#### Scenario: FAQ works without script
- **WHEN** JavaScript is disabled and a visitor activates a question
- **THEN** its answer is shown

### Requirement: Navigation matches the new sections
The homepage navigation SHALL link to Services, How it works, Results, About Marty and FAQ, plus "Book a call", and every in-page link SHALL point to an existing section id.

#### Scenario: Anchors resolve
- **WHEN** the site tests check in-page links
- **THEN** every `#` link on the homepage matches an element id

### Requirement: Link previews and search text match the positioning
The homepage title, meta description and Open Graph and Twitter tags SHALL describe fractional senior technology leadership, and the preview image SHALL be a 1200 by 630 PNG showing the new headline in the Riverstone look.

#### Scenario: Title and preview
- **WHEN** the homepage head is inspected
- **THEN** the title contains "Fractional Technology Leadership" and the og:image is a 1200 by 630 PNG

### Requirement: Privacy notice lists the services used
The privacy notice SHALL name Microsoft Bookings as the service used to schedule calls and SHALL name Azure Cosmos DB, not Supabase, as the contact database host.

#### Scenario: Privacy notice is current
- **WHEN** a visitor reads the privacy notice's list of services
- **THEN** it includes Microsoft Bookings and Azure Cosmos DB and does not mention Supabase

### Requirement: One consistent typeface
The public pages SHALL use a single typeface for headings and body text, with no italic text and no change of typeface or style within a sentence; emphasis SHALL come from color or weight only.

#### Scenario: No mixed styles
- **WHEN** the public pages and shared stylesheet are inspected
- **THEN** they load one font family, contain no italic styling and no `<em>` emphasis
