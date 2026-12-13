// Saves a website lead to the CRM in Cosmos DB:
//   - finds the contact by email, or creates one with the lead's tags
//   - logs the submission on the contact's actions log
//   - adds a follow-up due some days after the submission (Minnesota time)
// Contact form defaults: tag "website lead", a 7-day follow-up.
// Records go to the CRM owner named by the CRM_OWNER_EMAIL setting.
// The contact form uses the defaults; other sources (the AI readiness
// assessment) pass options for an extra tag, the log text and the follow-up.
"use strict";

const crypto = require("node:crypto");

const FOLLOW_UP_DAYS = 7;
const TIME_ZONE = "America/Chicago";
const REQUIRED_SETTINGS = ["COSMOS_ENDPOINT", "COSMOS_KEY", "CRM_OWNER_EMAIL"];

const clean = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "") || null;

// The calendar day (YYYY-MM-DD) in Minnesota time, `days` after `when`.
function dayAfter(when, days) {
  const d = new Date(when);
  const base = isNaN(d) ? new Date() : d;
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(base);
  const [y, m, dd] = local.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd + days)).toISOString().slice(0, 10);
}

const CONTACT_FORM = {
  tags: ["website lead"],
  summary: (message) => "Website contact form" + (message ? ":\n" + message : ""),
  followUpTitle: "Follow up on website inquiry",
  followUpDays: FOLLOW_UP_DAYS,
};

async function saveLead(fields, store, ownerEmail, now = new Date(), options = {}) {
  const opts = { ...CONTACT_FORM, ...options };
  const owner = ownerEmail.trim().toLowerCase();
  const name = clean(fields.name, 200);
  const email = (clean(fields.email, 320) || "").toLowerCase() || null;
  const phone = clean(fields.phone, 50);
  const company = clean(fields.organization, 200);
  const message = clean(fields.message, 5000);
  const stamp = now.toISOString();

  let contact = email ? (await store.list("contacts", owner, { email }))[0] : null;
  if (contact) {
    // Fill in anything new without overwriting what's already there.
    const next = { ...contact };
    if (phone && !next.phone) next.phone = phone;
    if (company && !next.company) next.company = company;
    for (const tag of opts.tags) {
      if (!(next.tags || []).includes(tag)) next.tags = (next.tags || []).concat(tag);
    }
    if (JSON.stringify(next) !== JSON.stringify(contact)) {
      next.updated_at = stamp;
      contact = await store.put("contacts", next);
    }
  } else {
    contact = await store.put("contacts", {
      id: crypto.randomUUID(), owner_id: owner, name: name || email, company, title: null,
      email, phone, tags: opts.tags.slice(), notes: null, created_at: stamp, updated_at: stamp,
    });
  }

  await store.put("actions", {
    id: crypto.randomUUID(), owner_id: owner, contact_id: contact.id, kind: "email",
    happened_on: dayAfter(now, 0), summary: opts.summary(message),
    created_at: stamp,
  });
  const due = dayAfter(now, opts.followUpDays);
  await store.put("followups", {
    id: crypto.randomUUID(), owner_id: owner, contact_id: contact.id, title: opts.followUpTitle,
    due_on: due, done: false, done_at: null, created_at: stamp,
  });
  return { contact_id: contact.id, due_on: due };
}

module.exports = { saveLead, dayAfter, REQUIRED_SETTINGS };
