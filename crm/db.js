// Headwaters CRM: a small client for the CRM API (/api/crm/...).
//
// It speaks the same chained style the page was written against
// (db.from("contacts").select("*").eq("id", id).maybeSingle()), and every
// query resolves to { data, error }. Filtering by id, contact and the like
// happens on the server; ordering, limits and the "contacts(name)" style
// joins happen here, which is fine at a one-person CRM's size.
// Loaded in the page as window.CRM_DB and in Node with require().
(function (root) {
  "use strict";

  // A join named in select(), like "contacts(name)", follows this field.
  const JOIN_KEYS = { contacts: "contact_id", applications: "application_id", resumes: "resume_id" };

  function compare(a, b) {
    if (typeof a === "string" && typeof b === "string") return a.localeCompare(b, undefined, { sensitivity: "base" });
    return a < b ? -1 : a > b ? 1 : 0;
  }

  // Postgres order: ascending puts nulls last, descending puts them first,
  // unless nullsFirst says otherwise.
  function sortRows(rows, orders) {
    return rows.slice().sort((x, y) => {
      for (const [key, asc, nullsFirst] of orders) {
        const a = x[key], b = y[key];
        const an = a === null || a === undefined, bn = b === null || b === undefined;
        if (an || bn) {
          if (an && bn) continue;
          const nf = nullsFirst === undefined ? !asc : nullsFirst;
          return an === nf ? -1 : 1;
        }
        const c = compare(a, b);
        if (c) return asc ? c : -c;
      }
      return 0;
    });
  }

  function createClient(opts) {
    const base = (opts && opts.base) || "/api/crm";
    const fetchImpl = (opts && opts.fetch) || ((...a) => root.fetch(...a));
    const onSignedOut = (opts && opts.onSignedOut) || function () {};

    async function call(method, path, body) {
      let res;
      try {
        res = await fetchImpl(base + path, {
          method,
          credentials: "same-origin",
          redirect: "manual", // a sign-in redirect means the session ended
          headers: Object.assign({ Accept: "application/json" }, body ? { "Content-Type": "application/json" } : {}),
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (err) {
        throw Object.assign(new Error("Couldn't reach the CRM. Check your connection and try again."), { status: 0 });
      }
      if (res.status === 204) return null;
      const type = (res.headers && res.headers.get && res.headers.get("content-type")) || "";
      if (res.type === "opaqueredirect" || res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400)) {
        onSignedOut(res.status || 401);
        throw Object.assign(new Error("Your sign-in has ended. Please sign in again."), { status: res.status || 401 });
      }
      if (!type.includes("application/json")) {
        throw Object.assign(new Error("The CRM didn't answer properly (" + res.status + "). Try again in a moment."), { status: res.status });
      }
      const data = await res.json();
      if (!res.ok) {
        const detail = data && data.details ? " " + data.details.join("; ") : "";
        throw Object.assign(new Error(((data && data.error) || "Request failed") + detail), { status: res.status });
      }
      return data;
    }

    class Query {
      constructor(table) {
        this.table = table;
        this.op = "select";
        this.cols = "*";
        this.filters = [];
        this.notNull = [];
        this.orders = [];
        this.max = null;
        this.mode = null; // "one" | "maybe"
        this.body = null;
      }
      select(cols) { if (this.op === "select") this.cols = cols || "*"; return this; }
      insert(row) { this.op = "insert"; this.body = row; return this; }
      update(patch) { this.op = "update"; this.body = patch; return this; }
      delete() { this.op = "delete"; return this; }
      eq(field, value) { this.filters.push([field, value]); return this; }
      not(field, op, value) {
        if (op !== "is" || value !== null) throw new Error("Only .not(field, \"is\", null) is supported");
        this.notNull.push(field);
        return this;
      }
      order(field, o) { this.orders.push([field, !(o && o.ascending === false), o ? o.nullsFirst : undefined]); return this; }
      limit(n) { this.max = n; return this; }
      single() { this.mode = "one"; return this; }
      maybeSingle() { this.mode = "maybe"; return this; }
      then(resolve, reject) {
        return this.run().then((data) => ({ data, error: null }), (error) => ({ data: null, error })).then(resolve, reject);
      }

      idFilter() {
        const f = this.filters.find(([k]) => k === "id");
        if (!f) throw new Error("Changes need .eq(\"id\", ...)");
        return encodeURIComponent(f[1]);
      }

      async run() {
        const t = "/" + encodeURIComponent(this.table);
        if (this.op === "insert") return call("POST", t, this.body);
        if (this.op === "update") return call("PATCH", t + "/" + this.idFilter(), this.body);
        if (this.op === "delete") { await call("DELETE", t + "/" + this.idFilter()); return null; }

        let rows;
        const id = this.filters.find(([k]) => k === "id");
        if (id) {
          try { rows = [await call("GET", t + "/" + encodeURIComponent(id[1]))]; }
          catch (err) { if (err.status === 404) rows = []; else throw err; }
        } else {
          const q = new URLSearchParams(this.filters.map(([k, v]) => [k, String(v)])).toString();
          rows = await call("GET", t + (q ? "?" + q : ""));
        }
        for (const [k, v] of this.filters) rows = rows.filter((r) => r[k] === v);
        for (const k of this.notNull) rows = rows.filter((r) => r[k] !== null && r[k] !== undefined);
        for (const m of this.cols.matchAll(/(\w+)\(([^)]*)\)/g)) {
          const other = m[1], key = JOIN_KEYS[other];
          if (!key) continue;
          const byId = new Map((await call("GET", "/" + other)).map((r) => [r.id, r]));
          rows = rows.map((r) => Object.assign({}, r, { [other]: byId.get(r[key]) || null }));
        }
        rows = sortRows(rows, this.orders);
        if (this.max !== null) rows = rows.slice(0, this.max);
        if (this.mode === "one") {
          if (rows.length !== 1) throw new Error("Expected one record, found " + rows.length);
          return rows[0];
        }
        if (this.mode === "maybe") return rows[0] || null;
        return rows;
      }
    }

    return { from: (table) => new Query(table) };
  }

  const api = { createClient, sortRows };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CRM_DB = api;
})(typeof window !== "undefined" ? window : globalThis);
