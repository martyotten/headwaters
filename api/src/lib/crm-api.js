// The CRM's API: /api/crm/{collection} and /api/crm/{collection}/{id}.
//
//   GET    /api/crm/contacts                 list (filters: ?contact_id=... etc.)
//   GET    /api/crm/contacts/{id}            one record
//   POST   /api/crm/contacts                 create
//   PATCH  /api/crm/contacts/{id}            change some fields
//   DELETE /api/crm/contacts/{id}            delete (with ON_DELETE rules)
//
// Only the signed-in owner gets in (checked here and in
// staticwebapp.config.json). Every record is stored under the owner's id.
"use strict";

const crypto = require("node:crypto");
const { SCHEMAS, FILTERS, ON_DELETE, validate, ID_RE } = require("./crm-schema.js");
const { requireOwner } = require("./auth.js");
const { cosmosStore } = require("./crm-store.js");

const MAX_BODY_BYTES = 64000;
const TIME_ZONE = "America/Chicago";

const json = (status, body) => ({ status, jsonBody: body, headers: { "Cache-Control": "no-store" } });
const problem = (status, message, details) => json(status, { error: message, ...(details ? { details } : {}) });

function todayIn(tz, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function parseFilters(collection, query) {
  const out = {};
  for (const field of FILTERS[collection] || []) {
    const v = query.get(field);
    if (v === null) continue;
    out[field] = v === "true" ? true : v === "false" ? false : v;
  }
  return out;
}

async function readBody(request) {
  // Only JSON requests: a cross-site HTML form can't send this content type,
  // so another site can't make a signed-in browser write to the CRM.
  if (!(request.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) {
    return { error: problem(415, "Send JSON (Content-Type: application/json).") };
  }
  const text = await request.text();
  if (Buffer.byteLength(text || "") > MAX_BODY_BYTES) return { error: problem(413, "Request too large.") };
  try {
    return { body: JSON.parse(text || "{}") };
  } catch {
    return { error: problem(400, "Body must be JSON.") };
  }
}

// References must point at the owner's own records (like the old RLS checks).
async function checkRefs(store, ownerId, collection, value) {
  const problems = [];
  for (const [name, spec] of Object.entries(SCHEMAS[collection].fields)) {
    if (spec.type !== "ref" || !value[name]) continue;
    if (!(await store.get(spec.collection, ownerId, value[name]))) problems.push(`${name} doesn't match any of your ${spec.collection}`);
  }
  return problems;
}

async function create(store, ownerId, collection, input, now) {
  const { problems, value } = validate(collection, input, { partial: false, today: todayIn(TIME_ZONE, now) });
  if (problems.length) return problem(400, "Please check the details.", problems);
  const refProblems = await checkRefs(store, ownerId, collection, value);
  if (refProblems.length) return problem(400, "Please check the details.", refProblems);
  const stamp = now.toISOString();
  const doc = { id: crypto.randomUUID(), owner_id: ownerId, ...value, created_at: stamp };
  if (SCHEMAS[collection].touch) doc.updated_at = stamp;
  if (collection === "followups") doc.done_at = value.done ? stamp : null;
  return json(201, await store.put(collection, doc));
}

async function update(store, ownerId, collection, id, input, now) {
  const current = await store.get(collection, ownerId, id);
  if (!current) return problem(404, "Not found.");
  const { problems, value } = validate(collection, input, { partial: true, today: todayIn(TIME_ZONE, now) });
  if (problems.length) return problem(400, "Please check the details.", problems);
  const refProblems = await checkRefs(store, ownerId, collection, value);
  if (refProblems.length) return problem(400, "Please check the details.", refProblems);
  const doc = { ...current, ...value, id: current.id, owner_id: ownerId };
  if (SCHEMAS[collection].touch) doc.updated_at = now.toISOString();
  if (collection === "followups" && "done" in value && value.done !== current.done) {
    doc.done_at = value.done ? now.toISOString() : null;
  }
  return json(200, await store.put(collection, doc));
}

async function remove(store, ownerId, collection, id) {
  const current = await store.get(collection, ownerId, id);
  if (!current) return problem(404, "Not found.");
  const rules = ON_DELETE[collection] || [];
  for (const r of rules.filter((x) => x.rule === "restrict")) {
    const using = await store.list(r.collection, ownerId, { [r.field]: id });
    if (using.length) return problem(409, `This is still used by ${using.length} of your ${r.collection}. Retire it instead.`);
  }
  for (const r of rules.filter((x) => x.rule !== "restrict")) {
    for (const child of await store.list(r.collection, ownerId, { [r.field]: id })) {
      if (r.rule === "cascade") await remove(store, ownerId, r.collection, child.id);
      else {
        const cleared = { ...child, [r.field]: null };
        if (SCHEMAS[r.collection].touch) cleared.updated_at = new Date().toISOString();
        await store.put(r.collection, cleared);
      }
    }
  }
  await store.remove(collection, ownerId, id);
  return { status: 204, headers: { "Cache-Control": "no-store" } };
}

async function handleCrm(request, context, deps = {}) {
  const env = deps.env || process.env;
  const now = deps.now ? deps.now() : new Date();
  const log = context || console;

  const who = requireOwner(request);
  if (!who.ownerId) return problem(who.status, who.message);

  const collection = request.params && request.params.collection;
  const id = request.params && request.params.id;
  if (!SCHEMAS[collection]) return problem(404, "Unknown collection.");
  if (id !== undefined && id !== null && id !== "" && !ID_RE.test(id)) return problem(400, "Bad id.");

  let store = deps.store;
  if (!store) {
    if (!env.COSMOS_ENDPOINT || !env.COSMOS_KEY) {
      log.error("CRM: COSMOS_ENDPOINT or COSMOS_KEY missing");
      return problem(503, "The CRM database isn't connected yet.");
    }
    store = cosmosStore(env);
  }

  try {
    const method = request.method.toUpperCase();
    if (method === "GET" && !id) {
      const query = new URL(request.url).searchParams;
      return json(200, await store.list(collection, who.ownerId, parseFilters(collection, query)));
    }
    if (method === "GET") {
      const doc = await store.get(collection, who.ownerId, id);
      return doc ? json(200, doc) : problem(404, "Not found.");
    }
    if (method === "POST" && !id) {
      const { body, error } = await readBody(request);
      return error || (await create(store, who.ownerId, collection, body, now));
    }
    if (method === "PATCH" && id) {
      const { body, error } = await readBody(request);
      return error || (await update(store, who.ownerId, collection, id, body, now));
    }
    if (method === "DELETE" && id) return await remove(store, who.ownerId, collection, id);
    return problem(405, "Method not allowed.");
  } catch (err) {
    log.error("CRM request failed:", err.message);
    return problem(500, "Something went wrong on our side.");
  }
}

module.exports = { handleCrm, todayIn };
