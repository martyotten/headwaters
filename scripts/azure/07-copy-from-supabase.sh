#!/usr/bin/env bash
# Step 7: copy your CRM data from Supabase into Cosmos DB (one time).
#
# Reads every record from Supabase (read-only: nothing there is changed or
# deleted) and writes it into Cosmos DB under your email, then checks the
# counts match. Safe to run again: records are matched by id.
#
#   scripts/azure/07-copy-from-supabase.sh --dry-run   only read and count
#   scripts/azure/07-copy-from-supabase.sh             copy
#
# You'll be asked for the Supabase Secret key (Project Settings > API Keys,
# starts sb_secret_). It's hidden as you type and never saved.
set -euo pipefail
source "$(dirname "$0")/config.sh"

[ -d api/node_modules/@azure/cosmos ] || { step "Installing the Cosmos DB library"; npm ci --prefix api --silent; }

export SUPABASE_URL="${SUPABASE_URL:-https://tergtnvvjzjvtpoiqpsk.supabase.co}"
read -r -s -p "Supabase Secret key (hidden): " SUPABASE_SECRET_KEY; echo
export SUPABASE_SECRET_KEY
case "$SUPABASE_SECRET_KEY" in sb_secret_*|eyJ*) ;; *) echo "That doesn't look like a Supabase secret key." >&2; exit 1 ;; esac

owner="${CRM_OWNER_EMAIL:-$(az account show --query user.name -o tsv)}"
export CRM_OWNER_EMAIL="$owner"

if [ "${1:-}" != "--dry-run" ]; then
  cosmos=$(az cosmosdb list --resource-group "$RESOURCE_GROUP" --query "[0].name" -o tsv)
  export COSMOS_ENDPOINT=$(az cosmosdb show --resource-group "$RESOURCE_GROUP" --name "$cosmos" --query documentEndpoint -o tsv)
  export COSMOS_KEY=$(az cosmosdb keys list --resource-group "$RESOURCE_GROUP" --name "$cosmos" --query primaryMasterKey -o tsv)
fi

step "Copying CRM records into Cosmos DB for $owner"
node scripts/azure/copy-from-supabase.js "$@"
