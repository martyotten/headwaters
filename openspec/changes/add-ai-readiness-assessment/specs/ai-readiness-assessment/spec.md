# Spec Delta

## Purpose

A free, self-serve AI readiness assessment on the public site that gives prospects an instant score and next steps, and turns report requests into CRM leads for Marty.

## ADDED Requirements

### Requirement: Assessment page is part of the public site
The site SHALL publish the assessment at `ai-readiness.html` with the same header, footer, "Book a call" button, typeface and Riverstone look as the other public pages, and SHALL link to it from the header navigation and the footer's Services list on every public page.

#### Scenario: Reachable from every page
- **WHEN** a visitor opens the homepage, the privacy notice or the assessment page
- **THEN** the header navigation has an "AI readiness" link to `ai-readiness.html` and the footer lists "AI readiness assessment"

#### Scenario: Shared look and rules
- **WHEN** the assessment page is checked by the site tests
- **THEN** it passes the same markup, link, booking, employer-name and one-typeface checks as the other public pages

### Requirement: Fifteen questions across five areas
The assessment SHALL ask 15 questions, three in each of five areas (Strategy and use cases, Data, Technology and infrastructure, People and skills, Governance and risk). Each question SHALL offer four answers ordered from least to most ready.

#### Scenario: Question set
- **WHEN** the assessment model is inspected
- **THEN** it has five areas, three questions per area, four options per question, and unique question ids

### Requirement: One area per step with progress
The page SHALL present one area per step with a "Step N of 5" label and a progress indicator, SHALL let the visitor go back without losing answers, and SHALL NOT advance while a question in the step is unanswered.

#### Scenario: Unanswered question
- **WHEN** a visitor selects Next with a question in the step unanswered
- **THEN** the step stays, an announced message says how many questions are open, and focus moves to the first open question

#### Scenario: Keyboard use
- **WHEN** a keyboard user tabs to a question and uses the arrow keys
- **THEN** the answers are selectable as a native radio group and each step's heading receives focus when the step changes

### Requirement: Scoring and maturity levels
Each answer SHALL score 0 to 3 points. An area's score SHALL be its share of available points (0 to 100, rounded); the overall score SHALL be the share across all 15 questions. Levels SHALL be Exploring below 40, Emerging from 40 to 69, and Ready from 70.

#### Scenario: Extremes
- **WHEN** every answer is the least ready option
- **THEN** the overall score is 0 and the level is Exploring; with every most ready option it is 100 and Ready

#### Scenario: Boundaries
- **WHEN** a score is 39, 40, 69 or 70
- **THEN** the level is Exploring, Emerging, Emerging or Ready respectively

### Requirement: Instant results without sign-up
After the last step the page SHALL show, without sending any data, the overall score and level with a one-line explanation, each area's score and level in text (not color alone), and the first next step from each of the three lowest-scoring areas.

#### Scenario: Results shown locally
- **WHEN** a visitor finishes the fifth step
- **THEN** the results appear and no network request has been made with their answers

### Requirement: Full report on request
The page SHALL offer the full report (each area's description, score, level and two or three next steps for that level, plus a booking call to action and a print/save-as-PDF button) after the visitor gives a name and a valid email, with organization optional.

#### Scenario: Report revealed
- **WHEN** a visitor submits a name and valid email
- **THEN** the request form is replaced by the full report and focus moves to the report heading

#### Scenario: Saving fails
- **WHEN** the server cannot save the request
- **THEN** the full report is still shown with a message offering marty@headwatersadvisorymn.com

#### Scenario: Invalid details
- **WHEN** the name is empty or the email is not valid
- **THEN** the report stays hidden and an announced message names the problem

### Requirement: Report requests become CRM leads
`POST /api/assessment` SHALL accept JSON with name, email, optional organization and answers, re-score the answers itself, and save the visitor to the CRM as a contact tagged "website lead" and "AI assessment" (matched by email if they exist), log the overall and area scores and every answer, and add a follow-up due 3 days later in Minnesota time.

#### Scenario: New lead
- **WHEN** a valid request arrives from a new email
- **THEN** a contact, an action log entry starting "AI readiness assessment: <score>/100 (<level>)" and a follow-up titled "Follow up on AI readiness assessment" are saved for the CRM owner

#### Scenario: Client-sent scores ignored
- **WHEN** a request includes its own score or level fields
- **THEN** the saved results come from the server's scoring of the answers

#### Scenario: Returning contact
- **WHEN** the email matches an existing contact
- **THEN** no duplicate is created and the tags are added without removing existing ones

### Requirement: Assessment endpoint rejects bad input
The endpoint SHALL refuse bodies over 20,000 bytes (413), unreadable JSON or non-object bodies (400), missing or too-long name, invalid email, and answer sets that are incomplete, contain unknown questions or contain values other than whole numbers 0 to 3 (400), saving nothing. A filled honeypot field SHALL get a success reply and save nothing.

#### Scenario: Bad answers
- **WHEN** a request is missing an answer or has an answer of 4 or "1"
- **THEN** the reply is 400 and nothing is saved

#### Scenario: Bot
- **WHEN** the hidden bot field is filled in
- **THEN** the reply is 200 and nothing is saved

#### Scenario: Not configured or down
- **WHEN** the CRM settings are missing or the database fails
- **THEN** the reply is 503 or 502 with a message pointing to marty@headwatersadvisorymn.com

### Requirement: Contact form unchanged
Adding the assessment SHALL NOT change how the contact form saves leads: tag "website lead" only, log text "Website contact form", follow-up "Follow up on website inquiry" due in 7 days.

#### Scenario: Contact form regression
- **WHEN** the existing contact form tests and a regression test run
- **THEN** they pass without modification to the contact form's behavior

### Requirement: Privacy is explained up front
The page SHALL state before the assessment that answers stay in the browser unless the visitor asks for the full report, and the request form SHALL say what Marty will see and link to the privacy notice.

#### Scenario: Disclosure
- **WHEN** a visitor reads the intro and the report form
- **THEN** both statements are present and the form links to `privacy.html`
