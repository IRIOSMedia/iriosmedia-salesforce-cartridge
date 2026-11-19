#!/usr/bin/env bash
# Builds the release zip: dist/iriosmedia-salesforce-cartridge-<version>.zip with the two cartridges (cartridges/int_irios
# and cartridges/bm_irios), the site metadata to import (metadata/site_import), bin/upload.sh with dw.json.example (so
# the zip can be uploaded as it is), README, CHANGELOG and LICENSE. No tests, other tooling or dw.json. The version is
# the one of package.json, which must match the cartridge's (version.js).
#
#   bin/package.sh            # dist/iriosmedia-salesforce-cartridge-<version>.zip
#   bin/package.sh 1.2.0      # fails unless the version is 1.2.0 (the release tag, without the "v")
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(node -p 'require("./package.json").version')
CARTRIDGE_VERSION=$(node -p 'require("./cartridges/bm_irios/cartridge/scripts/irios/version.js").VERSION')
[[ $VERSION =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "invalid version in package.json: $VERSION" >&2; exit 1; }
[[ $VERSION == "$CARTRIDGE_VERSION" ]] || { echo "package.json ($VERSION) and version.js ($CARTRIDGE_VERSION) differ" >&2; exit 1; }
if [[ -n ${1:-} && ${1#v} != "$VERSION" ]]; then
    echo "asked for ${1#v}, but the version is $VERSION" >&2
    exit 1
fi

NAME="iriosmedia-salesforce-cartridge-$VERSION"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/$NAME/cartridges" "$TMP/$NAME/metadata" "$TMP/$NAME/bin"
cp -R cartridges/int_irios cartridges/bm_irios "$TMP/$NAME/cartridges/"
cp -R metadata/site_import "$TMP/$NAME/metadata/"
cp bin/upload.sh "$TMP/$NAME/bin/"
cp README.md CHANGELOG.md LICENSE dw.json.example "$TMP/$NAME/"
find "$TMP/$NAME" -name .DS_Store -delete

mkdir -p dist
rm -f "dist/$NAME.zip"
(cd "$TMP" && zip -qr "$OLDPWD/dist/$NAME.zip" "$NAME")
echo "dist/$NAME.zip"
