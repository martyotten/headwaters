// Tests for the CRM API (api/src/lib/crm-api.js). Run: node --test tests/*.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { handleCrm } = require("../api/src/lib/crm-api.js");
const { memoryStore } = require("../api/src/lib/crm-store.js");

const quiet = { log() {}, error() {} };
const NOW = () => new Date("2026-12-12T03:00:00.000Z"); // Dec 11 in Minnesota
const OWNER = { userId: "u1", userDetails: "Owner@Example.com", identityProvider: "aad", userRoles: ["anonymous", "authenticated", "owner"] };
const STRANGER = { ...OWNER, userId: "u2", userDetails: "someone@example.com", userRoles: ["anonymous", "authenticated"] };

function req(method, collection, id, { body, query = "", who = OWNER } = {}) {
  const headers = { Accept: "application/json" };
  if (who) headers["x-ms-client-principal"] = Buffer.from(JSON.stringify(who)).toString("base64");
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const r = new Request(`https://example.test/api/crm/${collection}${id ? "/" + id : ""}${query}`, {
    method, headers, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  r.params = { collection, ...(id ? { id } : {}) };
  return r;
}

const call = (store, ...args) => handleCrm(req(...args), quiet, { store, now: NOW, env: {} });

test("signed-out callers and accounts without the owner role are refused", async () => {
  const store = memoryStore();
  assert.strictEqual((await call(store, "GET", "contacts", null, { who: null })).status, 401);
  assert.strictEqual((await call(store, "GET", "contacts", null, { who: STRANGER })).status, 403);
  const forged = req("GET", "contacts");
  forged.headers.set("x-ms-client-principal", "not-base64-json");
  assert.strictEqual((await handleCrm(forged, quiet, { store })).status, 401);
});

test("create fills defaults and files the record under the owner's email", async () => {
  const store = memoryStore();
  const res = await call(store, "POST", "contacts", null, { body: { name: "  Dana Lee ", tags: ["a", "a", " b "] } });
  assert.strictEqual(res.status, 201);
  const c = res.jsonBody;
  assert.strictEqual(c.owner_id, "owner@example.com");
  assert.strictEqual(c.name, "Dana Lee");
  assert.deepStrictEqual(c.tags, ["a", "b"]);
  assert.strictEqual(c.created_at, "2026-12-12T03:00:00.000Z");
  assert.strictEqual(c.updated_at, c.created_at);
  const a = (await call(store, "POST", "actions", null, { body: { contact_id: c.id, summary: "Called" } })).jsonBody;
  assert.strictEqual(a.kind, "note");
  assert.strictEqual(a.happened_on, "2026-12-11"); // Minnesota's today
});

test("bad input is refused with reasons, and unknown fields aren't silently dropped", async () => {
  const store = memoryStore();
  const res = await call(store, "POST", "contacts", null, { body: { name: "", owner_id: "someone-else" } });
  assert.strictEqual(res.status, 400);
  assert.ok(res.jsonBody.details.some((d) => /owner_id is not a field/.test(d)));
  assert.ok(res.jsonBody.details.some((d) => /name is required/.test(d)));
  assert.strictEqual((await call(store, "POST", "followups", null, { body: { contact_id: "x", title: "t", due_on: "2026-02-30" } })).status, 400);
  assert.strictEqual((await call(store, "POST", "applications", null, { body: { company: "A", role: "B", posting_url: "javascript:alert(1)" } })).status, 400);
  assert.strictEqual((await call(store, "POST", "contacts", null, { body: "{not json" })).status, 400);
  assert.strictEqual((await call(store, "POST", "secrets", null, { body: {} })).status, 404);
});

test("links must point at the owner's own records", async () => {
  const store = memoryStore({ contacts: [{ id: "theirs", owner_id: "someone@example.com", name: "X" }] });
  const res = await call(store, "POST", "followups", null, { body: { contact_id: "theirs", title: "Sneaky" } });
  assert.strictEqual(res.status, 400);
  assert.match(res.jsonBody.details[0], /contact_id doesn't match/);
});

test("one owner never sees or changes another owner's records", async () => {
  const store = memoryStore({ contacts: [
    { id: "mine", owner_id: "owner@example.com", name: "Mine" },
    { id: "theirs", owner_id: "someone@example.com", name: "Theirs" },
  ] });
  const list = (await call(store, "GET", "contacts")).jsonBody;
  assert.deepStrictEqual(list.map((c) => c.id), ["mine"]);
  assert.strictEqual((await call(store, "GET", "contacts", "theirs")).status, 404);
  assert.strictEqual((await call(store, "PATCH", "contacts", "theirs", { body: { name: "Hacked" } })).status, 404);
  assert.strictEqual((await call(store, "DELETE", "contacts", "theirs")).status, 404);
  assert.strictEqual(store.data.contacts.find((c) => c.id === "theirs").name, "Theirs");
});

test("list filters and update keep the record's identity", async () => {
  const store = memoryStore();
  const c = (await call(store, "POST", "contacts", null, { body: { name: "A" } })).jsonBody;
  const f = (await call(store, "POST", "followups", null, { body: { contact_id: c.id, title: "Call" } })).jsonBody;
  assert.strictEqual(f.done, false);
  assert.strictEqual(f.done_at, null);
  const listed = (await call(store, "GET", "followups", null, { query: `?contact_id=${c.id}&done=false` })).jsonBody;
  assert.deepStrictEqual(listed.map((x) => x.id), [f.id]);
  const done = (await call(store, "PATCH", "followups", f.id, { body: { done: true } })).jsonBody;
  assert.strictEqual(done.done_at, "2026-12-12T03:00:00.000Z");
  assert.strictEqual(done.id, f.id);
  assert.strictEqual(done.title, "Call");
  assert.strictEqual((await call(store, "PATCH", "followups", f.id, { body: { id: "new-id" } })).status, 400);
});

test("deleting a contact removes its follow-ups and actions and unlinks applications", async () => {
  const store = memoryStore();
  const c = (await call(store, "POST", "contacts", null, { body: { name: "A" } })).jsonBody;
  await call(store, "POST", "followups", null, { body: { contact_id: c.id, title: "Call" } });
  await call(store, "POST", "actions", null, { body: { contact_id: c.id, summary: "Met" } });
  const app = (await call(store, "POST", "applications", null, { body: { company: "Acme", role: "PM", contact_id: c.id } })).jsonBody;
  assert.strictEqual((await call(store, "DELETE", "contacts", c.id)).status, 204);
  assert.strictEqual(store.data.followups.length, 0);
  assert.strictEqual(store.data.actions.length, 0);
  assert.strictEqual(store.data.applications.find((a) => a.id === app.id).contact_id, null);
});

test("a resume version in use can't be deleted; an application takes its events with it", async () => {
  const store = memoryStore();
  const r = (await call(store, "POST", "resumes", null, { body: { name: "PM v3" } })).jsonBody;
  const app = (await call(store, "POST", "applications", null, { body: { company: "Acme", role: "PM", resume_id: r.id } })).jsonBody;
  await call(store, "POST", "application_events", null, { body: { application_id: app.id, status: "applied" } });
  assert.strictEqual((await call(store, "DELETE", "resumes", r.id)).status, 409);
  assert.strictEqual((await call(store, "DELETE", "applications", app.id)).status, 204);
  assert.strictEqual(store.data.application_events.length, 0);
  assert.strictEqual((await call(store, "DELETE", "resumes", r.id)).status, 204);
});

test("without database settings the API says it isn't connected", async () => {
  const res = await handleCrm(req("GET", "contacts"), quiet, { env: {} });
  assert.strictEqual(res.status, 503);
});

test("writes must be JSON, so a cross-site form post can't create records", async () => {
  const store = memoryStore();
  const r = req("POST", "contacts", null, { body: '{"name":"pwn","notes":"="}' });
  r.headers.set("content-type", "text/plain");
  const res = await handleCrm(r, quiet, { store, now: NOW });
  assert.strictEqual(res.status, 415);
  assert.deepStrictEqual(store.data, {});
});
