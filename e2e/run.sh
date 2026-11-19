#!/usr/bin/env bash
# End-to-end flow against the sandbox of dw.json (its RefArch site), with Playwright in Docker and the IRIOS Media
# simulator. The site's IRIOS Media preferences must be enabled with the domain shop.irios.test and consent "always".
#   e2e/run.sh [site]        # default RefArch
set -euo pipefail
cd "$(dirname "$0")/.."
PW_VERSION=1.48.2
HOST=$(python3 -I -c 'import json; print(json.load(open("dw.json"))["hostname"])')
SITE=${1:-RefArch}
# The storefront's own host (the sandbox redirects its SEO URLs there, with its own session): xxx.dx.commercecloud… →
# xxx.my.commercecloud…; STOREFRONT_HOST to give another one
STOREFRONT_HOST=${STOREFRONT_HOST:-${HOST/.dx.commercecloud./.my.commercecloud.}}
URL="https://$STOREFRONT_HOST/on/demandware.store/Sites-$SITE-Site/en_US/"
echo "==> Playwright against $URL"
docker run --rm -e SANDBOX_URL="$URL" -v "$PWD/e2e:/e2e:ro" "mcr.microsoft.com/playwright:v$PW_VERSION-noble" \
    bash -c "cp -r /e2e /work && cd /work && npm init -y >/dev/null && npm install --no-audit --no-fund @playwright/test@$PW_VERSION >/dev/null && npx playwright test ${E2E_SPEC:-}"
