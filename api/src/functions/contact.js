// Registers POST /api/contact with Azure Functions (v4 programming model).
// Static Web Apps runs everything under api/ as its managed functions.
"use strict";

const { app } = require("@azure/functions");
const { handleContact } = require("../lib/contact.js");

app.http("contact", {
  route: "contact",
  methods: ["POST"],
  authLevel: "anonymous", // anyone may send the form; the function checks it
  handler: handleContact,
});
