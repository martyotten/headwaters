// Tests for the Azure contact-form function. Run: node --test tests/*.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { handleContact } = require("../api/src/lib/contact.js");

const ENV = {
  SUPABASE_URL: "https://abc.supabase.co",
  SUPABASE_SECRET_KEY: "sb_secret_test",
  CRM_OWNER_ID: "11111111-1111-1111-1111-111111111111",
};
const quiet = { log() {}, error() {} };

function fakeSupabase({ fail = false } = {}) {
  const calls = [];
  const fetch = async (url, opts) => {
    const u = new URL(url);
    calls.push({ method: opts.method, table: u.pathname.replace("/rest/v1/", ""), body: opts.body && JSON.parse(opts.body) });
    if (fail) return { ok: false, status: 500, text: async () => "boom" };
    const out = opts.method === "POST" ? [{ id: "new-id" }] : [];
    return { ok: true, status: 200, text: async () => JSON.stringify(out) };
  };
  return { calls, fetch };
}

const good = { name: "Dana Lee", email: "dana@example.com", phone: "", organization: "Acme", message: "Need help with AI", "bot-field": "" };

function post(fields, { json = true, body } = {}) {
  return new Request("https://example.test/api/contact", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: json ? "application/json" : "text/html" },
    body: body !== undefined ? body : new URLSearchParams(fields).toString(),
  });
}

test("a good submission is saved: contact, action and follow-up", async () => {
  const sb = fakeSupabase();
  const res = await handleContact(post(good), quiet, { env: ENV, fetch: sb.fetch });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.jsonBody.ok, true);
  assert.deepStrictEqual(sb.calls.map((c) => `${c.method} ${c.table}`),
    ["GET contacts", "POST contacts", "POST actions", "POST followups"]);
  assert.strictEqual(sb.calls[1].body.email, "dana@example.com");
  assert.strictEqual(sb.calls[1].body.company, "Acme");
});

test("a plain form post (no JavaScript) is redirected back to the page", async () => {
  const sb = fakeSupabase();
  const res = await handleContact(post(good, { json: false }), quiet, { env: ENV, fetch: sb.fetch });
  assert.strictEqual(res.status, 303);
  assert.strictEqual(res.headers.Location, "/?sent=1#contact");
});

test("the honeypot field makes it look sent but saves nothing", async () => {
  const sb = fakeSupabase();
  const res = await handleContact(post({ ...good, "bot-field": "http://spam" }), quiet, { env: ENV, fetch: sb.fetch });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(sb.calls.length, 0);
});

test("missing or bad fields are refused", async () => {
  for (const bad of [{ ...good, name: " " }, { ...good, email: "not-an-email" }, { ...good, message: "" }, { ...good, name: "x".repeat(201) }]) {
    const sb = fakeSupabase();
    const res = await handleContact(post(bad), quiet, { env: ENV, fetch: sb.fetch });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(sb.calls.length, 0);
  }
});

test("an oversized body is refused before parsing", async () => {
  const res = await handleContact(post(null, { body: "message=" + "a".repeat(25000) }), quiet, { env: ENV, fetch: fakeSupabase().fetch });
  assert.strictEqual(res.status, 413);
});

test("without CRM settings it says so and points to email", async () => {
  const res = await handleContact(post(good), quiet, { env: {}, fetch: fakeSupabase().fetch });
  assert.strictEqual(res.status, 503);
  assert.match(res.jsonBody.message, /marty@headwatersadvisorymn\.com/);
});

test("a CRM failure tells the visitor to email instead", async () => {
  const res = await handleContact(post(good), quiet, { env: ENV, fetch: fakeSupabase({ fail: true }).fetch });
  assert.strictEqual(res.status, 502);
  assert.strictEqual(res.jsonBody.ok, false);
  assert.match(res.jsonBody.message, /email/);
});
