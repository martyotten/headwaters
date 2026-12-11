// Headwaters CRM: contacts, follow-ups, an actions log and a job search
// tracker (applications and resume versions), for one owner.
//
// All data lives in Supabase. Row-level security (supabase/setup.sql) makes
// the database return only the signed-in owner's rows. Everything shown on
// the page is inserted as text (never as HTML), so stored notes can't run
// code in the page.
(function () {
  "use strict";

  const cfg = window.CRM_CONFIG || {};
  const J = window.CRM_JOBS;
  const app = document.getElementById("app");
  const nav = document.getElementById("nav");
  let db = null;
  let session = null;
  let flash = null; // {text, err} shown once on the next render

  // ---- small helpers ------------------------------------------------------

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, "");
      else el.setAttribute(k, String(v));
    }
    append(el, kids);
    return el;
  }

  function append(el, kids) {
    for (const kid of kids) {
      if (kid === null || kid === undefined || kid === false) continue;
      if (Array.isArray(kid)) append(el, kid);
      else el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
  }

  function show(...kids) {
    app.replaceChildren();
    if (flash) {
      app.append(h("p", { class: flash.err ? "msg err" : "msg", role: "status" }, flash.text));
      flash = null;
    }
    append(app, kids);
  }

  function go(hash, message) {
    if (message) flash = { text: message };
    if (location.hash === hash) render();
    else location.hash = hash;
  }

  function fail(err) {
    console.error(err);
    show(h("p", { class: "msg err" }, "Something went wrong: " + (err && err.message ? err.message : err)),
         h("p", {}, h("a", { href: "#/" }, "Back to Today")));
  }

  // Throw on a Supabase error so callers can use try/catch.
  function ok(result) {
    if (result.error) throw result.error;
    return result.data;
  }

  function isoDay(d) {
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function today() { return isoDay(new Date()); }
  function addDays(n) { const d = new Date(); d.setDate(d.getDate() + n); return isoDay(d); }

  function niceDate(day) {
    if (!day) return "";
    const [y, m, d] = day.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    const sameYear = y === new Date().getFullYear();
    return date.toLocaleDateString(undefined,
      sameYear ? { weekday: "short", month: "short", day: "numeric" }
               : { month: "short", day: "numeric", year: "numeric" });
  }

  function dueLabel(day) {
    if (!day) return h("span", { class: "due" }, "No date");
    const t = today();
    if (day < t) return h("span", { class: "due over" }, "Overdue · " + niceDate(day));
    if (day === t) return h("span", { class: "due over" }, "Today");
    if (day === addDays(1)) return h("span", { class: "due" }, "Tomorrow");
    return h("span", { class: "due" }, niceDate(day));
  }

  function formData(form) {
    const out = {};
    for (const [k, v] of new FormData(form).entries()) out[k] = typeof v === "string" ? v.trim() : v;
    return out;
  }

  function busy(form, on) {
    for (const b of form.querySelectorAll("button")) b.disabled = on;
  }

  function field(label, input) {
    return h("div", {}, h("label", { for: input.id }, label), input);
  }

  function options(list, selected, blank) {
    return [blank !== undefined ? h("option", { value: "" }, blank) : null]
      .concat(list.map((o) => h("option", { value: o.value, selected: o.value === selected }, o.label)));
  }

  // Only ever link to web addresses the owner typed, never javascript: etc.
  function safeUrl(u) {
    return u && /^https?:\/\//i.test(u) ? u : null;
  }
  function extLink(u, text) {
    const href = safeUrl(u);
    return href ? h("a", { href, target: "_blank", rel: "noopener noreferrer" }, text || u) : null;
  }

  function statusPill(status) {
    return h("span", { class: "status s-" + status }, J.statusLabel(status));
  }

  function download(csv, filename) {
    const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
    const a = h("a", { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // The job search tables were added after the CRM first went live. Until the
  // owner runs the updated setup.sql, Supabase reports them as missing.
  function missingTable(err) {
    return !!err && (err.code === "PGRST205" || err.code === "42P01" ||
      /could not find the table|relation .* does not exist/i.test(err.message || ""));
  }
  // For pages that only show job data on the side (Today, a contact).
  async function optional(query) {
    const r = await query;
    if (r.error && missingTable(r.error)) return [];
    return ok(r);
  }

  // ---- data ---------------------------------------------------------------

  const api = {
    contacts: () => db.from("contacts").select("*").order("name"),
    contact: (id) => db.from("contacts").select("*").eq("id", id).maybeSingle(),
    openFollowups: () => db.from("followups")
      .select("id,title,due_on,done,contact_id,contacts(name)")
      .eq("done", false).order("due_on", { ascending: true, nullsFirst: false }),
    contactFollowups: (id) => db.from("followups").select("*").eq("contact_id", id)
      .order("done").order("due_on", { ascending: true, nullsFirst: false }),
    recentActions: () => db.from("actions")
      .select("id,kind,happened_on,summary,contact_id,contacts(name)")
      .order("happened_on", { ascending: false }).order("created_at", { ascending: false }).limit(10),
    contactActions: (id) => db.from("actions").select("*").eq("contact_id", id)
      .order("happened_on", { ascending: false }).order("created_at", { ascending: false }),
    contactNames: () => db.from("contacts").select("id,name").order("name"),
    resumes: () => db.from("resumes").select("*").order("retired").order("name"),
    resume: (id) => db.from("resumes").select("*").eq("id", id).maybeSingle(),
    applications: () => db.from("applications").select("*").order("applied_on", { ascending: false }),
    application: (id) => db.from("applications").select("*").eq("id", id).maybeSingle(),
    statusEvents: () => db.from("application_events").select("application_id,status"),
    appEvents: (id) => db.from("application_events").select("*").eq("application_id", id)
      .order("changed_on").order("created_at"),
    jobSteps: () => db.from("applications").select("id,company,role,status,next_step,next_step_on")
      .not("next_step_on", "is", null),
    contactApplications: (id) => db.from("applications").select("id,company,role,status,applied_on")
      .eq("contact_id", id).order("applied_on", { ascending: false }),
  };

  async function setDone(f, done) {
    ok(await db.from("followups")
      .update({ done, done_at: done ? new Date().toISOString() : null }).eq("id", f.id));
  }

  // ---- views --------------------------------------------------------------

  function notConfigured() {
    nav.hidden = true;
    show(h("div", { class: "card signin" },
      h("h1", {}, "Almost ready"),
      h("p", {}, "This CRM isn't connected to its database yet. Add the Supabase project URL and publishable key to crm/config.js.")));
  }

  function signInView(note) {
    nav.hidden = true;
    const email = h("input", { id: "email", name: "email", type: "email", required: true, autocomplete: "email" });
    const form = h("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        busy(form, true);
        const { error } = await db.auth.signInWithOtp({
          email: email.value.trim(),
          options: { shouldCreateUser: false, emailRedirectTo: location.origin + "/crm/" },
        });
        busy(form, false);
        if (!error) {
          flash = { text: "Sign-in link sent to " + email.value.trim() + ". Check your inbox (and spam), then open it on this device." };
        } else if (error.status === 429 || /rate limit/i.test(error.message || "")) {
          flash = { text: "Too many sign-in emails were requested recently, so Supabase is holding off. Wait a few minutes and try again, or use the most recent link you received.", err: true };
        } else if (error.code === "otp_disabled" || /signups not allowed/i.test(error.message || "")) {
          flash = { text: "That email doesn't have access. Check it matches the user you added in Supabase.", err: true };
        } else {
          flash = { text: "Couldn't send the link: " + (error.message || "unknown error") + (error.status ? " (" + error.status + ")" : ""), err: true };
        }
        signInView();
      },
    }, field("Email", email), h("p", {}, h("button", { class: "btn", type: "submit" }, "Email me a sign-in link")));
    show(h("div", { class: "card signin" },
      h("h1", {}, "Sign in"),
      note ? h("p", { class: "msg err" }, note) : null,
      h("p", { class: "muted small" }, "This area is private. You'll get a one-time link by email."),
      form));
  }

  function followupItem(f, opts) {
    const box = h("input", {
      type: "checkbox", checked: f.done, "aria-label": "Mark done: " + f.title,
      onchange: async () => {
        box.disabled = true;
        try { await setDone(f, box.checked); render(); } catch (err) { fail(err); }
      },
    });
    const contactName = f.contacts && f.contacts.name;
    return h("li", { class: f.done ? "done" : "" },
      box,
      h("div", { class: "grow" },
        h("div", { class: "title" }, f.title),
        opts.showContact && contactName
          ? h("div", { class: "small" }, h("a", { href: "#/contact/" + f.contact_id }, contactName))
          : null),
      f.done ? h("span", { class: "due" }, "Done") : dueLabel(f.due_on),
      opts.onDelete ? h("button", { type: "button", class: "link danger small", onclick: () => opts.onDelete(f) }, "Delete") : null);
  }

  function actionItem(a, opts) {
    const contactName = a.contacts && a.contacts.name;
    return h("li", {},
      h("div", { class: "grow" },
        h("div", { class: "row" },
          h("span", { class: "kind" }, a.kind),
          h("span", { class: "due" }, niceDate(a.happened_on)),
          opts.showContact && contactName ? h("a", { class: "small", href: "#/contact/" + a.contact_id }, contactName) : null),
        h("div", { class: "notes" }, a.summary)),
      opts.onDelete ? h("button", { type: "button", class: "link danger small", onclick: () => opts.onDelete(a) }, "Delete") : null);
  }

  // A job application's next step, shown on Today beside follow-ups.
  function jobStepItem(s) {
    const btn = h("button", {
      type: "button", class: "link small", "aria-label": "Done: " + s.title,
      onclick: async () => {
        btn.disabled = true;
        try { ok(await db.from("applications").update({ next_step: null, next_step_on: null }).eq("id", s.id)); render(); }
        catch (err) { fail(err); }
      },
    }, "Done");
    return h("li", {},
      h("span", { class: "kind job" }, "Job"),
      h("div", { class: "grow" },
        h("div", { class: "title" }, s.title),
        h("div", { class: "small" }, h("a", { href: "#/job/" + s.id }, s.company + " · " + s.role))),
      h("div", { class: "side" }, dueLabel(s.due_on), btn));
  }

  async function todayView() {
    const [open, recent, steps] = await Promise.all([
      api.openFollowups().then(ok), api.recentActions().then(ok), optional(api.jobSteps()),
    ]);
    const t = today(), week = addDays(7);
    const jobs = J.jobNextSteps(steps).map((s) => ({ job: s, due_on: s.due_on }));
    const byDue = (a, b) => (a.due_on < b.due_on ? -1 : a.due_on > b.due_on ? 1 : 0);
    const overdue = open.filter((f) => f.due_on && f.due_on < t)
      .concat(jobs.filter((j) => j.due_on < t)).sort(byDue);
    const soon = open.filter((f) => f.due_on && f.due_on >= t && f.due_on <= week)
      .concat(jobs.filter((j) => j.due_on >= t && j.due_on <= week)).sort(byDue);
    const later = open.filter((f) => !f.due_on || f.due_on > week);

    const list = (items, empty) => items.length
      ? h("ul", { class: "items" }, items.map((f) => f.job ? jobStepItem(f.job) : followupItem(f, { showContact: true })))
      : h("p", { class: "muted" }, empty);

    show(
      h("h1", {}, "Today"),
      overdue.length ? [h("h2", {}, "Overdue (" + overdue.length + ")"), h("div", { class: "card" }, list(overdue))] : null,
      h("h2", {}, "Due in the next 7 days"),
      h("div", { class: "card" }, list(soon, "Nothing due this week.")),
      later.length ? [h("h2", {}, "Later or no date"), h("div", { class: "card" }, list(later))] : null,
      h("h2", {}, "Recent activity"),
      h("div", { class: "card" }, recent.length
        ? h("ul", { class: "items" }, recent.map((a) => actionItem(a, { showContact: true })))
        : h("p", { class: "muted" }, "No activity logged yet. Open a contact to log a call, email or meeting.")));
  }

  async function contactsView() {
    const [contacts, open] = await Promise.all([api.contacts(), api.openFollowups()]).then((r) => r.map(ok));
    const nextDue = {};
    for (const f of open) {
      if (f.due_on && (!nextDue[f.contact_id] || f.due_on < nextDue[f.contact_id])) nextDue[f.contact_id] = f.due_on;
    }
    const listEl = h("div", {});
    const search = h("input", { id: "search", type: "search", placeholder: "Search name, company, email or tag", autocomplete: "off", "aria-label": "Search contacts" });

    function draw() {
      const q = search.value.trim().toLowerCase();
      const hits = contacts.filter((c) => !q || [c.name, c.company, c.title, c.email, c.phone, (c.tags || []).join(" ")]
        .some((v) => v && v.toLowerCase().includes(q)));
      listEl.replaceChildren(hits.length
        ? h("div", { class: "card" }, h("ul", { class: "items" }, hits.map((c) => h("li", {},
            h("a", { class: "contact grow", href: "#/contact/" + c.id },
              h("div", { class: "name" }, c.name),
              h("div", { class: "small muted" }, [c.title, c.company].filter(Boolean).join(", ")),
              (c.tags || []).length ? h("div", {}, c.tags.map((t) => h("span", { class: "tag" }, t))) : null),
            nextDue[c.id] ? dueLabel(nextDue[c.id]) : null))))
        : h("p", { class: "muted" }, contacts.length ? "No contacts match." : "No contacts yet."));
    }
    search.addEventListener("input", draw);
    draw();

    show(
      h("div", { class: "row spread" },
        h("h1", {}, "Contacts (" + contacts.length + ")"),
        h("div", { class: "row" },
          contacts.length ? h("button", { type: "button", class: "btn ghost", onclick: () => exportCsv(contacts) }, "Export CSV") : null,
          h("a", { class: "btn", href: "#/new" }, "+ Contact"))),
      h("p", {}, search),
      listEl);
    if (window.matchMedia("(min-width: 700px)").matches) search.focus();
  }

  function exportCsv(contacts) {
    const cols = ["name", "company", "title", "email", "phone", "tags", "notes", "created_at"];
    download(J.toCsv(cols, contacts.map((c) => cols.map((k) => c[k]))), "headwaters-contacts-" + today() + ".csv");
  }

  async function contactView(id) {
    const [c, followups, actions, jobs] = await Promise.all([
      api.contact(id).then(ok), api.contactFollowups(id).then(ok), api.contactActions(id).then(ok),
      optional(api.contactApplications(id)),
    ]);
    if (!c) { flash = { text: "That contact wasn't found.", err: true }; return go("#/contacts"); }

    const fuTitle = h("input", { id: "fu-title", name: "title", required: true, placeholder: "e.g. Send proposal" });
    const fuDue = h("input", { id: "fu-due", name: "due_on", type: "date", value: addDays(7) });
    const fuForm = h("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        const d = formData(fuForm);
        busy(fuForm, true);
        try { ok(await db.from("followups").insert({ contact_id: id, title: d.title, due_on: d.due_on || null })); render(); }
        catch (err) { fail(err); }
      },
    }, h("div", { class: "row" },
      h("div", { class: "grow" }, field("New follow-up", fuTitle)),
      h("div", {}, field("Due", fuDue))),
      h("p", {}, h("button", { class: "btn", type: "submit" }, "Add follow-up")));

    const acKind = h("select", { id: "ac-kind", name: "kind" },
      ["call", "email", "meeting", "note", "other"].map((k) => h("option", { value: k }, k[0].toUpperCase() + k.slice(1))));
    const acDay = h("input", { id: "ac-day", name: "happened_on", type: "date", value: today(), required: true });
    const acSummary = h("textarea", { id: "ac-summary", name: "summary", required: true, placeholder: "What happened, what was agreed" });
    const acForm = h("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        const d = formData(acForm);
        busy(acForm, true);
        try { ok(await db.from("actions").insert({ contact_id: id, kind: d.kind, happened_on: d.happened_on, summary: d.summary })); render(); }
        catch (err) { fail(err); }
      },
    }, h("div", { class: "grid2" }, field("Type", acKind), field("Date", acDay)),
      field("Summary", acSummary),
      h("p", {}, h("button", { class: "btn", type: "submit" }, "Log action")));

    const remove = (table, what) => async (row) => {
      if (!confirm("Delete this " + what + "?")) return;
      try { ok(await db.from(table).delete().eq("id", row.id)); render(); } catch (err) { fail(err); }
    };

    const detail = [];
    if (c.email) detail.push(h("div", {}, h("a", { href: "mailto:" + c.email }, c.email)));
    if (c.phone) detail.push(h("div", {}, h("a", { href: "tel:" + c.phone.replace(/[^\d+]/g, "") }, c.phone)));

    show(
      h("p", { class: "small" }, h("a", { href: "#/contacts" }, "← All contacts")),
      h("div", { class: "card" },
        h("div", { class: "row spread" },
          h("div", { class: "grow" },
            h("h1", {}, c.name),
            [c.title, c.company].some(Boolean) ? h("div", { class: "muted" }, [c.title, c.company].filter(Boolean).join(", ")) : null),
          h("div", { class: "row" },
            h("a", { class: "btn ghost", href: "#/contact/" + id + "/edit" }, "Edit"))),
        detail.length ? h("div", { class: "small" }, detail) : null,
        (c.tags || []).length ? h("div", {}, c.tags.map((t) => h("span", { class: "tag" }, t))) : null,
        c.notes ? h("p", { class: "notes" }, c.notes) : null),

      h("h2", {}, "Follow-ups"),
      h("div", { class: "card" },
        followups.length ? h("ul", { class: "items" }, followups.map((f) => followupItem(f, { onDelete: remove("followups", "follow-up") }))) : h("p", { class: "muted" }, "No follow-ups yet."),
        fuForm),

      jobs.length ? [
        h("h2", {}, "Job applications"),
        h("div", { class: "card" }, h("ul", { class: "items" }, jobs.map((a) => h("li", {},
          h("a", { class: "grow", href: "#/job/" + a.id }, a.company + " · " + a.role),
          statusPill(a.status)))))] : null,

      h("h2", {}, "Actions log"),
      h("div", { class: "card" },
        acForm,
        actions.length ? h("ul", { class: "items" }, actions.map((a) => actionItem(a, { onDelete: remove("actions", "action") }))) : h("p", { class: "muted" }, "Nothing logged yet.")));
  }

  async function editView(id) {
    const c = id ? ok(await api.contact(id)) : {};
    if (id && !c) return go("#/contacts");
    const input = (name, label, attrs) => field(label, h("input", Object.assign({ id: "c-" + name, name, value: c[name] || "" }, attrs)));
    const notes = h("textarea", { id: "c-notes", name: "notes" });
    notes.value = c.notes || "";

    const form = h("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        const d = formData(form);
        const row = {
          name: d.name,
          company: d.company || null,
          title: d.title || null,
          email: d.email || null,
          phone: d.phone || null,
          tags: d.tags ? Array.from(new Set(d.tags.split(",").map((t) => t.trim()).filter(Boolean))) : [],
          notes: d.notes || null,
        };
        busy(form, true);
        try {
          const saved = ok(id
            ? await db.from("contacts").update(row).eq("id", id).select("id").single()
            : await db.from("contacts").insert(row).select("id").single());
          go("#/contact/" + saved.id, id ? "Saved." : "Contact added.");
        } catch (err) { busy(form, false); fail(err); }
      },
    },
      input("name", "Name *", { required: true, autocomplete: "off" }),
      h("div", { class: "grid2" },
        input("company", "Company", { autocomplete: "off" }),
        input("title", "Role / title", { autocomplete: "off" }),
        input("email", "Email", { type: "email", autocomplete: "off" }),
        input("phone", "Phone", { type: "tel", autocomplete: "off" })),
      input("tags", "Tags (comma separated)", { value: (c.tags || []).join(", "), placeholder: "e.g. prospect, healthcare", autocomplete: "off" }),
      field("Notes", notes),
      h("p", { class: "row" },
        h("button", { class: "btn", type: "submit" }, id ? "Save" : "Add contact"),
        h("a", { class: "btn ghost", href: id ? "#/contact/" + id : "#/contacts" }, "Cancel")));

    const del = id ? h("p", {}, h("button", {
      type: "button", class: "btn danger",
      onclick: async () => {
        if (!confirm("Delete " + c.name + " and all their follow-ups and actions? This can't be undone.")) return;
        try { ok(await db.from("contacts").delete().eq("id", id)); go("#/contacts", "Contact deleted."); } catch (err) { fail(err); }
      },
    }, "Delete contact")) : null;

    show(h("h1", {}, id ? "Edit " + c.name : "New contact"), h("div", { class: "card" }, form), del);
    document.getElementById("c-name").focus();
  }

  // ---- job search ---------------------------------------------------------

  function setupNeeded() {
    show(h("h1", {}, "Jobs"),
      h("div", { class: "card" },
        h("h2", {}, "One setup step first"),
        h("p", {}, "The job search tables aren't in your database yet. In Supabase, open SQL Editor, click New query, paste in all of the latest supabase/setup.sql from the site's repository, and click Run. Your contacts aren't touched."),
        h("p", {}, h("button", { type: "button", class: "btn ghost", onclick: () => render() }, "I've run it, try again"))));
  }

  // Run a job view; show the setup step instead of an error if tables are missing.
  async function jobPage(view) {
    try { await view(); } catch (err) { if (missingTable(err)) setupNeeded(); else throw err; }
  }

  function jobRow(a, resumeName) {
    return h("li", {},
      h("a", { class: "contact grow", href: "#/job/" + a.id },
        h("div", { class: "name" }, a.company + " · " + a.role),
        h("div", { class: "small muted" },
          ["Applied " + niceDate(a.applied_on), resumeName, a.location].filter(Boolean).join(" · "))),
      h("div", { class: "side" },
        statusPill(a.status),
        J.isOpen(a.status) && a.next_step && a.next_step_on
          ? h("span", { class: "small muted" }, "Next step: ", dueLabel(a.next_step_on)) : null));
  }

  function summaryCard(rows) {
    if (!rows.length) return null;
    return [h("h2", {}, "Responses by resume version"),
      h("div", { class: "card" },
        h("table", { class: "summary" },
          h("thead", {}, h("tr", {},
            h("th", { scope: "col" }, "Version"), h("th", { scope: "col" }, "Sent"), h("th", { scope: "col" }, "Responses"))),
          h("tbody", {}, rows.map((r) => h("tr", {},
            h("th", { scope: "row" }, r.name, r.retired ? h("span", { class: "tag" }, "retired") : null),
            h("td", {}, String(r.sent)),
            h("td", {}, r.responses + " (" + r.rate + "%)"))))),
        h("p", { class: "small muted" }, "A response is any application that reached Screening, Interviewing or Offer, even if it later closed."))];
  }

  async function jobsView() {
    const [apps, events, resumes, contacts] = await Promise.all(
      [api.applications(), api.statusEvents(), api.resumes(), api.contactNames()]).then((r) => r.map(ok));
    const resumeName = (id) => { const r = id && resumes.find((x) => x.id === id); return r ? r.name : ""; };

    const search = h("input", { id: "job-search", type: "search", placeholder: "Search company, role, location, source or notes", autocomplete: "off", "aria-label": "Search applications" });
    const filter = h("select", { id: "job-status", "aria-label": "Filter by status" }, options(J.STATUSES, "", "All statuses"));
    const listEl = h("div", {});

    function draw() {
      const { open, closed } = J.filterApps(apps, search.value, filter.value);
      const ul = (items) => h("ul", { class: "items" }, items.map((a) => jobRow(a, resumeName(a.resume_id))));
      listEl.replaceChildren(
        open.length ? h("div", { class: "card" }, ul(open))
          : h("p", { class: "muted" }, apps.length ? "No open applications match." : "No applications yet. Log your first one with + Application."),
        closed.length ? h("details", { class: "closed" },
          h("summary", {}, "Closed (" + closed.length + ")"),
          h("div", { class: "card" }, ul(closed))) : null);
    }
    search.addEventListener("input", draw);
    filter.addEventListener("change", draw);
    draw();

    show(
      h("div", { class: "row spread" },
        h("h1", {}, "Jobs (" + apps.length + ")"),
        h("div", { class: "row" },
          h("a", { class: "btn ghost", href: "#/resumes" }, "Resume versions"),
          apps.length ? h("button", { type: "button", class: "btn ghost",
            onclick: () => download(J.applicationsCsv(apps, resumes, contacts), "headwaters-applications-" + today() + ".csv") }, "Export CSV") : null,
          h("a", { class: "btn", href: "#/jobs/new" }, "+ Application"))),
      summaryCard(J.resumeSummary(apps, events, resumes)),
      h("h2", {}, "Applications"),
      h("div", { class: "row filters" }, h("div", { class: "grow" }, search), h("div", {}, filter)),
      listEl);
  }

  async function jobEditView(id) {
    const [a, resumes, contacts] = await Promise.all(
      [id ? api.application(id) : Promise.resolve({ data: {} }), api.resumes(), api.contactNames()]).then((r) => r.map(ok));
    if (id && !a) { flash = { text: "That application wasn't found.", err: true }; return go("#/jobs"); }

    const input = (name, label, attrs) => field(label, h("input", Object.assign({ id: "j-" + name, name, value: a[name] || "", autocomplete: "off" }, attrs)));
    const select = (name, label, list, blank) => field(label, h("select", { id: "j-" + name, name }, options(list, a[name] || "", blank)));
    const usable = resumes.filter((r) => !r.retired || r.id === a.resume_id)
      .map((r) => ({ value: r.id, label: r.name + (r.retired ? " (retired)" : "") }));
    const notes = h("textarea", { id: "j-notes", name: "notes" });
    notes.value = a.notes || "";
    const cover = h("input", { id: "j-cover", name: "cover_letter", type: "checkbox", checked: !!a.cover_letter });

    const form = h("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        const d = formData(form);
        const row = {
          company: d.company, role: d.role,
          posting_url: d.posting_url || null,
          applied_on: d.applied_on || today(),
          resume_id: d.resume_id || null,
          source: d.source || null,
          salary: d.salary || null,
          location: d.location || null,
          work_mode: d.work_mode || null,
          cover_letter: d.cover_letter === "on",
          contact_id: d.contact_id || null,
          next_step: d.next_step || null,
          next_step_on: d.next_step ? (d.next_step_on || null) : null,
          notes: d.notes || null,
        };
        busy(form, true);
        try {
          if (id) {
            ok(await db.from("applications").update(row).eq("id", id));
            return go("#/job/" + id, "Saved.");
          }
          const saved = ok(await db.from("applications").insert(Object.assign(row, { status: "applied" })).select("id").single());
          ok(await db.from("application_events").insert({ application_id: saved.id, status: "applied", changed_on: row.applied_on }));
          go("#/job/" + saved.id, "Application logged.");
        } catch (err) { busy(form, false); fail(err); }
      },
    },
      h("div", { class: "grid2" },
        input("company", "Company *", { required: true }),
        input("role", "Role *", { required: true }),
        input("applied_on", "Date applied", { type: "date", value: a.applied_on || today() }),
        input("posting_url", "Link to posting", { type: "url", placeholder: "https://" })),
      h("div", { class: "grid2" },
        h("div", {},
          select("resume_id", "Resume version", usable, usable.length ? "Not recorded" : "No versions yet"),
          h("p", { class: "small hint" }, h("a", { href: "#/resumes" }, resumes.length ? "Manage resume versions" : "Add a resume version"))),
        select("source", "Where you found it", J.SOURCES, "Not recorded")),
      h("div", { class: "grid2" },
        input("location", "Location", { placeholder: "e.g. Minneapolis" }),
        select("work_mode", "Work mode", J.WORK_MODES, "Not recorded"),
        input("salary", "Salary range", { placeholder: "e.g. $95–110k" }),
        select("contact_id", "Contact (recruiter or hiring manager)", contacts.map((c) => ({ value: c.id, label: c.name })), "None")),
      h("div", { class: "check" }, cover, h("label", { for: "j-cover" }, "Sent a cover letter")),
      h("div", { class: "grid2" },
        input("next_step", "Next step", { placeholder: "e.g. Follow up with recruiter" }),
        input("next_step_on", "Next step date", { type: "date" })),
      field("Notes", notes),
      h("p", { class: "row" },
        h("button", { class: "btn", type: "submit" }, id ? "Save" : "Log application"),
        h("a", { class: "btn ghost", href: id ? "#/job/" + id : "#/jobs" }, "Cancel")));

    show(h("h1", {}, id ? "Edit application" : "New application"), h("div", { class: "card" }, form));
    document.getElementById("j-company").focus();
  }

  async function jobView(id) {
    const [a, events] = await Promise.all([api.application(id), api.appEvents(id)]).then((r) => r.map(ok));
    if (!a) { flash = { text: "That application wasn't found.", err: true }; return go("#/jobs"); }
    const [resume, contact] = await Promise.all([
      a.resume_id ? api.resume(a.resume_id).then(ok) : null,
      a.contact_id ? api.contact(a.contact_id).then(ok) : null,
    ]);

    const facts = [
      ["Applied", niceDate(a.applied_on)],
      ["Resume", resume ? [resume.name, resume.link_url ? " · " : null, extLink(resume.link_url, "open file")] : "Not recorded"],
      ["Found on", J.sourceLabel(a.source) || null],
      ["Location", Array.from(new Set([a.location, J.workModeLabel(a.work_mode)].filter(Boolean))).join(" · ") || null],
      ["Salary", a.salary],
      ["Cover letter", a.cover_letter ? "Sent" : "Not sent"],
      ["Posting", extLink(a.posting_url, "View posting")],
      ["Contact", contact ? h("a", { href: "#/contact/" + contact.id }, contact.name) : null],
    ].filter(([, v]) => v);

    // Move to another status, with the date it happened.
    // Offer the stage after the current one first; closed ones can reopen.
    const idx = J.STATUSES.findIndex((s) => s.value === a.status);
    const nextStage = J.isOpen(a.status) && idx < 3 ? J.STATUSES[idx + 1].value : "";
    const moveTo = h("select", { id: "mv-status", name: "status" },
      options(J.STATUSES.filter((s) => s.value !== a.status), nextStage));
    const moveOn = h("input", { id: "mv-day", name: "changed_on", type: "date", value: today(), required: true });
    const moveForm = h("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        const d = formData(moveForm);
        busy(moveForm, true);
        try {
          ok(await db.from("application_events").insert({ application_id: id, status: d.status, changed_on: d.changed_on }));
          ok(await db.from("applications").update({ status: d.status }).eq("id", id));
          go("#/job/" + id, "Moved to " + J.statusLabel(d.status) + ".");
        } catch (err) { fail(err); }
      },
    }, h("div", { class: "row end" },
      h("div", { class: "grow" }, field("Move to", moveTo)),
      h("div", {}, field("On", moveOn)),
      h("div", {}, h("button", { class: "btn", type: "submit" }, "Update status"))));

    const stepText = h("input", { id: "ns-text", name: "next_step", required: true, value: a.next_step || "", placeholder: "e.g. Follow up with recruiter" });
    const stepDay = h("input", { id: "ns-day", name: "next_step_on", type: "date", value: a.next_step_on || addDays(7) });
    const stepForm = h("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        const d = formData(stepForm);
        busy(stepForm, true);
        try { ok(await db.from("applications").update({ next_step: d.next_step, next_step_on: d.next_step_on || null }).eq("id", id)); render(); }
        catch (err) { fail(err); }
      },
    }, h("div", { class: "row end" },
      h("div", { class: "grow" }, field(a.next_step ? "Change next step" : "Next step", stepText)),
      h("div", {}, field("By", stepDay)),
      h("div", {}, h("button", { class: "btn ghost", type: "submit" }, "Save"))));
    const stepDone = async () => {
      try { ok(await db.from("applications").update({ next_step: null, next_step_on: null }).eq("id", id)); render(); }
      catch (err) { fail(err); }
    };

    show(
      h("p", { class: "small" }, h("a", { href: "#/jobs" }, "← All jobs")),
      h("div", { class: "card" },
        h("div", { class: "row spread" },
          h("div", { class: "grow" },
            h("h1", {}, a.role),
            h("div", { class: "muted" }, a.company)),
          h("div", { class: "row" },
            statusPill(a.status),
            h("a", { class: "btn ghost", href: "#/job/" + id + "/edit" }, "Edit"))),
        h("dl", { class: "facts" }, facts.map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
        a.notes ? h("p", { class: "notes" }, a.notes) : null),

      h("h2", {}, "Next step"),
      h("div", { class: "card" },
        a.next_step ? h("ul", { class: "items" }, h("li", {},
          h("div", { class: "grow title" }, a.next_step),
          J.isOpen(a.status) ? dueLabel(a.next_step_on) : h("span", { class: "due" }, a.next_step_on ? niceDate(a.next_step_on) : ""),
          h("button", { type: "button", class: "link small", onclick: stepDone }, "Done"))) : h("p", { class: "muted" }, "No next step set."),
        stepForm),

      h("h2", {}, "Status history"),
      h("div", { class: "card" },
        events.length ? h("ol", { class: "timeline" }, events.map((ev) => h("li", {},
          statusPill(ev.status), h("span", { class: "due" }, niceDate(ev.changed_on)))))
          : h("p", { class: "muted" }, "No history recorded."),
        moveForm),

      h("p", {}, h("button", {
        type: "button", class: "btn danger",
        onclick: async () => {
          if (!confirm("Delete the " + a.role + " application at " + a.company + " and its history? This can't be undone.")) return;
          try { ok(await db.from("applications").delete().eq("id", id)); go("#/jobs", "Application deleted."); } catch (err) { fail(err); }
        },
      }, "Delete application")));
  }

  async function resumesView(editId) {
    const [resumes, apps] = await Promise.all([api.resumes(), db.from("applications").select("resume_id")]).then((r) => r.map(ok));
    const uses = {};
    for (const a of apps) if (a.resume_id) uses[a.resume_id] = (uses[a.resume_id] || 0) + 1;
    const editing = editId ? resumes.find((r) => r.id === editId) : null;
    if (editId && !editing) return go("#/resumes");
    const r0 = editing || {};

    const update = async (r, patch) => {
      try { ok(await db.from("resumes").update(patch).eq("id", r.id)); render(); } catch (err) { fail(err); }
    };

    const name = h("input", { id: "rv-name", name: "name", required: true, value: r0.name || "", autocomplete: "off", placeholder: "e.g. PM v3, healthcare focus" });
    const link = h("input", { id: "rv-link", name: "link_url", type: "url", value: r0.link_url || "", autocomplete: "off", placeholder: "https://drive.google.com/…" });
    const notes = h("textarea", { id: "rv-notes", name: "notes", placeholder: "What's different about this version" });
    notes.value = r0.notes || "";
    const form = h("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        const d = formData(form);
        const row = { name: d.name, link_url: d.link_url || null, notes: d.notes || null };
        busy(form, true);
        try {
          ok(editing ? await db.from("resumes").update(row).eq("id", editing.id) : await db.from("resumes").insert(row));
          go("#/resumes", editing ? "Saved." : "Resume version added.");
        } catch (err) { busy(form, false); fail(err); }
      },
    },
      field("Name *", name),
      field("Link to the file (optional)", link),
      field("What's different", notes),
      h("p", { class: "small muted" }, "The CRM doesn't store resume files. Keep them in Google Drive, Dropbox or similar and paste a link."),
      h("p", { class: "row" },
        h("button", { class: "btn", type: "submit" }, editing ? "Save" : "Add version"),
        editing ? h("a", { class: "btn ghost", href: "#/resumes" }, "Cancel") : null));

    const item = (r) => h("li", { class: r.retired ? "retired" : "" },
      h("div", { class: "grow" },
        h("div", { class: "name" }, r.name, r.retired ? h("span", { class: "tag" }, "retired") : null),
        h("div", { class: "small muted" }, (uses[r.id] || 0) + (uses[r.id] === 1 ? " application" : " applications")),
        r.notes ? h("div", { class: "notes small" }, r.notes) : null,
        r.link_url ? h("div", { class: "small" }, extLink(r.link_url, "Open file")) : null),
      h("div", { class: "side" },
        h("a", { class: "small", href: "#/resume/" + r.id + "/edit" }, "Edit"),
        h("button", { type: "button", class: "link small", onclick: () => update(r, { retired: !r.retired }) }, r.retired ? "Restore" : "Retire"),
        uses[r.id] ? null : h("button", {
          type: "button", class: "link danger small",
          onclick: async () => {
            if (!confirm("Delete the resume version “" + r.name + "”?")) return;
            try { ok(await db.from("resumes").delete().eq("id", r.id)); render(); } catch (err) { fail(err); }
          },
        }, "Delete")));

    show(
      h("p", { class: "small" }, h("a", { href: "#/jobs" }, "← All jobs")),
      h("h1", {}, "Resume versions"),
      h("div", { class: "card" }, resumes.length ? h("ul", { class: "items" }, resumes.map(item))
        : h("p", { class: "muted" }, "No resume versions yet. Add one below, then pick it when you log an application.")),
      h("p", { class: "small muted" }, "Retired versions stay on the applications that used them but aren't offered for new ones. A version can be deleted only if no application used it."),
      h("h2", {}, editing ? "Edit " + editing.name : "Add a version"),
      h("div", { class: "card" }, form));
    if (editing) name.focus();
  }

  // ---- routing ------------------------------------------------------------

  async function render() {
    if (!session) return signInView();
    nav.hidden = false;
    const parts = location.hash.replace(/^#\/?/, "").split("/");
    try {
      if (parts[0] === "contacts") await contactsView();
      else if (parts[0] === "new") await editView(null);
      else if (parts[0] === "contact" && parts[1] && parts[2] === "edit") await editView(parts[1]);
      else if (parts[0] === "contact" && parts[1]) await contactView(parts[1]);
      else if (parts[0] === "jobs" && parts[1] === "new") await jobPage(() => jobEditView(null));
      else if (parts[0] === "jobs") await jobPage(jobsView);
      else if (parts[0] === "job" && parts[1] && parts[2] === "edit") await jobPage(() => jobEditView(parts[1]));
      else if (parts[0] === "job" && parts[1]) await jobPage(() => jobView(parts[1]));
      else if (parts[0] === "resumes") await jobPage(() => resumesView(null));
      else if (parts[0] === "resume" && parts[1] && parts[2] === "edit") await jobPage(() => resumesView(parts[1]));
      else await todayView();
    } catch (err) { fail(err); }
    window.scrollTo(0, 0);
  }

  async function start() {
    if (!cfg.supabaseUrl || !cfg.supabaseKey || !window.supabase) return notConfigured();

    // A failed or expired sign-in link comes back as #error=...
    let linkError = null;
    if (/^#error/.test(location.hash)) {
      const p = new URLSearchParams(location.hash.slice(1));
      linkError = p.get("error_code") === "otp_expired"
        ? "That sign-in link has expired or was already used. Request a new one below."
        : "That sign-in link didn't work. Request a new one below.";
      history.replaceState(null, "", location.pathname);
    }

    db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" },
    });
    // Waits for the library to read a sign-in link's token from the URL, if any.
    session = ok(await db.auth.getSession()).session;

    db.auth.onAuthStateChange((event, s) => {
      const changed = !!s !== !!session;
      session = s;
      if (changed) setTimeout(render, 0);
    });
    document.getElementById("signout").addEventListener("click", async () => {
      await db.auth.signOut();
      session = null;
      history.replaceState(null, "", location.pathname);
      signInView();
    });
    window.addEventListener("hashchange", render);

    if (!session && linkError) return signInView(linkError);
    render();
  }

  start().catch(fail);
})();
