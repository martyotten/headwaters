// Tests for the CRM's job search helpers (crm/jobs.js). Run: node --test tests/
// All data here is invented.
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const J = require("../crm/jobs.js");

const resumes = [
  { id: "r1", name: "PM v3, healthcare", retired: false },
  { id: "r2", name: "Ops generalist", retired: true },
];
const apps = [
  { id: "a1", company: "Acme Health", role: "Product Manager", applied_on: "2026-11-03", resume_id: "r1", status: "rejected", source: "linkedin", location: "Minneapolis", notes: "" },
  { id: "a2", company: "Birch Labs", role: "Program Manager", applied_on: "2026-11-20", resume_id: "r1", status: "applied", source: "referral", location: "Remote", notes: "Met at meetup" },
  { id: "a3", company: "Cedar Co", role: "Ops Lead", applied_on: "2026-11-10", resume_id: "r2", status: "interviewing", source: "company", location: "St. Paul", notes: "" },
  { id: "a4", company: "Delta Freight", role: "Analyst", applied_on: "2026-12-01", resume_id: null, status: "no_response", source: null, location: null, notes: null },
  { id: "a5", company: "Elm Partners", role: "PM", applied_on: "2026-11-25", resume_id: "r1", status: "applied", source: "indeed", location: null, notes: null },
];
const events = [
  { application_id: "a1", status: "applied", changed_on: "2026-11-03" },
  { application_id: "a1", status: "screening", changed_on: "2026-11-12" },
  { application_id: "a1", status: "rejected", changed_on: "2026-11-30" },
  { application_id: "a2", status: "applied", changed_on: "2026-11-20" },
  { application_id: "a3", status: "applied", changed_on: "2026-11-10" },
  { application_id: "a3", status: "interviewing", changed_on: "2026-11-18" },
  { application_id: "a4", status: "applied", changed_on: "2026-12-01" },
  { application_id: "a4", status: "no_response", changed_on: "2026-12-10" },
];

test("seven statuses, three of them closed", () => {
  assert.strictEqual(J.STATUSES.length, 7);
  assert.deepStrictEqual(J.STATUSES.filter((s) => !J.isOpen(s.value)).map((s) => s.value),
    ["rejected", "withdrawn", "no_response"]);
  assert.strictEqual(J.statusLabel("no_response"), "No response");
});

test("sources match the database's list", () => {
  assert.deepStrictEqual(J.SOURCES.map((s) => s.value),
    ["linkedin", "indeed", "company", "referral", "recruiter", "job_board", "other"]);
});

test("resume summary counts responses from history, not just current status", () => {
  const rows = J.resumeSummary(apps, events, resumes);
  const r1 = rows.find((r) => r.id === "r1");
  // a1 reached screening before rejection; a2 and a5 still applied
  assert.deepStrictEqual([r1.sent, r1.responses, r1.rate], [3, 1, 33]);
  const r2 = rows.find((r) => r.id === "r2");
  assert.deepStrictEqual([r2.sent, r2.responses, r2.rate, r2.retired], [1, 1, 100, true]);
  const none = rows.find((r) => r.id === null);
  assert.strictEqual(none.name, "No resume recorded");
  assert.deepStrictEqual([none.sent, none.responses], [1, 0]);
  assert.strictEqual(rows[0].id, "r1", "most-used version first");
});

test("resume summary treats a current status past Applied as a response even without history", () => {
  const rows = J.resumeSummary([{ id: "x", resume_id: "r1", status: "offer" }], [], resumes);
  assert.strictEqual(rows[0].responses, 1);
});

test("resume summary is empty with no applications", () => {
  assert.deepStrictEqual(J.resumeSummary([], [], resumes), []);
});

test("filter splits open and closed, newest applied first", () => {
  const { open, closed } = J.filterApps(apps, "", "");
  assert.deepStrictEqual(open.map((a) => a.id), ["a5", "a2", "a3"]);
  assert.deepStrictEqual(closed.map((a) => a.id), ["a4", "a1"]);
});

test("search matches company, role, location, source and notes, case-insensitively", () => {
  assert.deepStrictEqual(J.filterApps(apps, "ACME", "").closed.map((a) => a.id), ["a1"]);
  assert.deepStrictEqual(J.filterApps(apps, "meetup", "").open.map((a) => a.id), ["a2"]);
  assert.deepStrictEqual(J.filterApps(apps, "remote", "").open.map((a) => a.id), ["a2"]);
  assert.deepStrictEqual(J.filterApps(apps, "referral", "").open.map((a) => a.id), ["a2"]);
  assert.deepStrictEqual(J.filterApps(apps, "ops lead", "").open.map((a) => a.id), ["a3"]);
});

test("status filter narrows to one status", () => {
  const r = J.filterApps(apps, "", "applied");
  assert.deepStrictEqual(r.open.map((a) => a.id), ["a5", "a2"]);
  assert.deepStrictEqual(r.closed, []);
});

test("Today gets dated next steps of open applications only", () => {
  const list = [
    { id: "1", company: "A", role: "R", status: "applied", next_step: "Email recruiter", next_step_on: "2026-12-12" },
    { id: "2", company: "B", role: "R", status: "rejected", next_step: "Thank-you note", next_step_on: "2026-12-01" },
    { id: "3", company: "C", role: "R", status: "screening", next_step: "Prep", next_step_on: null },
    { id: "4", company: "D", role: "R", status: "offer", next_step: "", next_step_on: "2026-12-13" },
    { id: "5", company: "E", role: "R", status: "interviewing", next_step: "Send samples", next_step_on: "2026-12-05" },
  ];
  assert.deepStrictEqual(J.jobNextSteps(list).map((s) => [s.id, s.due_on]), [["5", "2026-12-05"], ["1", "2026-12-12"]]);
  assert.strictEqual(J.jobNextSteps(list)[1].title, "Email recruiter");
});

test("CSV export has one row per application, readable names and safe cells", () => {
  const contacts = [{ id: "c1", name: "Pat Recruiter" }];
  const list = [
    Object.assign({}, apps[0], { contact_id: "c1", cover_letter: true, work_mode: "hybrid", notes: "=HYPERLINK(\"x\")" }),
    apps[3],
  ];
  const csv = J.applicationsCsv(list, resumes, contacts);
  const lines = csv.split("\r\n");
  assert.strictEqual(lines.length, 3);
  assert.match(lines[0], /^"?company"?,"?role"?,/i);
  // newest applied first: Delta (Dec 1) before Acme (Nov 3)
  assert.ok(lines[1].startsWith('"Delta Freight"'));
  assert.ok(lines[1].includes('"No response"'));
  lines.splice(1, 1);
  assert.ok(lines[1].includes('"PM v3, healthcare"'));
  assert.ok(lines[1].includes('"Rejected"'));
  assert.ok(lines[1].includes('"LinkedIn"'));
  assert.ok(lines[1].includes('"Hybrid"'));
  assert.ok(lines[1].includes('"Yes"'));
  assert.ok(lines[1].includes('"Pat Recruiter"'));
  assert.ok(lines[1].includes("\"'=HYPERLINK(\"\"x\"\")\""), "formula is neutralized and quotes doubled");
});

test("csvCell neutralizes formula starts and handles arrays and nulls", () => {
  assert.strictEqual(J.csvCell("+1 555"), "\"'+1 555\"");
  assert.strictEqual(J.csvCell(["a", "b"]), '"a; b"');
  assert.strictEqual(J.csvCell(null), '""');
});
