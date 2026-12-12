#!/usr/bin/env bash
# Step 3: create or update everything described in infra/main.bicep.
#
#   scripts/azure/03-deploy.sh --preview   show what would change, change nothing
#   scripts/azure/03-deploy.sh --apply     make the changes
#
# The preview is Azure's "what-if": + means create, ~ means modify,
# - means delete, = means no change.
set -euo pipefail
source "$(dirname "$0")/config.sh"

mode="${1:-}"
args=(--resource-group "$RESOURCE_GROUP" --name headwaters-main
      --template-file infra/main.bicep --parameters infra/main.bicepparam)

case "$mode" in
  --preview)
    step "Preview of changes to $RESOURCE_GROUP"
    az deployment group what-if "${args[@]}"
    echo
    echo "Nothing changed. To apply: scripts/azure/03-deploy.sh --apply"
    ;;
  --apply)
    step "Deploying to $RESOURCE_GROUP"
    az deployment group create "${args[@]}" \
      --query 'properties.outputs.{site:siteName.value, address:defaultHostname.value}' -o table
    echo
    echo "Next: scripts/azure/04-connect-github.sh"
    ;;
  *)
    echo "Usage: $0 --preview | --apply" >&2
    exit 2
    ;;
esac
