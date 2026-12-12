// Copies every CRM record from Supabase into Cosmos DB. Run it through
// scripts/azure/07-copy-from-supabase.sh, which supplies the settings below.
//
//   SUPABASE_URL, SUPABASE_SECRET_KEY   where to read from (read-only here)
//   COSMOS_ENDPOINT, COSMOS_KEY         where to write to
//   CRM_OWNER_EMAIL                     the owner every record is filed under
//
// Records keep their ids, so links between them (a follow-up's contact_id,
// an application's resume_id...) still match. Writes are upserts, so running
// it twice is safe. With --dry-run it only reads and counts.
"use strict";

const path = require("node:path");
const { CosmosClient } = require(path.join(__dirname, "../../api/node_modules/@azure/cosmos"));

const TABLES = ["contacts", "followups", "actions", "resumes", "applications", "application_events"];
const dryRun = process.argv.includes("--dry-run");

function need(name) {
  const v = process.env[name];
  if (!v) { console.error(`Missing ${name}`); process.exit(2); }
  return v;
}

const PAGE = 500; // Supabase returns at most 1,000 rows per request, so read in pages

async function readTable(url, key, table) {
  const headers = { apikey: key, Accept: "application/json", Prefer: "count=exact" };
  if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key; // legacy service_role JWT
  const all = [];
  let total = null;
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/${table}?select=*&order=id&limit=${PAGE}&offset=${offset}`, { headers });
    if (res.status === 404) return null; // table never created (e.g. job tracker not set up)
    const text = await res.text();
    if (!res.ok) throw new Error(`Reading ${table} failed: ${res.status} ${text.slice(0, 200)}`);
    const page = JSON.parse(text);
    const range = res.headers.get("content-range"); // e.g. "0-499/1234"
    if (range && range.includes("/")) total = Number(range.split("/")[1]);
    all.push(...page);
    if (page.length < PAGE) break;
  }
  if (total !== null && !isNaN(total) && all.length !== total) {
    throw new Error(`Read ${all.length} of ${total} ${table}; nothing copied. Try again.`);
  }
  return all;
}

async function main() {
  const supaUrl = need("SUPABASE_URL");
  const supaKey = need("SUPABASE_SECRET_KEY");
  const owner = need("CRM_OWNER_EMAIL").trim().toLowerCase();

  const rows = {};
  const owners = new Set();
  for (const t of TABLES) {
    rows[t] = await readTable(supaUrl, supaKey, t);
    for (const r of rows[t] || []) owners.add(r.owner_id);
    console.log(`Supabase ${t}: ${rows[t] === null ? "no such table" : rows[t].length + " records"}`);
  }
  if (owners.size > 1) {
    console.error(`Found records for ${owners.size} different Supabase users; this script expects one owner. Nothing copied.`);
    process.exit(1);
  }
  if (dryRun) { console.log("Dry run: nothing written."); return; }

  const db = new CosmosClient({ endpoint: need("COSMOS_ENDPOINT"), key: need("COSMOS_KEY") }).database("crm");
  for (const t of TABLES) {
    const list = rows[t] || [];
    const container = db.container(t);
    for (const r of list) {
      const doc = { ...r, id: String(r.id), owner_id: owner };
      if (t === "contacts" && !Array.isArray(doc.tags)) doc.tags = [];
      if (t === "contacts" && typeof doc.email === "string") doc.email = doc.email.trim().toLowerCase() || null;
      await container.items.upsert(doc);
    }
    const { resources } = await container.items
      .query({ query: "SELECT VALUE COUNT(1) FROM c WHERE c.owner_id = @o", parameters: [{ name: "@o", value: owner }] }, { partitionKey: owner })
      .fetchAll();
    const inCosmos = resources[0];
    const okMark = inCosmos >= list.length ? "ok" : "MISSING RECORDS";
    console.log(`Cosmos ${t}: copied ${list.length}, now holds ${inCosmos} (${okMark})`);
    if (inCosmos < list.length) process.exitCode = 1;
  }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
