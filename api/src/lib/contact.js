// The website contact form's back end: POST /api/contact.
//
// Accepts the form as URL-encoded fields (a normal form post, or fetch from
// site.js), checks it, and saves the lead to the CRM. Kept free of the Azure
// Functions library so the tests can call it directly.
"use strict";

const { saveLead, REQUIRED_SETTINGS } = require("./crm-leads.js");
const { cosmosStore } = require("./crm-store.js");

const MAX_BODY_BYTES = 20000;
const LIMITS = { name: 200, email: 320, phone: 50, organization: 200, message: 5000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FALLBACK = "Please email marty@headwatersadvisorymn.com instead.";

// Browsers sending fetch() ask for JSON; a plain form post gets a redirect.
function reply(wantsJson, status, message) {
  if (wantsJson) {
    return { status, jsonBody: { ok: status < 300, message } };
  }
  const to = status < 300 ? "/?sent=1#contact" : "/?sent=0#contact";
  return { status: 303, headers: { Location: to } };
}

function parseFields(text, contentType) {
  if ((contentType || "").includes("application/json")) {
    const obj = JSON.parse(text || "{}");
    return obj && typeof obj === "object" ? obj : {};
  }
  return Object.fromEntries(new URLSearchParams(text || ""));
}

// Returns a list of problems, empty when the submission is fine.
function validate(f) {
  const problems = [];
  for (const k of ["name", "email", "message"]) {
    if (typeof f[k] !== "string" || !f[k].trim()) problems.push(`${k} is required`);
  }
  for (const [k, max] of Object.entries(LIMITS)) {
    if (typeof f[k] === "string" && f[k].length > max) problems.push(`${k} is too long`);
  }
  if (typeof f.email === "string" && f.email.trim() && !EMAIL_RE.test(f.email.trim())) {
    problems.push("email doesn't look right");
  }
  return problems;
}

async function handleContact(request, context, deps = {}) {
  const env = deps.env || process.env;
  const log = context || console;
  const wantsJson = (request.headers.get("accept") || "").includes("application/json");

  const text = await request.text();
  if (Buffer.byteLength(text || "") > MAX_BODY_BYTES) {
    return reply(wantsJson, 413, "That message is too long. " + FALLBACK);
  }
  let fields;
  try {
    fields = parseFields(text, request.headers.get("content-type"));
  } catch {
    return reply(wantsJson, 400, "We couldn't read that form. " + FALLBACK);
  }

  // The hidden "bot-field" is invisible to people; bots fill it in. Pretend
  // it worked so they don't retry, and save nothing.
  if (typeof fields["bot-field"] === "string" && fields["bot-field"].trim()) {
    return reply(wantsJson, 200, "Thanks, your message is on its way.");
  }

  const problems = validate(fields);
  if (problems.length) {
    return reply(wantsJson, 400, "Please check the form: " + problems.join(", ") + ".");
  }

  const missing = deps.store ? (env.CRM_OWNER_EMAIL ? [] : ["CRM_OWNER_EMAIL"]) : REQUIRED_SETTINGS.filter((k) => !env[k]);
  if (missing.length) {
    log.error("Contact form: CRM settings missing:", missing.join(", "));
    return reply(wantsJson, 503, "The form isn't connected yet. " + FALLBACK);
  }

  try {
    const store = deps.store || cosmosStore(env);
    const result = await saveLead(fields, store, env.CRM_OWNER_EMAIL, deps.now ? deps.now() : new Date());
    log.log("Contact form saved to CRM", JSON.stringify(result));
    return reply(wantsJson, 200, "Thanks, your message is on its way. We'll reply within two business days.");
  } catch (err) {
    log.error("Contact form: CRM save failed:", err.message);
    return reply(wantsJson, 502, "Sorry, something went wrong sending your message. " + FALLBACK);
  }
}

module.exports = { handleContact, validate, parseFields };
