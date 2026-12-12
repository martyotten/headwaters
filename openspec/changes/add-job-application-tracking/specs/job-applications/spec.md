# Spec Delta

## Purpose

Lets the CRM owner record the jobs they apply for, track each application's status and next step, and keep their job search in the same private place as their contacts.

## ADDED Requirements

### Requirement: Owner can log a job application
The CRM SHALL let the signed-in owner add and edit an application with: company and role (required), posting link, date applied (defaults to today), resume version, source, salary range, location, work mode (on-site, hybrid, remote), cover letter sent, notes, and an optional linked contact chosen from existing contacts.

#### Scenario: Log a new application
- **WHEN** the owner fills in company "Acme Health", role "Product Manager", picks a resume version and saves
- **THEN** the application opens with status Applied and the chosen details

#### Scenario: Company and role are required
- **WHEN** the owner saves without a company or without a role
- **THEN** the application is not saved

#### Scenario: Only existing contacts can be linked
- **WHEN** the owner opens the contact picker on an application
- **THEN** it lists only contacts already in the CRM, plus "None"

### Requirement: Source is chosen from a fixed list
An application's source SHALL be one of LinkedIn, Indeed, Company website, Referral, Recruiter, Other job board, or Other, or left blank.

#### Scenario: Pick a source
- **WHEN** the owner logs an application found through a referral
- **THEN** they can choose "Referral" from the source list

### Requirement: Applications have one of seven statuses
Each application SHALL have exactly one current status: Applied, Screening, Interviewing, Offer, Rejected, Withdrawn, or No response. Rejected, Withdrawn and No response are closed; the rest are open.

#### Scenario: New application starts at Applied
- **WHEN** an application is created
- **THEN** its status is Applied

### Requirement: Status changes are recorded with a date
The CRM SHALL record every status change with the date it happened (defaulting to today, editable when changing) and show the application's history as a dated timeline, oldest first. Creating an application records Applied on its date applied.

#### Scenario: Move to Screening
- **WHEN** the owner moves an application from Applied to Screening dated Nov 12
- **THEN** the current status becomes Screening and the timeline shows Applied then Screening, Nov 12

### Requirement: Each application has one optional next step
An application SHALL hold at most one next step (text) with an optional date. The owner can mark the next step done, which clears it.

#### Scenario: Clear a next step
- **WHEN** the owner marks "Follow up with recruiter" done
- **THEN** the application no longer has a next step

### Requirement: Dated next steps appear on Today
The Today page SHALL include dated next steps of open applications in its Overdue and Due in the next 7 days groups, alongside contact follow-ups, labeled with the company and role and linking to the application. Closed applications and undated next steps SHALL NOT appear there.

#### Scenario: Next step due tomorrow
- **GIVEN** an open application whose next step is dated tomorrow
- **WHEN** the owner opens Today
- **THEN** the step is listed under Due in the next 7 days with the company and role

#### Scenario: Closed application is hidden
- **GIVEN** a Rejected application with an overdue next step
- **WHEN** the owner opens Today
- **THEN** that step is not listed

### Requirement: Jobs list shows open applications first
The Jobs tab SHALL list open applications newest applied first, and closed applications in a collapsed section below, each row showing company, role, status, date applied and resume version. A search box SHALL match company, role, location, source and notes, and a status filter SHALL narrow the list to one status.

#### Scenario: Search by company
- **WHEN** the owner types "acme" in the search box
- **THEN** only applications whose company, role, location, source or notes contain "acme" are shown

#### Scenario: Closed section collapsed
- **WHEN** the owner opens the Jobs tab with three rejected applications
- **THEN** they sit in a collapsed "Closed (3)" section

### Requirement: Applications can be exported to CSV
The Jobs tab SHALL offer a CSV download of all applications with company, role, posting link, date applied, resume version, source, status, salary, location, work mode, cover letter, next step, next step date, contact and notes. Cells that a spreadsheet would treat as a formula SHALL be neutralized.

#### Scenario: Export
- **WHEN** the owner clicks Export CSV
- **THEN** a file named with today's date downloads with one row per application

#### Scenario: Formula-like cell
- **WHEN** a note starts with "="
- **THEN** the exported cell is prefixed so a spreadsheet shows it as text

### Requirement: Contact pages list linked applications
A contact's page SHALL list the applications linked to that contact with company, role and status, each linking to the application.

#### Scenario: Recruiter with two applications
- **GIVEN** two applications linked to a recruiter contact
- **WHEN** the owner opens that contact
- **THEN** both applications are listed

### Requirement: Applications can be deleted with confirmation
Deleting an application SHALL ask for confirmation and remove its status history with it.

#### Scenario: Delete
- **WHEN** the owner deletes an application and confirms
- **THEN** it and its timeline are gone and the Jobs tab opens

### Requirement: Job search data is private to the owner
Applications and their status history SHALL be readable and writable only by the signed-in owner, and SHALL link only to that owner's own contacts and resume versions. No application data is stored in the site's files.

#### Scenario: Visitor not signed in
- **WHEN** anyone who is not signed in queries applications or their history
- **THEN** the database returns nothing

#### Scenario: Linking another owner's contact
- **WHEN** a request tries to link an application to a contact the owner does not own
- **THEN** the database refuses it
