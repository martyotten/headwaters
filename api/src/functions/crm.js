// Registers the CRM API with Azure Functions: /api/crm/{collection}/{id?}.
// Static Web Apps only lets the "owner" role reach it (staticwebapp.config.json),
// and the handler checks again.
"use strict";

const { app } = require("@azure/functions");
const { handleCrm } = require("../lib/crm-api.js");

app.http("crm", {
  route: "crm/{collection}/{id?}",
  methods: ["GET", "POST", "PATCH", "DELETE"],
  authLevel: "anonymous", // sign-in is enforced by Static Web Apps and the handler
  handler: handleCrm,
});
