// Who is calling? Static Web Apps signs people in itself and passes the
// result to the functions in the x-ms-client-principal header (base64 JSON).
// Outside callers can't forge it: Azure replaces it on every request.
"use strict";

const OWNER_ROLE = "owner";

function principal(request) {
  const raw = request.headers.get("x-ms-client-principal");
  if (!raw) return null;
  try {
    const p = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
    if (!p || !p.userId || !Array.isArray(p.userRoles)) return null;
    return p;
  } catch {
    return null;
  }
}

// Returns { ownerId } for the CRM owner, or { status, message } to refuse.
// The owner's records are keyed by their sign-in email, lowercased.
function requireOwner(request) {
  const p = principal(request);
  if (!p) return { status: 401, message: "Please sign in." };
  if (!p.userRoles.includes(OWNER_ROLE)) return { status: 403, message: "This account can't use the CRM." };
  const ownerId = String(p.userDetails || "").trim().toLowerCase();
  if (!ownerId) return { status: 403, message: "This account has no email address." };
  return { ownerId };
}

module.exports = { principal, requireOwner, OWNER_ROLE };
