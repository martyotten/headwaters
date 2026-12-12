#!/usr/bin/env bash
# Step 3: create or update what infra/*.bicep describes.
#
#   scripts/azure/03-deploy.sh --preview [site|database|dns]   show what would change
#   scripts/azure/03-deploy.sh --apply   [site|database|dns]   make the changes
#
# site      infra/main.bicep      the Static Web App
# database  infra/database.bicep  the CRM's Cosmos DB (free tier)
# dns       infra/dns.bicep       the domain's DNS zone (about $0.50 a month)
# Leave the second word out to do site and database. dns is only ever done by name.
#
# The preview is Azure's "what-if": + means create, ~ means modify,
# - means delete, = means no change. Note: once GitHub is connected, the site
# preview lists GitHub's own settings (repositoryUrl, branch...) as "-"
# removals. That's what-if noise: they aren't in the template and a deploy
# leaves the GitHub connection working.
set -euo pipefail
source "$(dirname "$0")/config.sh"

mode="${1:-}"
target="${2:-all}"

run() { # run <deployment-name> <template> <params> <query>
  local name="$1" template="$2" params="$3" query="$4"
  local args=(--resource-group "$RESOURCE_GROUP" --name "$name" --template-file "$template" --parameters "$params")
  if [ "$mode" = "--preview" ]; then
    step "Preview: $template"
    az deployment group what-if "${args[@]}"
  else
    step "Deploying: $template"
    az deployment group create "${args[@]}" --query "$query" -o table
  fi
}

case "$mode" in --preview|--apply) ;; *) echo "Usage: $0 --preview|--apply [site|database|dns]" >&2; exit 2 ;; esac
case "$target" in site|database|dns|all) ;; *) echo "Target must be site, database, dns or left out." >&2; exit 2 ;; esac

if [ "$target" = site ] || [ "$target" = all ]; then
  run headwaters-main infra/main.bicep infra/main.bicepparam \
    'properties.outputs.{site:siteName.value, address:defaultHostname.value}'
fi
if [ "$target" = database ] || [ "$target" = all ]; then
  run headwaters-database infra/database.bicep infra/database.bicepparam \
    'properties.outputs.{database:cosmosName.value, endpoint:cosmosEndpoint.value}'
fi
if [ "$target" = dns ]; then
  run headwaters-dns infra/dns.bicep infra/dns.bicepparam 'properties.outputs.nameServers.value'
fi

echo
if [ "$mode" = "--preview" ]; then
  echo "Nothing changed. To apply: $0 --apply${2:+ $2}"
fi
