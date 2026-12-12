#!/usr/bin/env bash
# Copy only the public website into dist/, which is what Azure serves.
# Tests, infrastructure, scripts and database files stay out of the site.
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf dist
mkdir -p dist
shopt -s nullglob  # a missing file type (say, no .jpg) is skipped, not an error
cp ./*.html ./*.css ./*.js ./*.svg ./*.png ./*.jpg staticwebapp.config.json dist/
cp -R crm dist/crm
echo "Built dist/ ($(find dist -type f | wc -l | tr -d ' ') files)"
