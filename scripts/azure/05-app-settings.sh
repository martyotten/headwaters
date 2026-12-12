#!/usr/bin/env bash
# Step 5: give the functions the settings they need to reach the CRM.
#
# App settings are the functions' environment variables. They're stored
# encrypted in Azure, never in the repo. This asks for each value instead
# of taking it on the command line, so it doesn't land in your shell history.
#
# Where to find them (the same values set in Netlify today):
#   SUPABASE_URL         Supabase > Project Settings > Data API (also in crm/config.js)
#   SUPABASE_SECRET_KEY  Supabase > Project Settings > API Keys > Secret key (sb_secret_...)
#   CRM_OWNER_ID         Supabase > Authentication > Users > your user's id
set -euo pipefail
source "$(dirname "$0")/config.sh"

default_url=$(sed -n 's/.*supabaseUrl: *"\([^"]*\)".*/\1/p' crm/config.js)
read -r -p "SUPABASE_URL [$default_url]: " url
url="${url:-$default_url}"
read -r -s -p "SUPABASE_SECRET_KEY (hidden as you type): " key; echo
read -r -p "CRM_OWNER_ID: " owner

case "$key" in sb_secret_*|eyJ*) ;; *) echo "That doesn't look like a Supabase secret key." >&2; exit 1 ;; esac
[[ "$owner" =~ ^[0-9a-fA-F-]{36}$ ]] || { echo "CRM_OWNER_ID should be a 36-character user id." >&2; exit 1; }

step "Saving app settings on $SITE_NAME"
az staticwebapp appsettings set --name "$SITE_NAME" --resource-group "$RESOURCE_GROUP" \
  --setting-names "SUPABASE_URL=$url" "SUPABASE_SECRET_KEY=$key" "CRM_OWNER_ID=$owner" \
  --query 'properties | keys(@)' -o tsv
echo
echo "Saved (names listed above; values are not shown)."
