#!/usr/bin/env bash
# Step 6: give your Microsoft account the "owner" role, which the CRM needs.
#
# Static Web Apps lets anyone sign in with a Microsoft account, but only
# accounts with the owner role can open /crm or call /api/crm
# (staticwebapp.config.json). This creates a one-time invitation link: open
# it, sign in with the invited account, and the role is yours.
#
# Optional: OWNER_EMAIL=you@example.com DOMAIN=headwatersadvisorymn.com scripts/azure/06-invite-owner.sh
set -euo pipefail
source "$(dirname "$0")/config.sh"

email="${OWNER_EMAIL:-$(az account show --query user.name -o tsv)}"
domain="${DOMAIN:-$(az staticwebapp show --name "$SITE_NAME" --resource-group "$RESOURCE_GROUP" --query defaultHostname -o tsv)}"

step "Inviting $email as CRM owner on $domain"
az staticwebapp users invite --name "$SITE_NAME" --resource-group "$RESOURCE_GROUP" \
  --authentication-provider aad --user-details "$email" --roles owner \
  --domain "$domain" --invitation-expiration-in-hours 24 \
  --query invitationUrl -o tsv
echo
echo "Open the link above within 24 hours and sign in as $email."
echo "Who has which role: az staticwebapp users list -n $SITE_NAME -g $RESOURCE_GROUP -o table"
