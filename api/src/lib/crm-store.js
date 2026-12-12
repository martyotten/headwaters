// Reads and writes CRM records. Two interchangeable back ends:
//   cosmosStore(env)  the real Azure Cosmos DB, for the functions
//   memoryStore()     an in-memory copy, for the tests
// Every call takes the owner's id, which is also the Cosmos partition key, so
// one owner's queries can never reach another owner's records.
"use strict";

const SYSTEM_FIELDS = ["_rid", "_self", "_etag", "_attachments", "_ts"];

function strip(doc) {
  if (!doc) return doc;
  const out = { ...doc };
  for (const k of SYSTEM_FIELDS) delete out[k];
  return out;
}

let cached = null; // reuse one client per function instance

function cosmosStore(env) {
  const cacheKey = [env.COSMOS_ENDPOINT, env.COSMOS_KEY, env.COSMOS_DATABASE].join("|");
  if (cached && cached.key === cacheKey) return cached.store;
  const { CosmosClient } = require("@azure/cosmos");
  const client = new CosmosClient({ endpoint: env.COSMOS_ENDPOINT, key: env.COSMOS_KEY });
  const db = client.database(env.COSMOS_DATABASE || "crm");
  const container = (name) => db.container(name);

  const store = {
    async list(collection, ownerId, filters = {}) {
      const where = ["c.owner_id = @owner"];
      const parameters = [{ name: "@owner", value: ownerId }];
      Object.entries(filters).forEach(([field, value], i) => {
        // field names come from the schema's FILTERS list, never from the request
        where.push(`c.${field} = @v${i}`);
        parameters.push({ name: `@v${i}`, value });
      });
      const { resources } = await container(collection).items
        .query({ query: `SELECT * FROM c WHERE ${where.join(" AND ")}`, parameters }, { partitionKey: ownerId })
        .fetchAll();
      return resources.map(strip);
    },
    async get(collection, ownerId, id) {
      try {
        const { resource } = await container(collection).item(id, ownerId).read();
        return resource && resource.owner_id === ownerId ? strip(resource) : null;
      } catch (err) {
        if (err.code === 404) return null;
        throw err;
      }
    },
    async put(collection, doc) {
      const { resource } = await container(collection).items.upsert(doc);
      return strip(resource);
    },
    async remove(collection, ownerId, id) {
      try {
        await container(collection).item(id, ownerId).delete();
      } catch (err) {
        if (err.code !== 404) throw err;
      }
    },
  };
  cached = { key: cacheKey, store };
  return store;
}

function memoryStore(seed = {}) {
  const data = {};
  for (const [c, rows] of Object.entries(seed)) data[c] = rows.map((r) => ({ ...r }));
  const rows = (c) => (data[c] = data[c] || []);
  return {
    data,
    async list(c, ownerId, filters = {}) {
      return rows(c).filter((r) => r.owner_id === ownerId && Object.entries(filters).every(([k, v]) => r[k] === v)).map((r) => ({ ...r }));
    },
    async get(c, ownerId, id) {
      const r = rows(c).find((x) => x.id === id && x.owner_id === ownerId);
      return r ? { ...r } : null;
    },
    async put(c, doc) {
      const list = rows(c);
      const i = list.findIndex((x) => x.id === doc.id && x.owner_id === doc.owner_id);
      if (i >= 0) list[i] = { ...doc }; else list.push({ ...doc });
      return { ...doc };
    },
    async remove(c, ownerId, id) {
      data[c] = rows(c).filter((x) => !(x.id === id && x.owner_id === ownerId));
    },
  };
}

module.exports = { cosmosStore, memoryStore, strip };
