#!/usr/bin/env bash
# Step 8: put the site on headwatersadvisorymn.com (and www).
#
# The domain's DNS stays at Netlify (where the domain was bought), including
# the Microsoft 365 email records. This script asks Static Web Apps to add
# both names and prints the records to enter in Netlify's DNS panel:
#   1. two _dnsauth TXT records, which prove you own the domain. Add these
#      first; Azure then shows the names as Ready and issues free HTTPS.
#   2. then the website records: an ALIAS for the bare domain and a CNAME for
#      www, both pointing at the site's *.azurestaticapps.net address.
# The validation tokens aren't secrets: they end up in public DNS.
#
#   scripts/azure/08-custom-domain.sh          start (or re-check) validation
set -euo pipefail
source "$(dirname "$0")/config.sh"

ZONE="${ZONE:-headwatersadvisorymn.com}"
target=$(az staticwebapp show --name "$SITE_NAME" --resource-group "$RESOURCE_GROUP" --query defaultHostname -o tsv)

records=()
for host in "$ZONE" "www.$ZONE"; do
  record="_dnsauth"
  [ "$host" = "$ZONE" ] || record="_dnsauth.${host%%.$ZONE}"

  step "Requesting $host on $SITE_NAME"
  az staticwebapp hostname set --name "$SITE_NAME" --resource-group "$RESOURCE_GROUP" \
    --hostname "$host" --validation-method dns-txt-token --no-wait >/dev/null

  token=""
  for _ in $(seq 1 30); do
    token=$(az staticwebapp hostname show --name "$SITE_NAME" --resource-group "$RESOURCE_GROUP" \
      --hostname "$host" --query validationToken -o tsv 2>/dev/null || true)
    [ -n "$token" ] && break
    sleep 10
  done
  if [ -n "$token" ]; then
    records+=("TXT    $record    $token")
  else
    echo "No validation token for $host. If its status below says Ready, it's already done."
  fi
done

echo
echo "Add in Netlify DNS first (leave the email records alone):"
[ "${#records[@]}" -eq 0 ] || printf '  %s\n' "${records[@]}"
echo
echo "Then, once both names are Ready, replace the website records with:"
echo "  ALIAS  (bare domain)  $target"
echo "  CNAME  www            $target"
echo
echo "Status (Validating -> Ready):"
az staticwebapp hostname list --name "$SITE_NAME" --resource-group "$RESOURCE_GROUP" --query "[].{name:name, status:status}" -o table
