// The AI readiness assessment's back end: POST /api/assessment.
//
// The page scores the assessment in the browser and shows the results without
// sending anything. Only when a visitor asks for the full report does it post
// their name, email, organization and answers here as JSON. This function
// checks them, scores the answers again with the same model, and saves the
// visitor to the CRM as a lead with the results on their actions log.
// Kept free of the Azure Functions library so the tests can call it directly.
"use strict";

const model = require("./assessment-model.js");
const { saveLead, REQUIRED_SETTINGS } = require("./crm-leads.js");
const { cosmosStore } = require("./crm-store.js");

const MAX_BODY_BYTES = 20000;
const LIMITS = { name: 200, email: 320, organization: 200 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FALLBACK = "Please email marty@headwatersadvisorymn.com instead.";
const FOLLOW_UP_DAYS = 3;

const reply = (status, message) => ({ status, jsonBody: { ok: status < 300, message } });

// Returns a list of problems, empty when the submission is fine.
function validate(f) {
  const problems = [];
  for (const k of ["name", "email"]) {
    if (typeof f[k] !== "string" || !f[k].trim()) problems.push(`${k} is required`);
  }
  for (const [k, max] of Object.entries(LIMITS)) {
    if (f[k] !== undefined && typeof f[k] !== "string") problems.push(`${k} must be text`);
    else if (typeof f[k] === "string" && f[k].length > max) problems.push(`${k} is too long`);
  }
  if (typeof f.email === "string" && f.email.trim() && !EMAIL_RE.test(f.email.trim())) {
    problems.push("email doesn't look right");
  }
  if (model.validateAnswers(f.answers).length) problems.push("please answer every question");
  return problems;
}

// The text logged on the contact's record in the CRM.
function summarize(answers) {
  const r = model.score(answers);
  const lines = [`AI readiness assessment: ${r.overall.score}/100 (${r.overall.level.name})`];
  for (const a of r.areas) lines.push(`${a.name}: ${a.score} (${a.level.name})`);
  lines.push("", "Answers:");
  for (const q of model.QUESTIONS) lines.push(`- ${q.text} ${q.options[answers[q.id]]}`);
  return lines.join("\n");
}

async function handleAssessment(request, context, deps = {}) {
  const env = deps.env || process.env;
  const log = context || console;

  const text = await request.text();
  if (Buffer.byteLength(text || "") > MAX_BODY_BYTES) {
    return reply(413, "That request is too large. " + FALLBACK);
  }
  let fields;
  try {
    fields = JSON.parse(text || "{}");
  } catch {
    fields = null;
  }
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) {
    return reply(400, "We couldn't read that request. " + FALLBACK);
  }

  // Hidden from people; bots fill it in. Pretend it worked and save nothing.
  if (typeof fields["bot-field"] === "string" && fields["bot-field"].trim()) {
    return reply(200, "Thanks. Your full report is below.");
  }

  const problems = validate(fields);
  if (problems.length) return reply(400, "Please check the form: " + problems.join(", ") + ".");

  const missing = deps.store ? (env.CRM_OWNER_EMAIL ? [] : ["CRM_OWNER_EMAIL"]) : REQUIRED_SETTINGS.filter((k) => !env[k]);
  if (missing.length) {
    log.error("Assessment: CRM settings missing:", missing.join(", "));
    return reply(503, "This form isn't connected yet. " + FALLBACK);
  }

  try {
    const store = deps.store || cosmosStore(env);
    const summary = summarize(fields.answers);
    const lead = { name: fields.name, email: fields.email, organization: fields.organization };
    const result = await saveLead(lead, store, env.CRM_OWNER_EMAIL, deps.now ? deps.now() : new Date(), {
      tags: ["website lead", "AI assessment"],
      summary: () => summary,
      followUpTitle: "Follow up on AI readiness assessment",
      followUpDays: FOLLOW_UP_DAYS,
    });
    log.log("Assessment saved to CRM", JSON.stringify(result));
    return reply(200, "Thanks. Your full report is below, and Marty will be in touch within a few business days.");
  } catch (err) {
    log.error("Assessment: CRM save failed:", err.message);
    return reply(502, "Sorry, something went wrong saving your details. " + FALLBACK);
  }
}

module.exports = { handleAssessment, validate, summarize };
