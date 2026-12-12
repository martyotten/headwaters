#!/usr/bin/env bash
# Step 5: connect the functions to the CRM database.
#
# App settings are the functions' environment variables, stored encrypted in
# Azure and never in the repo. This reads the Cosmos DB address and key
# straight from Azure and hands them to the Static Web App; the key is never
# printed.
#
#   COSMOS_ENDPOINT   the database's address
#   COSMOS_KEY        its access key (read from Azure, never shown)
#   CRM_OWNER_EMAIL   whose CRM website leads go into (your sign-in email)
#
# Optional: CRM_OWNER_EMAIL=you@example.com scripts/azure/05-app-settings.sh
set -euo pipefail
source "$(dirname "$0")/config.sh"

cosmos=$(az cosmosdb list --resource-group "$RESOURCE_GROUP" --query "[0].name" -o tsv)
[ -n "$cosmos" ] || { echo "No Cosmos DB account in $RESOURCE_GROUP yet. Run: $(dirname "$0")/03-deploy.sh --apply database" >&2; exit 1; }
endpoint=$(az cosmosdb show --resource-group "$RESOURCE_GROUP" --name "$cosmos" --query documentEndpoint -o tsv)
owner="${CRM_OWNER_EMAIL:-$(az account show --query user.name -o tsv)}"
owner=$(printf '%s' "$owner" | tr '[:upper:]' '[:lower:]')

step "Connecting $SITE_NAME to $cosmos (leads go to $owner)"
key=$(az cosmosdb keys list --resource-group "$RESOURCE_GROUP" --name "$cosmos" --query primaryMasterKey -o tsv)
az staticwebapp appsettings set --name "$SITE_NAME" --resource-group "$RESOURCE_GROUP" \
  --setting-names "COSMOS_ENDPOINT=$endpoint" "COSMOS_KEY=$key" "CRM_OWNER_EMAIL=$owner" \
  --query 'properties | keys(@)' -o tsv
unset key
echo
echo "Saved (setting names listed above; values are not shown)."
