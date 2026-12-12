// Tests for the CRM page's API client (crm/db.js), run against the real API
// handler and an in-memory database. Run: node --test tests/*.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { createClient } = require("../crm/db.js");
const { handleCrm } = require("../api/src/lib/crm-api.js");
const { memoryStore } = require("../api/src/lib/crm-store.js");

const OWNER = { userId: "u1", userDetails: "owner@example.com", identityProvider: "aad", userRoles: ["authenticated", "owner"] };

// A fetch that routes /api/crm/... to the handler, like Static Web Apps does.
function client(store, who = OWNER) {
  const signedOut = [];
  const fetch = async (path, opts) => {
    const url = new URL(path, "https://example.test");
    const [, , , collection, id] = url.pathname.split("/");
    const headers = new Headers(opts.headers);
    if (who) headers.set("x-ms-client-principal", Buffer.from(JSON.stringify(who)).toString("base64"));
    const request = new Request(url, { method: opts.method, headers, body: opts.body });
    request.params = { collection: decodeURIComponent(collection), ...(id ? { id: decodeURIComponent(id) } : {}) };
    const out = await handleCrm(request, { log() {}, error() {} }, { store });
    return new Response(out.status === 204 ? null : JSON.stringify(out.jsonBody),
      { status: out.status, headers: { "content-type": "application/json" } });
  };
  return { db: createClient({ fetch, onSignedOut: (s) => signedOut.push(s) }), signedOut };
}

test("insert, select with order and join, update and delete, as the page uses them", async () => {
  const { db } = client(memoryStore());
  const b = (await db.from("contacts").insert({ name: "bea" }).select("id").single()).data;
  const a = (await db.from("contacts").insert({ name: "Al" }).select("id").single()).data;
  const names = (await db.from("contacts").select("*").order("name")).data.map((c) => c.name);
  assert.deepStrictEqual(names, ["Al", "bea"]);

  await db.from("followups").insert({ contact_id: a.id, title: "Later", due_on: "2026-12-20" });
  await db.from("followups").insert({ contact_id: b.id, title: "Undated", due_on: null });
  await db.from("followups").insert({ contact_id: b.id, title: "Soon", due_on: "2026-12-13" });
  const open = (await db.from("followups").select("id,title,due_on,done,contact_id,contacts(name)")
    .eq("done", false).order("due_on", { ascending: true, nullsFirst: false })).data;
  assert.deepStrictEqual(open.map((f) => [f.title, f.contacts.name]), [["Soon", "bea"], ["Later", "Al"], ["Undated", "bea"]]);

  const one = (await db.from("contacts").select("*").eq("id", a.id).maybeSingle()).data;
  assert.strictEqual(one.name, "Al");
  const missing = await db.from("contacts").select("*").eq("id", "nope").maybeSingle();
  assert.strictEqual(missing.error, null);
  assert.strictEqual(missing.data, null);

  const upd = await db.from("contacts").update({ company: "Acme" }).eq("id", a.id);
  assert.strictEqual(upd.error, null);
  const del = await db.from("contacts").delete().eq("id", b.id);
  assert.strictEqual(del.error, null);
  assert.strictEqual((await db.from("followups").select("*")).data.length, 1);
  assert.strictEqual((await db.from("contacts").select("*").limit(1)).data.length, 1);
});

test("errors come back as { error } with the server's reasons", async () => {
  const { db } = client(memoryStore());
  const r = await db.from("contacts").insert({ name: "" });
  assert.strictEqual(r.data, null);
  assert.match(r.error.message, /name is required/);
});

test("a lost sign-in is reported so the page can show the sign-in screen", async () => {
  const { db, signedOut } = client(memoryStore(), null);
  const r = await db.from("contacts").select("*");
  assert.ok(r.error);
  assert.deepStrictEqual(signedOut, [401]);
});

test(".not(field, \"is\", null) keeps only rows with a value", async () => {
  const { db } = client(memoryStore());
  await db.from("applications").insert({ company: "A", role: "PM", next_step: "Call", next_step_on: "2026-12-20" });
  await db.from("applications").insert({ company: "B", role: "PM" });
  const r = await db.from("applications").select("id,company,next_step_on").not("next_step_on", "is", null);
  assert.deepStrictEqual(r.data.map((a) => a.company), ["A"]);
});

test("a platform error page is an error, not a sign-out; a sign-in redirect is a sign-out", async () => {
  const signedOut = [];
  const html = createClient({ fetch: async () => new Response("<html>Bad gateway</html>", { status: 502, headers: { "content-type": "text/html" } }), onSignedOut: (s) => signedOut.push(s) });
  const r1 = await html.from("contacts").select("*");
  assert.match(r1.error.message, /502/);
  assert.deepStrictEqual(signedOut, []);
  const redirect = createClient({ fetch: async () => ({ type: "opaqueredirect", status: 0, headers: new Headers() }), onSignedOut: (s) => signedOut.push(s) });
  const r2 = await redirect.from("contacts").select("*");
  assert.match(r2.error.message, /sign-in has ended/);
  assert.deepStrictEqual(signedOut, [401]);
});
