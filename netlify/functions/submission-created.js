// Runs automatically after each verified (non-spam) Netlify form submission.
// For the website's "contact" form it saves the person to the private CRM:
//   - finds the contact by email, or creates one tagged "website lead"
//   - logs the message on the contact's actions log
//   - adds a follow-up due 7 days after the submission
//
// Netlify signs the events it sends to this function, so outside requests
// can't trigger it. It needs three environment variables, set in Netlify
// (never in this repo):
//   SUPABASE_URL          https://<project>.supabase.co
//   SUPABASE_SECRET_KEY   the project's Secret key (sb_secret_...)
//   CRM_OWNER_ID          the CRM owner's user id (Supabase > Authentication > Users)
"use strict";

const { saveToCrm, dayAfter } = require("../../api/src/lib/crm-supabase.js");

const FORM_NAME = "contact";

async function handler(event, _context, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetch || fetch;
  let payload;
  try {
    payload = JSON.parse(event.body || "{}").payload || {};
  } catch (e) {
    return { statusCode: 400, body: "bad payload" };
  }
  if (payload.form_name !== FORM_NAME) return { statusCode: 200, body: "ignored" };

  const missing = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "CRM_OWNER_ID"].filter((k) => !env[k]);
  if (missing.length) {
    console.error("CRM sync skipped; missing environment variables:", missing.join(", "));
    return { statusCode: 200, body: "crm not configured" };
  }
  try {
    const result = await saveToCrm(payload, env, fetchImpl);
    console.log("CRM sync ok", JSON.stringify(result));
    return { statusCode: 200, body: "ok" };
  } catch (err) {
    // The submission is still safe in Netlify Forms; log so it can be re-entered by hand.
    console.error("CRM sync failed:", err.message);
    return { statusCode: 500, body: "crm sync failed" };
  }
}

module.exports = { handler, dayAfter, saveToCrm };
