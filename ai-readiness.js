// AI readiness assessment page (ai-readiness.html).
// Walks the visitor through one area at a time, scores the answers in the
// browser with assessment-model.js, and shows the results. Nothing leaves the
// browser until the visitor asks for the full report, which posts their name,
// email and answers to /api/assessment (saved to the CRM as a lead).
(function () {
  "use strict";
  var M = window.HeadwatersAssessment;
  var $ = function (id) { return document.getElementById(id); };
  if (!M || !$("quiz")) return;

  var answers = {};
  var step = 0;
  // Details given for the full report, kept in memory only (never stored), so
  // a retake in the same visit shows the report and sends the new answers.
  var visitor = null;
  // Same check as the server (api/src/lib/assessment.js).
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function show(panel) {
    ["intro", "quiz", "results"].forEach(function (id) { $(id).hidden = id !== panel; });
  }

  function focusTop(id) {
    var h = $(id);
    h.focus({ preventScroll: true });
    var top = document.querySelector(".tool").getBoundingClientRect().top + window.pageYOffset - 90;
    window.scrollTo({ top: top < 0 ? 0 : top });
  }

  // ---- Intro ----
  M.AREAS.forEach(function (a) {
    var li = el("li");
    var div = el("div");
    div.appendChild(el("b", null, a.name));
    div.appendChild(el("span", null, a.blurb));
    li.appendChild(div);
    $("areas-intro").appendChild(li);
  });
  M.AREAS.forEach(function () { $("progress").appendChild(el("li")); });

  // ---- Questions, one area per step ----
  function questionsFor(i) {
    return M.QUESTIONS.filter(function (q) { return q.area === M.AREAS[i].id; });
  }

  function renderStep() {
    var area = M.AREAS[step];
    Array.prototype.forEach.call($("progress").children, function (li, i) {
      li.className = i < step ? "done" : i === step ? "now" : "";
    });
    $("step-label").textContent = "Step " + (step + 1) + " of " + M.AREAS.length;
    $("step-title").textContent = area.name;
    $("step-blurb").textContent = area.blurb;
    $("step-error").hidden = true;
    var box = $("step-questions");
    box.textContent = "";
    var offset = M.QUESTIONS.indexOf(questionsFor(step)[0]);
    questionsFor(step).forEach(function (q, qi) {
      var fs = el("fieldset", { id: "q-" + q.id });
      var legend = el("legend");
      legend.appendChild(el("span", { "class": "legend-num" }, (offset + qi + 1) + "."));
      legend.appendChild(document.createTextNode(q.text));
      fs.appendChild(legend);
      var opts = el("div", { "class": "opts" });
      q.options.forEach(function (label, oi) {
        var wrap = el("label", { "class": "opt" });
        var input = el("input", { type: "radio", name: q.id, value: String(oi) });
        if (answers[q.id] === oi) input.checked = true;
        input.addEventListener("change", function () {
          answers[q.id] = oi;
          if (!$("step-error").hidden && unanswered().length === 0) $("step-error").hidden = true;
        });
        wrap.appendChild(input);
        wrap.appendChild(el("span", null, label));
        opts.appendChild(wrap);
      });
      fs.appendChild(opts);
      box.appendChild(fs);
    });
    $("back").textContent = step === 0 ? "← Back to intro" : "← Back";
    $("next").firstChild.nodeValue = step === M.AREAS.length - 1 ? "See my results " : "Next ";
  }

  function unanswered() {
    return questionsFor(step).filter(function (q) { return answers[q.id] === undefined; });
  }

  $("start").addEventListener("click", function () {
    step = 0;
    renderStep();
    show("quiz");
    focusTop("step-title");
  });

  $("back").addEventListener("click", function () {
    if (step === 0) { show("intro"); focusTop("intro-title"); return; }
    step -= 1;
    renderStep();
    focusTop("step-title");
  });

  $("next").addEventListener("click", function () {
    var missing = unanswered();
    if (missing.length) {
      $("step-error").textContent = missing.length === 1
        ? "Please answer the question that's still open."
        : "Please answer the " + missing.length + " questions that are still open.";
      $("step-error").hidden = false;
      var first = document.querySelector("#q-" + missing[0].id + " input");
      if (first) first.focus();
      return;
    }
    if (step < M.AREAS.length - 1) {
      step += 1;
      renderStep();
      focusTop("step-title");
    } else {
      renderResults();
      show("results");
      focusTop("results-title");
    }
  });

  // ---- Results ----
  function renderResults() {
    var r = M.score(answers);
    $("overall-score").textContent = r.overall.score;
    $("overall-level").textContent = r.overall.level.name;
    $("overall-summary").textContent = r.overall.level.summary;
    var levelIndex = M.LEVELS.indexOf(r.overall.level);
    Array.prototype.forEach.call($("scale").children, function (bar, i) { bar.className = i <= levelIndex ? "on" : ""; });

    var list = $("area-list");
    list.textContent = "";
    r.areas.forEach(function (a) {
      var li = el("li");
      li.appendChild(el("span", { "class": "name" }, a.name));
      var bar = el("span", { "class": "bar", "aria-hidden": "true" });
      var fill = el("i");
      fill.style.width = a.score + "%";
      bar.appendChild(fill);
      li.appendChild(bar);
      var val = el("span", { "class": "val" });
      val.appendChild(el("b", null, String(a.score)));
      val.appendChild(document.createTextNode(a.level.name));
      li.appendChild(val);
      list.appendChild(li);
    });

    var pri = $("priorities");
    pri.textContent = "";
    r.priorities.forEach(function (p) {
      var li = el("li");
      var div = el("div");
      div.appendChild(el("span", { "class": "area" }, p.area.name));
      div.appendChild(el("span", null, p.step));
      li.appendChild(div);
      pri.appendChild(li);
    });

    var rep = $("report-areas");
    rep.textContent = "";
    r.areas.forEach(function (a) {
      var art = el("article", { "class": "report-area" });
      var head = el("header");
      head.appendChild(el("h4", null, a.name));
      head.appendChild(el("span", { "class": "tag" }, a.score + "/100, " + a.level.name));
      art.appendChild(head);
      art.appendChild(el("p", null, a.blurb));
      var ul = el("ul");
      a.steps.forEach(function (s) { ul.appendChild(el("li", null, s)); });
      art.appendChild(ul);
      rep.appendChild(art);
    });

    status.hidden = true;
    $("report-note").textContent = "";
    if (visitor) {
      // Already asked for a report this visit: show it and send the new answers.
      $("unlock").hidden = true;
      $("report").hidden = false;
      send(visitor);
    } else {
      $("unlock").hidden = false;
      $("report").hidden = true;
    }
  }

  // ---- Full report ----
  var form = $("report-form");
  var status = $("report-status");
  var FALLBACK = "We couldn't save your details, but your full report is below. You can also email marty@headwatersadvisorymn.com.";

  function say(msg, ok) {
    status.textContent = msg;
    status.classList.toggle("error", !ok);
    status.hidden = false;
  }

  function reveal(message) {
    $("unlock").hidden = true;
    $("report").hidden = false;
    status.hidden = true;
    $("report-note").textContent = message;
    $("report-title").focus();
  }

  // Posts the visitor's details and answers. Resolves to "ok", "invalid"
  // (the server refused the details; data.message says why) or "failed".
  function send(details) {
    return fetch("/api/assessment", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        name: details.name,
        email: details.email,
        organization: details.organization,
        answers: answers,
        "bot-field": details.bot
      })
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (res.status === 400) return { result: "invalid", message: data.message };
          return { result: res.ok && data.ok ? "ok" : "failed", message: data.message };
        });
      })
      .catch(function () { return { result: "failed" }; });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var details = {
      name: form.elements.name.value.trim(),
      email: form.elements.email.value.trim(),
      organization: form.elements.organization.value.trim(),
      bot: form.elements["bot-field"].value
    };
    if (!details.name || !EMAIL_RE.test(details.email)) {
      say(!details.name ? "Please enter your name." : "Please enter a valid email address.", false);
      (!details.name ? form.elements.name : form.elements.email).focus();
      return;
    }
    var button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    say("Saving…", true);
    send(details).then(function (r) {
      button.disabled = false;
      if (r.result === "invalid") { say(r.message || "Please check the form.", false); return; }
      // Remember the details only once they were saved, so a failed save
      // asks again next time instead of silently losing the lead.
      if (r.result === "ok") visitor = details;
      reveal(r.result === "ok" ? r.message : FALLBACK);
    });
  });

  $("print").addEventListener("click", function () { window.print(); });

  $("restart").addEventListener("click", function () {
    answers = {};
    $("report-note").textContent = "";
    step = 0;
    show("intro");
    focusTop("intro-title");
  });
})();
