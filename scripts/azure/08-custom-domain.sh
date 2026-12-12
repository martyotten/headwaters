#!/usr/bin/env bash
# Step 8: put the site on headwatersadvisorymn.com (and www).
#
# Run after 03-deploy.sh --apply dns. For each name it asks Static Web Apps
# for a validation token and stores it as a _dnsauth TXT record in the Azure
# DNS zone. Azure checks that record, then issues a free HTTPS certificate.
# The check can only pass once the nameservers at Name.com point at Azure,
# so it's fine to run this before or right after switching them; Azure keeps
# retrying for up to a few days.
#
#   scripts/azure/08-custom-domain.sh          start (or re-check) validation
set -euo pipefail
source "$(dirname "$0")/config.sh"

ZONE="${ZONE:-headwatersadvisorymn.com}"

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
  if [ -z "$token" ]; then
    status=$(az staticwebapp hostname show --name "$SITE_NAME" --resource-group "$RESOURCE_GROUP" --hostname "$host" --query status -o tsv 2>/dev/null || echo unknown)
    echo "No validation token for $host (status: $status). If it says Ready, it's already done."
    continue
  fi

  step "Saving TXT $record.$ZONE"
  az network dns record-set txt delete --resource-group "$RESOURCE_GROUP" --zone-name "$ZONE" --name "$record" --yes >/dev/null 2>&1 || true
  az network dns record-set txt add-record --resource-group "$RESOURCE_GROUP" --zone-name "$ZONE" \
    --record-set-name "$record" --value "$token" --query fqdn -o tsv
done

echo
echo "Status (Validating -> Ready once Name.com points at Azure):"
az staticwebapp hostname list --name "$SITE_NAME" --resource-group "$RESOURCE_GROUP" --query "[].{name:name, status:status}" -o table
echo
echo "Nameservers to set at Name.com:"
az network dns zone show --resource-group "$RESOURCE_GROUP" --name "$ZONE" --query nameServers -o tsv
