// Tests for the AI readiness assessment: the shared scoring model and the
// POST /api/assessment function. Run: node --test tests/*.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const model = require("../api/src/lib/assessment-model.js");
const { handleAssessment } = require("../api/src/lib/assessment.js");
const { handleContact } = require("../api/src/lib/contact.js");
const { memoryStore } = require("../api/src/lib/crm-store.js");

const OWNER = "owner@example.com";
const ENV = { CRM_OWNER_EMAIL: "Owner@Example.com" };
const NOW = () => new Date("2026-11-28T03:30:00.000Z"); // Nov 27, 9:30 pm in Minnesota
const quiet = { log() {}, error() {} };

// Every question answered with the same option index.
function allAnswers(value) {
  return Object.fromEntries(model.QUESTIONS.map((q) => [q.id, value]));
}

function post(body, raw) {
  return new Request("https://example.test/api/assessment", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: raw !== undefined ? raw : JSON.stringify(body),
  });
}

const good = { name: " Dana Lee ", email: "Dana@Example.com", organization: "Acme", answers: allAnswers(1), "bot-field": "" };

// ---- The model ----

test("the model has five areas, three questions each, four options each", () => {
  assert.strictEqual(model.AREAS.length, 5);
  assert.strictEqual(model.QUESTIONS.length, 15);
  for (const area of model.AREAS) {
    assert.strictEqual(model.QUESTIONS.filter((q) => q.area === area.id).length, 3, area.id);
    for (const level of model.LEVELS) {
      const steps = area.steps[level.id];
      assert.ok(steps.length >= 2 && steps.length <= 3, `${area.id}/${level.id} needs 2-3 next steps`);
    }
  }
  for (const q of model.QUESTIONS) assert.strictEqual(q.options.length, 4, q.id);
  assert.strictEqual(new Set(model.QUESTIONS.map((q) => q.id)).size, 15, "question ids are unique");
});

test("all lowest answers score 0 and Exploring; all highest score 100 and Ready", () => {
  const low = model.score(allAnswers(0));
  assert.strictEqual(low.overall.score, 0);
  assert.strictEqual(low.overall.level.id, "exploring");
  const high = model.score(allAnswers(3));
  assert.strictEqual(high.overall.score, 100);
  assert.strictEqual(high.overall.level.id, "ready");
  assert.ok(high.areas.every((a) => a.score === 100 && a.level.id === "ready"));
});

test("level boundaries: under 40 Exploring, 40 to 69 Emerging, 70 and up Ready", () => {
  assert.strictEqual(model.levelFor(39).id, "exploring");
  assert.strictEqual(model.levelFor(40).id, "emerging");
  assert.strictEqual(model.levelFor(69).id, "emerging");
  assert.strictEqual(model.levelFor(70).id, "ready");
});

test("an area's score is its share of the points available, rounded", () => {
  const answers = allAnswers(3);
  const dataQs = model.QUESTIONS.filter((q) => q.area === "data");
  answers[dataQs[0].id] = 0; // 6 of 9 points
  const result = model.score(answers);
  assert.strictEqual(result.areas.find((a) => a.id === "data").score, 67);
  assert.strictEqual(result.overall.score, 93); // 42 of 45
});

test("priorities come from the weakest areas first", () => {
  const answers = allAnswers(3);
  for (const q of model.QUESTIONS.filter((q) => q.area === "governance")) answers[q.id] = 0;
  const result = model.score(answers);
  assert.strictEqual(result.priorities.length, 3);
  assert.strictEqual(result.priorities[0].area.id, "governance");
});

test("validateAnswers accepts a full set and rejects gaps, extras and bad values", () => {
  assert.deepStrictEqual(model.validateAnswers(allAnswers(2)), []);
  const missing = allAnswers(2);
  delete missing[model.QUESTIONS[0].id];
  assert.notDeepStrictEqual(model.validateAnswers(missing), []);
  assert.notDeepStrictEqual(model.validateAnswers({ ...allAnswers(2), extra: 1 }), []);
  assert.notDeepStrictEqual(model.validateAnswers({ ...allAnswers(2), [model.QUESTIONS[0].id]: 4 }), []);
  assert.notDeepStrictEqual(model.validateAnswers({ ...allAnswers(2), [model.QUESTIONS[0].id]: "1" }), []);
  assert.notDeepStrictEqual(model.validateAnswers(null), []);
  assert.notDeepStrictEqual(model.validateAnswers([]), []);
});

test("the page loads the same model file the function uses", () => {
  const root = path.join(__dirname, "..");
  const served = fs.readFileSync(path.join(root, "assessment-model.js"), "utf8");
  const api = fs.readFileSync(path.join(root, "api/src/lib/assessment-model.js"), "utf8");
  assert.strictEqual(served, api);
});

// ---- The function ----

