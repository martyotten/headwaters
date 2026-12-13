// The AI readiness assessment: questions, scoring and next steps.
//
// One file serves both sides. The page loads it as /assessment-model.js (the
// repo root has a link to this file) to score answers in the browser, and
// the /api/assessment function requires it to score them again on the server,
// so a lead's results in the CRM never depend on what the browser sent.
//
// Each question has four options worth 0 to 3 points. An area's score is its
// share of the points available (0 to 100); the overall score is the share
// across all fifteen questions.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HeadwatersAssessment = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var LEVELS = [
    { id: "exploring", name: "Exploring", min: 0,
      summary: "You're early. That's common, and it's a good time to set direction before tools and habits set it for you." },
    { id: "emerging", name: "Emerging", min: 40,
      summary: "The pieces are starting to come together. The work now is to focus: fewer, better-chosen efforts with clear owners." },
    { id: "ready", name: "Ready", min: 70,
      summary: "You have the foundations in place. The opportunity is to scale what works and keep risk in step with ambition." }
  ];

  var AREAS = [
    { id: "strategy", name: "Strategy and use cases",
      blurb: "Whether AI is tied to business goals, with use cases ranked by value.",
      steps: {
        exploring: [
          "Name two or three business problems where faster decisions or less manual work would matter most, and start there instead of with tools.",
          "Ask one executive to own AI direction, even part-time, so questions have somewhere to go.",
          "Hold a short working session with business leaders to list where AI could help, then rank the list by value and effort."
        ],
        emerging: [
          "Narrow your list to the two or three use cases with the clearest value, and give each a business owner.",
          "Set a baseline and a target metric for each use case before you build, so you can tell whether it worked.",
          "Put the ranked list into your annual plan and budget instead of running it on spare time."
        ],
        ready: [
          "Review your use cases each quarter: scale the ones that hit their targets and stop the ones that don't.",
          "Share results across the business so new ideas build on what already works.",
          "Look for use cases that change how you serve customers, not only how you cut internal effort."
        ]
      } },
    { id: "data", name: "Data",
      blurb: "Whether the data AI needs is findable, trusted and reachable.",
      steps: {
        exploring: [
          "Pick the one business question you most want AI to help with, and trace where its data lives today.",
          "Name an owner for that data in the business, not only in IT.",
          "Fix the worst quality problems in that one data set before you take on more."
        ],
        emerging: [
          "Give each key data set a named business owner and a few simple quality measures.",
          "Move toward one governed place, such as a warehouse or lakehouse, where teams get core data without custom exports.",
          "Document what your core data means, so people and AI tools read it the same way."
        ],
        ready: [
          "Make trusted data sets available as reusable products that teams can build on safely.",
          "Monitor data quality continuously, with alerts when it drifts.",
          "Track which AI efforts depend on which data, so changes upstream don't surprise anyone."
        ]
      } },
    { id: "technology", name: "Technology and infrastructure",
      blurb: "Whether your systems and processes let you adopt AI tools safely and quickly.",
      steps: {
        exploring: [
          "Choose one or two approved AI tools for everyday work, so staff stop reaching for whatever they find.",
          "List the core systems AI would need to connect to, and note which ones have modern ways in, such as APIs.",
          "Agree on a simple security checklist for any new AI tool."
        ],
        emerging: [
          "Turn tool approval into a standard, repeatable process measured in days, not months.",
          "Set up a secure, shared environment where teams can try AI on real data without moving it around.",
          "Plan upgrades for the core systems that block your top use cases."
        ],
        ready: [
          "Offer a small set of approved AI platforms with shared security and cost controls.",
          "Track AI usage and cost by team so spending follows value.",
          "Review your vendors' AI roadmaps each year so your platforms keep pace."
        ]
      } },
    { id: "people", name: "People and skills",
      blurb: "Whether leaders and teams understand AI and have the skills to use it.",
      steps: {
        exploring: [
          "Run a short, plain-language AI briefing for your leadership team on what it can and can't do.",
          "Find the people already experimenting on their own and learn from them.",
          "Decide what you would build, buy or get help with, before a vendor decides for you."
        ],
        emerging: [
          "Offer hands-on training by role, using your own work as examples.",
          "Set up a small group of champions across departments to share what works.",
          "Make clear who owns AI work: the business, IT, or partners, and how they hand off."
        ],
        ready: [
          "Build AI skills into job descriptions, onboarding and performance goals.",
          "Grow a small internal team that can evaluate vendors and own solutions over time.",
          "Measure adoption and use it to target coaching where it's thin."
        ]
      } },
    { id: "governance", name: "Governance and risk",
      blurb: "Whether you have policies and reviews that keep AI use safe and compliant.",
      steps: {
        exploring: [
          "Write a one-page AI use policy: what's allowed, what data must never go into public tools, and who to ask.",
          "Find out which AI tools staff already use, without blame, so you know your real exposure.",
          "Identify the regulations that apply to your industry and data, such as privacy and consumer protection rules."
        ],
        emerging: [
          "Set up a light review for higher-risk AI uses, with legal, security and the business at the table.",
          "Train staff on the policy and make it easy to find.",
          "Add AI terms to vendor contracts covering data use, retention and model training."
        ],
        ready: [
          "Keep an inventory of AI systems in use, with owners and risk ratings.",
          "Test high-impact AI systems for accuracy, bias and drift on a regular schedule.",
          "Report AI risk to your board alongside other enterprise risks."
        ]
      } }
  ];

  var QUESTIONS = [
    { id: "s1", area: "strategy", text: "How clearly has leadership defined what it wants from AI?",
      options: ["No one has defined it yet", "There's interest, but no agreed goals", "A few goals tied to business priorities", "Clear goals with owners and a budget"] },
    { id: "s2", area: "strategy", text: "Which best describes your AI use cases today?",
      options: ["We haven't identified any", "A long wish list, not ranked", "A short list ranked by value and effort", "Use cases in production, with results measured"] },
    { id: "s3", area: "strategy", text: "How do you tell whether an AI effort is working?",
      options: ["We don't yet", "Anecdotes and demos", "Defined metrics for some efforts", "Every effort has a baseline and a target"] },
    { id: "d1", area: "data", text: "How easy is it to find and trust the data behind a key business question?",
      options: ["Hard: it's scattered and inconsistent", "Possible, with a lot of manual work", "Mostly easy for our core systems", "Easy: documented, trusted sources"] },
    { id: "d2", area: "data", text: "Who owns data quality?",
      options: ["No one in particular", "IT, when problems come up", "Named owners for some key data", "Named business owners, with quality measures"] },
    { id: "d3", area: "data", text: "Can teams get data out of core systems (ERP, CRM, EHR and so on) without a custom project?",
      options: ["Rarely", "Through manual exports", "Through some APIs or a data warehouse", "Through a governed platform most teams use"] },
    { id: "t1", area: "technology", text: "Where do most of your core systems run?",
      options: ["On aging on-premises systems", "A mix, with no clear plan", "Moving to cloud or SaaS, with a plan", "Mostly on modern cloud or SaaS platforms"] },
    { id: "t2", area: "technology", text: "How long does it take to get a new tool approved, secured and connected?",
      options: ["Months, if ever", "Several weeks, case by case", "A few weeks, with a standard process", "Days, on platforms we've already approved"] },
    { id: "t3", area: "technology", text: "Do staff have approved AI tools for everyday work?",
      options: ["No, and it's unclear what's allowed", "No, they're blocked while we decide", "A pilot with a few approved tools", "Yes, rolled out with guidance"] },
    { id: "p1", area: "people", text: "How comfortable are your leaders discussing what AI can and can't do?",
      options: ["Not comfortable", "A few are curious", "Most understand the basics", "They actively sponsor AI work"] },
    { id: "p2", area: "people", text: "Who would build or buy, and then run, an AI solution?",
      options: ["No one has the skills or the time", "We'd rely entirely on a vendor", "A small internal team with some skills", "An internal team plus partners, with clear roles"] },
    { id: "p3", area: "people", text: "How do employees learn to use AI in their work?",
      options: ["They don't", "On their own", "Some training for some teams", "Role-based training and shared examples"] },
    { id: "g1", area: "governance", text: "Do you have a policy on how staff may use AI?",
      options: ["No", "Informal guidance only", "A written policy, lightly enforced", "A written policy people know and follow"] },
    { id: "g2", area: "governance", text: "How do you review AI uses for privacy, security and bias risk?",
      options: ["We don't", "Case by case, if someone asks", "A defined review for higher-risk uses", "A standing review with legal, security and the business"] },
    { id: "g3", area: "governance", text: "How well do you understand the AI rules that apply to your industry?",
      options: ["Not at all", "We know there are some", "We've mapped the main ones", "We track them and build them into projects"] }
  ];

  var MAX_POINTS = 3;

  function levelFor(score) {
    var level = LEVELS[0];
    for (var i = 0; i < LEVELS.length; i++) if (score >= LEVELS[i].min) level = LEVELS[i];
    return level;
  }

  function isOptionIndex(v) {
    return typeof v === "number" && Math.floor(v) === v && v >= 0 && v <= MAX_POINTS;
  }

  // Returns a list of problems; empty when every question has a valid answer
  // and nothing else was sent.
  function validateAnswers(answers) {
    if (!answers || typeof answers !== "object" || Array.isArray(answers)) return ["answers are missing"];
    var problems = [];
    var known = {};
    QUESTIONS.forEach(function (q) {
      known[q.id] = true;
      if (!Object.prototype.hasOwnProperty.call(answers, q.id)) problems.push(q.id + " is unanswered");
      else if (!isOptionIndex(answers[q.id])) problems.push(q.id + " has an invalid answer");
    });
    Object.keys(answers).forEach(function (k) {
      if (!known[k]) problems.push("unknown question " + k.slice(0, 20));
    });
    return problems;
  }

  // answers: { questionId: optionIndex }. Unanswered questions count as 0.
  function score(answers) {
    var total = 0;
    var areas = AREAS.map(function (area) {
      var qs = QUESTIONS.filter(function (q) { return q.area === area.id; });
      var points = qs.reduce(function (sum, q) {
        var v = answers && answers[q.id];
        return sum + (isOptionIndex(v) ? v : 0);
      }, 0);
      total += points;
      var s = Math.round((points / (qs.length * MAX_POINTS)) * 100);
      var level = levelFor(s);
      return { id: area.id, name: area.name, blurb: area.blurb, score: s, level: level, steps: area.steps[level.id] };
    });
    var overall = Math.round((total / (QUESTIONS.length * MAX_POINTS)) * 100);
    // The first next step from each of the three weakest areas (ties keep
    // the questionnaire's order).
    var weakest = areas.slice().sort(function (a, b) { return a.score - b.score; }).slice(0, 3);
    var priorities = weakest.map(function (a) { return { area: a, step: a.steps[0] }; });
    return { overall: { score: overall, level: levelFor(overall) }, areas: areas, priorities: priorities };
  }

  return { LEVELS: LEVELS, AREAS: AREAS, QUESTIONS: QUESTIONS, levelFor: levelFor, validateAnswers: validateAnswers, score: score };
});
