// What each CRM collection may hold, checked on every write.
//
// This replaces the column types, check constraints and foreign keys of the
// old Supabase tables (supabase/setup.sql). Field names stay the same, so the
// CRM page and the copied data line up one to one.
"use strict";

const STATUSES = ["applied", "screening", "interviewing", "offer", "rejected", "withdrawn", "no_response"];

const t = {
  text: (max, opts = {}) => ({ type: "text", max, ...opts }),
  date: (opts = {}) => ({ type: "date", ...opts }),
  bool: (opts = {}) => ({ type: "bool", ...opts }),
  oneOf: (values, opts = {}) => ({ type: "enum", values, ...opts }),
  url: (opts = {}) => ({ type: "url", max: 2000, ...opts }),
  ref: (collection, opts = {}) => ({ type: "ref", collection, ...opts }),
  tags: () => ({ type: "tags" }),
};

// required: must be present and non-empty on create, and can't be emptied.
// default: used on create when the field is missing. "today" = today's date.
const SCHEMAS = {
  contacts: {
    fields: {
      name: t.text(200, { required: true }),
      company: t.text(200),
      title: t.text(200),
      email: t.text(320, { lower: true }), // matched by the contact form, so kept lowercase
      phone: t.text(50),
      tags: t.tags(),
      notes: t.text(10000),
    },
    touch: true, // keeps updated_at current
  },
  followups: {
    fields: {
      contact_id: t.ref("contacts", { required: true }),
      title: t.text(500, { required: true }),
      due_on: t.date(),
      done: t.bool({ default: false }),
    },
  },
  actions: {
    fields: {
      contact_id: t.ref("contacts", { required: true }),
      kind: t.oneOf(["call", "email", "meeting", "note", "other"], { default: "note" }),
      happened_on: t.date({ required: true, default: "today" }),
      summary: t.text(10000, { required: true }),
    },
  },
  resumes: {
    fields: {
      name: t.text(200, { required: true }),
      notes: t.text(5000),
      link_url: t.url(),
      retired: t.bool({ default: false }),
    },
  },
  applications: {
    fields: {
      company: t.text(200, { required: true }),
      role: t.text(200, { required: true }),
      posting_url: t.url(),
      applied_on: t.date({ required: true, default: "today" }),
      resume_id: t.ref("resumes"),
      source: t.oneOf(["linkedin", "indeed", "company", "referral", "recruiter", "job_board", "other"]),
      status: t.oneOf(STATUSES, { required: true, default: "applied" }),
      salary: t.text(200),
      location: t.text(200),
      work_mode: t.oneOf(["onsite", "hybrid", "remote"]),
      cover_letter: t.bool({ default: false }),
      contact_id: t.ref("contacts"),
      next_step: t.text(500),
      next_step_on: t.date(),
      notes: t.text(10000),
    },
    touch: true,
  },
  application_events: {
    fields: {
      application_id: t.ref("applications", { required: true }),
      status: t.oneOf(STATUSES, { required: true }),
      changed_on: t.date({ required: true, default: "today" }),
    },
  },
};

// Which fields a list request may filter on (?contact_id=... etc.).
const FILTERS = {
  contacts: ["email"],
  followups: ["contact_id", "done"],
  actions: ["contact_id"],
  resumes: ["retired"],
  applications: ["contact_id", "resume_id", "status"],
  application_events: ["application_id"],
};

// What deleting a record does to the records that point at it.
//   cascade:  delete them too        (contact -> its follow-ups and actions)
//   clear:    set the pointer to null (contact -> applications keep, unlinked)
//   restrict: refuse the delete       (a resume used by an application)
const ON_DELETE = {
  contacts: [
    { collection: "followups", field: "contact_id", rule: "cascade" },
    { collection: "actions", field: "contact_id", rule: "cascade" },
    { collection: "applications", field: "contact_id", rule: "clear" },
  ],
  applications: [{ collection: "application_events", field: "application_id", rule: "cascade" }],
  resumes: [{ collection: "applications", field: "resume_id", rule: "restrict" }],
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[A-Za-z0-9-]{1,64}$/;

function validDate(s) {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

// Checks one value against its field spec. Returns [cleanValue, problem].
function checkValue(name, spec, value) {
  if (value === null || value === undefined || value === "") {
    return [spec.type === "tags" ? [] : spec.type === "bool" ? false : null, null];
  }
  switch (spec.type) {
    case "text":
      if (typeof value !== "string") return [null, `${name} must be text`];
      if (value.length > spec.max) return [null, `${name} is too long (max ${spec.max})`];
      return [(spec.lower ? value.trim().toLowerCase() : value.trim()) || null, null];
    case "url":
      if (typeof value !== "string" || !/^https?:\/\/\S+$/i.test(value.trim())) return [null, `${name} must start with http:// or https://`];
      if (value.length > spec.max) return [null, `${name} is too long`];
      return [value.trim(), null];
    case "date":
      if (typeof value !== "string" || !validDate(value)) return [null, `${name} must be a date (YYYY-MM-DD)`];
      return [value, null];
    case "bool":
      if (typeof value !== "boolean") return [null, `${name} must be true or false`];
      return [value, null];
    case "enum":
      if (!spec.values.includes(value)) return [null, `${name} must be one of: ${spec.values.join(", ")}`];
      return [value, null];
    case "ref":
      if (typeof value !== "string" || !ID_RE.test(value)) return [null, `${name} is not a valid id`];
      return [value, null];
    case "tags":
      if (!Array.isArray(value) || value.length > 50 || !value.every((v) => typeof v === "string" && v.length <= 100)) {
        return [null, `${name} must be a list of short labels`];
      }
      return [[...new Set(value.map((v) => v.trim()).filter(Boolean))], null];
    default:
      return [null, `${name} has an unknown type`];
  }
}

// Validates a create (partial=false) or an update (partial=true).
// Unknown fields are refused rather than silently dropped.
function validate(collection, input, { partial, today }) {
  const schema = SCHEMAS[collection];
  const problems = [];
  const out = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return { problems: ["expected an object"], value: null };
  for (const key of Object.keys(input)) {
    if (!(key in schema.fields)) problems.push(`${key} is not a field of ${collection}`);
  }
  for (const [name, spec] of Object.entries(schema.fields)) {
    let value = input[name];
    if (!(name in input)) {
      if (partial) continue;
      if (spec.default !== undefined) value = spec.default === "today" ? today : spec.default;
    }
    const [clean, problem] = checkValue(name, spec, value);
    if (problem) { problems.push(problem); continue; }
    if (spec.required && (clean === null || clean === undefined)) { problems.push(`${name} is required`); continue; }
    out[name] = clean;
  }
  return { problems, value: out };
}

module.exports = { SCHEMAS, FILTERS, ON_DELETE, STATUSES, validate, validDate, ID_RE };
