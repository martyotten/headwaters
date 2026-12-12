// Headwaters CRM: job search helpers. Pure functions only (no page or
// database access), so the tests in tests/crm-jobs.test.js can run them.
// Loaded in the page as window.CRM_JOBS and in Node with require().
(function (root) {
  "use strict";

  const STATUSES = [
    { value: "applied", label: "Applied", open: true },
    { value: "screening", label: "Screening", open: true },
    { value: "interviewing", label: "Interviewing", open: true },
    { value: "offer", label: "Offer", open: true },
    { value: "rejected", label: "Rejected", open: false },
    { value: "withdrawn", label: "Withdrawn", open: false },
    { value: "no_response", label: "No response", open: false },
  ];
  const SOURCES = [
    { value: "linkedin", label: "LinkedIn" },
    { value: "indeed", label: "Indeed" },
    { value: "company", label: "Company website" },
    { value: "referral", label: "Referral" },
    { value: "recruiter", label: "Recruiter" },
    { value: "job_board", label: "Other job board" },
    { value: "other", label: "Other" },
  ];
  const WORK_MODES = [
    { value: "onsite", label: "On-site" },
    { value: "hybrid", label: "Hybrid" },
    { value: "remote", label: "Remote" },
  ];
  // Reaching any of these means the employer responded.
  const RESPONDED = new Set(["screening", "interviewing", "offer"]);

  const labelOf = (list) => (v) => { const x = list.find((i) => i.value === v); return x ? x.label : ""; };
  const statusLabel = labelOf(STATUSES);
  const sourceLabel = labelOf(SOURCES);
  const workModeLabel = labelOf(WORK_MODES);

  function isOpen(status) {
    const s = STATUSES.find((i) => i.value === status);
    return s ? s.open : true;
  }

  // Newest applied first; ties broken by company name.
  function byApplied(a, b) {
    if (a.applied_on !== b.applied_on) return (a.applied_on || "") < (b.applied_on || "") ? 1 : -1;
    return (a.company || "").localeCompare(b.company || "");
  }

  function filterApps(apps, query, status) {
    const q = (query || "").trim().toLowerCase();
    const hits = apps.filter((a) =>
      (!status || a.status === status) &&
      (!q || [a.company, a.role, a.location, sourceLabel(a.source), a.notes]
        .some((v) => v && String(v).toLowerCase().includes(q))));
    hits.sort(byApplied);
    return { open: hits.filter((a) => isOpen(a.status)), closed: hits.filter((a) => !isOpen(a.status)) };
  }

  // Per resume version: applications sent, how many ever got a response.
  function resumeSummary(apps, events, resumes) {
    const responded = new Set(events.filter((e) => RESPONDED.has(e.status)).map((e) => e.application_id));
    for (const a of apps) if (RESPONDED.has(a.status)) responded.add(a.id);
    const rows = new Map();
    for (const a of apps) {
      const key = a.resume_id || null;
      if (!rows.has(key)) {
        const r = key && resumes.find((x) => x.id === key);
        rows.set(key, { id: key, name: r ? r.name : "No resume recorded", retired: !!(r && r.retired), sent: 0, responses: 0 });
      }
      const row = rows.get(key);
      row.sent += 1;
      if (responded.has(a.id)) row.responses += 1;
    }
    return Array.from(rows.values())
      .map((r) => Object.assign(r, { rate: Math.round((100 * r.responses) / r.sent) }))
      .sort((a, b) => (a.id === null) - (b.id === null) || b.sent - a.sent || a.name.localeCompare(b.name));
  }

  // Dated next steps of open applications, soonest first, shaped for Today.
  function jobNextSteps(apps) {
    return apps
      .filter((a) => isOpen(a.status) && a.next_step && a.next_step.trim() && a.next_step_on)
      .map((a) => ({ id: a.id, title: a.next_step, due_on: a.next_step_on, company: a.company, role: a.role }))
      .sort((a, b) => (a.due_on < b.due_on ? -1 : a.due_on > b.due_on ? 1 : 0));
  }

  function csvCell(v) {
    let s = Array.isArray(v) ? v.join("; ") : (v === null || v === undefined ? "" : String(v));
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // keep spreadsheets from treating it as a formula
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function toCsv(header, rows) {
    return [header.map(csvCell).join(",")].concat(rows.map((r) => r.map(csvCell).join(","))).join("\r\n");
  }

  function applicationsCsv(apps, resumes, contacts) {
    const name = (list, id) => { const x = id && list.find((i) => i.id === id); return x ? x.name : ""; };
    const header = ["Company", "Role", "Posting link", "Date applied", "Resume version", "Source", "Status",
      "Salary", "Location", "Work mode", "Cover letter", "Next step", "Next step date", "Contact", "Notes"];
    const rows = apps.slice().sort(byApplied).map((a) => [
      a.company, a.role, a.posting_url, a.applied_on, name(resumes, a.resume_id), sourceLabel(a.source),
      statusLabel(a.status), a.salary, a.location, workModeLabel(a.work_mode), a.cover_letter ? "Yes" : "No",
      a.next_step, a.next_step_on, name(contacts, a.contact_id), a.notes]);
    return toCsv(header, rows);
  }

  const api = { STATUSES, SOURCES, WORK_MODES, statusLabel, sourceLabel, workModeLabel, isOpen,
    filterApps, resumeSummary, jobNextSteps, csvCell, toCsv, applicationsCsv };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CRM_JOBS = api;
})(typeof window !== "undefined" ? window : this);
