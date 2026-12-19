// Page views, load times and browser errors for the public pages, sent to the
// Headwaters Watchtower Application Insights resource (rg-watchtower).
// The connection string only allows sending telemetry; it is public by design.
// No cookies or browser storage: each page load counts as a new visitor.
(function () {
  var sdk = window.Microsoft && window.Microsoft.ApplicationInsights;
  if (!sdk || !sdk.ApplicationInsights) return; // SDK blocked or failed to load

  var appInsights = new sdk.ApplicationInsights({
    config: {
      connectionString:
        "InstrumentationKey=fba6ef58-8d93-4add-bac1-ece02aef7a2a;" +
        "IngestionEndpoint=https://centralus-2.in.applicationinsights.azure.com/;" +
        "LiveEndpoint=https://centralus.livediagnostics.monitor.azure.com/;" +
        "ApplicationId=5823b326-fb53-4017-8a08-d1a0af13a687",
      disableCookiesUsage: true,
      isStorageUseDisabled: true,
      enableSessionStorageBuffer: false,
      // Don't fetch Microsoft's remote SDK config (it turns on extra beacons).
      extensionConfig: { AppInsightsCfgSyncPlugin: { syncMode: 0, cfgUrl: "" } },
      disableAjaxTracking: true,
      disableFetchTracking: true,
      enableAutoRouteTracking: false
    }
  });
  appInsights.loadAppInsights();
  appInsights.trackPageView();
})();
