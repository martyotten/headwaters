# Spec Delta

## Purpose

Lets the CRM owner keep a named list of resume versions, attach one to each job application, and see which versions lead to responses.

## ADDED Requirements

### Requirement: Owner can keep a list of resume versions
The CRM SHALL let the signed-in owner add, edit and list resume versions, each with a required name, an optional note on what is different, and an optional link to where the file is kept.

#### Scenario: Add a resume version
- **WHEN** the owner saves a new version named "PM v3, healthcare focus" with a Google Drive link
- **THEN** it appears in the resume versions list and in the resume dropdown when logging an application

#### Scenario: Name is required
- **WHEN** the owner tries to save a version with an empty name
- **THEN** the version is not saved

### Requirement: Resume files are never stored by the CRM
The CRM SHALL NOT upload or store resume files; a version holds only text and an optional link.

#### Scenario: No upload control
- **WHEN** the owner adds or edits a resume version
- **THEN** the form offers no file upload, only name, note and link fields

### Requirement: Used versions are retired, not deleted
A resume version attached to any application SHALL NOT be deletable; the owner can retire it instead. Retired versions are hidden from the dropdown for new applications but stay shown on applications that used them. An unused version can be deleted.

#### Scenario: Retire a used version
- **WHEN** the owner retires a version that two applications used
- **THEN** the dropdown for a new application no longer offers it and both applications still show its name

#### Scenario: Delete an unused version
- **WHEN** the owner deletes a version no application uses, after confirming
- **THEN** it is removed from the list

### Requirement: Per-resume response summary
The Jobs tab SHALL show, for each resume version with at least one application, the number of applications and the number and percentage that ever reached Screening, Interviewing or Offer. Applications with no version are grouped as "No resume recorded".

#### Scenario: Response counted from history
- **GIVEN** version A was used on 4 applications, one of which reached Screening and was later Rejected
- **WHEN** the owner opens the Jobs tab
- **THEN** the summary shows version A with 4 sent and 1 response (25%)

#### Scenario: No applications yet
- **WHEN** the owner has no applications
- **THEN** no summary table is shown

### Requirement: Resume data is private to the owner
Resume versions SHALL be readable and writable only by the signed-in owner who created them.

#### Scenario: Visitor not signed in
- **WHEN** anyone who is not signed in queries the resume versions
- **THEN** the database returns nothing
