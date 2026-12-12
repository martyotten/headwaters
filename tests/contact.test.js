// Tests for the Azure contact-form function. Run: node --test tests/*.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { handleContact } = require("../api/src/lib/contact.js");
const { memoryStore } = require("../api/src/lib/crm-store.js");

const OWNER = "owner@example.com";
const ENV = { CRM_OWNER_EMAIL: "Owner@Example.com" };
const NOW = () => new Date("2026-11-28T03:30:00.000Z"); // Nov 27, 9:30 pm in Minnesota
const quiet = { log() {}, error() {} };

const good = { name: " Dana Lee ", email: "Dana@Example.com", phone: "612-555-0100", organization: "Acme", message: "Need help with AI", "bot-field": "" };

function post(fields, { json = true, body } = {}) {
  return new Request("https://example.test/api/contact", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: json ? "application/json" : "text/html" },
    body: body !== undefined ? body : new URLSearchParams(fields).toString(),
  });
}

test("a new lead creates a contact, logs the message and adds a 7-day follow-up", async () => {
  const store = memoryStore();
  const res = await handleContact(post(good), quiet, { env: ENV, store, now: NOW });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.jsonBody.ok, true);
  const [c] = store.data.contacts;
  assert.strictEqual(c.owner_id, OWNER);
  assert.strictEqual(c.name, "Dana Lee");
  assert.strictEqual(c.email, "dana@example.com");
  assert.strictEqual(c.company, "Acme");
  assert.deepStrictEqual(c.tags, ["website lead"]);
  const [a] = store.data.actions;
  assert.strictEqual(a.contact_id, c.id);
  assert.strictEqual(a.happened_on, "2026-11-27"); // Minnesota date, not UTC
  assert.match(a.summary, /Need help with AI/);
  const [f] = store.data.followups;
  assert.strictEqual(f.due_on, "2026-12-04");
  assert.strictEqual(f.done, false);
});

test("a returning lead is matched by email and only gaps are filled", async () => {
  const store = memoryStore({ contacts: [{ id: "c1", owner_id: OWNER, name: "Dana", email: "dana@example.com", phone: "111", company: null, tags: ["client"] }] });
  await handleContact(post(good), quiet, { env: ENV, store, now: NOW });
  assert.strictEqual(store.data.contacts.length, 1);
  const c = store.data.contacts[0];
  assert.strictEqual(c.phone, "111");
  assert.strictEqual(c.company, "Acme");
  assert.deepStrictEqual(c.tags, ["client", "website lead"]);
  assert.strictEqual(store.data.actions[0].contact_id, "c1");
});

test("a plain form post (no JavaScript) is redirected back to the page", async () => {
  const res = await handleContact(post(good, { json: false }), quiet, { env: ENV, store: memoryStore(), now: NOW });
  assert.strictEqual(res.status, 303);
  assert.strictEqual(res.headers.Location, "/?sent=1#contact");
});

test("the honeypot field makes it look sent but saves nothing", async () => {
  const store = memoryStore();
  const res = await handleContact(post({ ...good, "bot-field": "http://spam" }), quiet, { env: ENV, store });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(store.data, {});
});

test("missing or bad fields are refused", async () => {
  for (const bad of [{ ...good, name: " " }, { ...good, email: "not-an-email" }, { ...good, message: "" }, { ...good, name: "x".repeat(201) }]) {
    const store = memoryStore();
    const res = await handleContact(post(bad), quiet, { env: ENV, store });
    assert.strictEqual(res.status, 400);
    assert.deepStrictEqual(store.data, {});
  }
});

test("an oversized body is refused before parsing", async () => {
  const res = await handleContact(post(null, { body: "message=" + "a".repeat(25000) }), quiet, { env: ENV, store: memoryStore() });
  assert.strictEqual(res.status, 413);
});

test("without database settings it says so and points to email", async () => {
  const res = await handleContact(post(good), quiet, { env: {} });
  assert.strictEqual(res.status, 503);
  assert.match(res.jsonBody.message, /marty@headwatersadvisorymn\.com/);
});

test("a database failure tells the visitor to email instead", async () => {
  const broken = { list: async () => { throw new Error("down"); }, put: async () => { throw new Error("down"); } };
  const res = await handleContact(post(good), quiet, { env: ENV, store: broken });
  assert.strictEqual(res.status, 502);
  assert.strictEqual(res.jsonBody.ok, false);
  assert.match(res.jsonBody.message, /email/);
});
