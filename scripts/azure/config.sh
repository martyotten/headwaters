# Shared settings for the Azure scripts. Each script reads this file first.
# Change a name here, not in the scripts.

RESOURCE_GROUP="rg-headwaters"   # the "folder" that holds every Headwaters resource
LOCATION="centralus"             # Azure region closest to Minnesota
SITE_NAME="swa-headwaters"       # the Static Web App (must match infra/main.bicepparam)
GITHUB_REPO="martyotten/headwaters"

# Run every script from the repo root, wherever it was started from.
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

step() { printf '\n==> %s\n' "$*"; }
