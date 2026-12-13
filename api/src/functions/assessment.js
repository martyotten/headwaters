// Registers POST /api/assessment with Azure Functions (v4 programming model).
"use strict";

const { app } = require("@azure/functions");
const { handleAssessment } = require("../lib/assessment.js");

app.http("assessment", {
  route: "assessment",
  methods: ["POST"],
  authLevel: "anonymous", // anyone may take the assessment; the function checks the request
  handler: handleAssessment,
});
