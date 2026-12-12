// Saves a website contact-form submission to the CRM in Cosmos DB:
//   - finds the contact by email, or creates one tagged "website lead"
//   - logs the message on the contact's actions log
//   - adds a follow-up due 7 days after the submission (Minnesota time)
// Records go to the CRM owner named by the CRM_OWNER_EMAIL setting.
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

async function saveLead(fields, store, ownerEmail, now = new Date()) {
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
    if (!(next.tags || []).includes("website lead")) next.tags = (next.tags || []).concat("website lead");
    if (JSON.stringify(next) !== JSON.stringify(contact)) {
      next.updated_at = stamp;
      contact = await store.put("contacts", next);
    }
  } else {
    contact = await store.put("contacts", {
      id: crypto.randomUUID(), owner_id: owner, name: name || email, company, title: null,
      email, phone, tags: ["website lead"], notes: null, created_at: stamp, updated_at: stamp,
    });
  }

  await store.put("actions", {
    id: crypto.randomUUID(), owner_id: owner, contact_id: contact.id, kind: "email",
    happened_on: dayAfter(now, 0), summary: "Website contact form" + (message ? ":\n" + message : ""),
    created_at: stamp,
  });
  const due = dayAfter(now, FOLLOW_UP_DAYS);
  await store.put("followups", {
    id: crypto.randomUUID(), owner_id: owner, contact_id: contact.id, title: "Follow up on website inquiry",
    due_on: due, done: false, done_at: null, created_at: stamp,
  });
  return { contact_id: contact.id, due_on: due };
}

module.exports = { saveLead, dayAfter, REQUIRED_SETTINGS };