test("a submission saves a contact tagged as an assessment lead with the results", async () => {
  const store = memoryStore();
  const res = await handleAssessment(post(good), quiet, { env: ENV, store, now: NOW });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.jsonBody.ok, true);
  const [c] = store.data.contacts;
  assert.strictEqual(c.owner_id, OWNER);
  assert.strictEqual(c.name, "Dana Lee");
  assert.strictEqual(c.email, "dana@example.com");
  assert.strictEqual(c.company, "Acme");
  assert.deepStrictEqual(c.tags, ["website lead", "AI assessment"]);
  const [a] = store.data.actions;
  assert.strictEqual(a.contact_id, c.id);
  assert.strictEqual(a.happened_on, "2026-11-27");
  assert.match(a.summary, /^AI readiness assessment: 33\/100 \(Exploring\)/);
  assert.match(a.summary, /Data: 33/);
  const [f] = store.data.followups;
  assert.strictEqual(f.title, "Follow up on AI readiness assessment");
  assert.strictEqual(f.due_on, "2026-11-30"); // 3 days, Minnesota time
});

test("the server scores the answers itself and ignores any score sent with them", async () => {
  const store = memoryStore();
  await handleAssessment(post({ ...good, answers: allAnswers(3), score: 5, level: "Exploring" }), quiet, { env: ENV, store, now: NOW });
  assert.match(store.data.actions[0].summary, /^AI readiness assessment: 100\/100 \(Ready\)/);
});

test("a returning contact is matched by email and gains the assessment tag", async () => {
  const store = memoryStore({ contacts: [{ id: "c1", owner_id: OWNER, name: "Dana", email: "dana@example.com", phone: "111", company: null, tags: ["client"] }] });
  await handleAssessment(post(good), quiet, { env: ENV, store, now: NOW });
  assert.strictEqual(store.data.contacts.length, 1);
  assert.deepStrictEqual(store.data.contacts[0].tags, ["client", "website lead", "AI assessment"]);
  assert.strictEqual(store.data.actions[0].contact_id, "c1");
});

test("bad submissions are refused and save nothing", async () => {
  const noAnswers = { ...good, answers: { [model.QUESTIONS[0].id]: 1 } };
  for (const bad of [{ ...good, email: "nope" }, { ...good, name: "" }, { ...good, name: "x".repeat(201) }, noAnswers, { ...good, answers: "1,2,3" }]) {
    const store = memoryStore();
    const res = await handleAssessment(post(bad), quiet, { env: ENV, store, now: NOW });
    assert.strictEqual(res.status, 400, JSON.stringify(bad).slice(0, 80));
    assert.deepStrictEqual(store.data, {});
  }
});

test("unreadable JSON, non-object bodies and oversized bodies are refused", async () => {
  assert.strictEqual((await handleAssessment(post(null, "{not json"), quiet, { env: ENV, store: memoryStore() })).status, 400);
  assert.strictEqual((await handleAssessment(post(null, "[]"), quiet, { env: ENV, store: memoryStore() })).status, 400);
  assert.strictEqual((await handleAssessment(post(null, "null"), quiet, { env: ENV, store: memoryStore() })).status, 400);
  assert.strictEqual((await handleAssessment(post(null, "x".repeat(25000)), quiet, { env: ENV, store: memoryStore() })).status, 413);
});

test("the honeypot field makes it look sent but saves nothing", async () => {
  const store = memoryStore();
  const res = await handleAssessment(post({ ...good, "bot-field": "spam" }), quiet, { env: ENV, store });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(store.data, {});
});

test("without database settings, or when the database fails, it points to email", async () => {
  const off = await handleAssessment(post(good), quiet, { env: {} });
  assert.strictEqual(off.status, 503);
  assert.match(off.jsonBody.message, /marty@headwatersadvisorymn\.com/);
  const broken = { list: async () => { throw new Error("down"); }, put: async () => { throw new Error("down"); } };
  const down = await handleAssessment(post(good), quiet, { env: ENV, store: broken });
  assert.strictEqual(down.status, 502);
  assert.strictEqual(down.jsonBody.ok, false);
});

test("the contact form still saves leads exactly as before", async () => {
  const store = memoryStore();
  const body = new URLSearchParams({ name: "Dana", email: "dana@example.com", message: "Hi", "bot-field": "" }).toString();
  const req = new Request("https://example.test/api/contact", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body });
  await handleContact(req, quiet, { env: ENV, store, now: NOW });
  assert.deepStrictEqual(store.data.contacts[0].tags, ["website lead"]);
  assert.strictEqual(store.data.actions[0].summary, "Website contact form:\nHi");
  assert.strictEqual(store.data.followups[0].title, "Follow up on website inquiry");
  assert.strictEqual(store.data.followups[0].due_on, "2026-12-04");
});
