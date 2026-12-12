#!/usr/bin/env bash
# Delete the whole resource group and everything in it.
# For practice: run this, then 02, 03 and 04 again to rebuild from scratch.
# The budget lives on the subscription and is kept.
set -euo pipefail
source "$(dirname "$0")/config.sh"

echo "This deletes $RESOURCE_GROUP and every resource in it. The live site goes offline."
read -r -p "Type the resource group name to confirm: " answer
if [ "$answer" != "$RESOURCE_GROUP" ]; then
  echo "Not confirmed; nothing deleted."
  exit 1
fi
az group delete --name "$RESOURCE_GROUP" --yes
echo "Deleted."
