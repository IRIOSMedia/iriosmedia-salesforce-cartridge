#!/usr/bin/env bash
# Uploads the int_irios and bm_irios cartridges to a B2C Commerce instance as a code version (WebDAV), and optionally the site
# metadata as an import archive. Reads dw.json (git-ignored; see dw.json.example): hostname, username and password
# (a Business Manager access key, scope "WebDAV File Access and UX Studio", not the login password) and code-version:
# the code version that has the storefront's cartridges (SFRA), usually the active one, since a code version is the
# whole set of cartridges of the instance. Uploading int_irios there changes nothing until it is in a site's cartridge
# path.
#
#   bin/upload.sh            # cartridges → Cartridges/<code-version>/int_irios and bm_irios (replaces them)
#   bin/upload.sh metadata   # also metadata/site_import → Impex/src/instance/irios-metadata.zip, to import in
#                            # Business Manager (Administration → Site Development → Site Import & Export)
#
# It does not activate the code version nor change the cartridge path of any site: that is done in Business Manager.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f dw.json ]] || { echo "dw.json not found (copy dw.json.example)" >&2; exit 1; }
read_json() { python3 -I -c 'import json, sys; print(json.load(open("dw.json"))[sys.argv[1]])' "$1"; }
HOST=$(read_json hostname)
USER_NAME=$(read_json username)
VERSION=$(read_json code-version)
[[ $VERSION =~ ^[A-Za-z0-9_.-]+$ ]] || { echo "invalid code-version: $VERSION" >&2; exit 1; }
DAV="https://$HOST/on/demandware.servlet/webdav/Sites"
# The access key goes to curl through a config on stdin: never on the command line nor in the output
auth() { printf 'user = "%s:%s"\n' "$USER_NAME" "$(read_json password)"; }
dav() { auth | curl --silent --show-error --fail --config - "$@"; }

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

CARTRIDGES=(int_irios bm_irios)
echo "==> Cartridges ${CARTRIDGES[*]} → code version $VERSION"
mkdir -p "$TMP/$VERSION"
for c in "${CARTRIDGES[@]}"; do cp -R "cartridges/$c" "$TMP/$VERSION/$c"; done
(cd "$TMP" && zip -qr cartridge.zip "$VERSION")
# It may exist already: WebDAV then answers 405, which is not an error here
dav -X MKCOL "$DAV/Cartridges/$VERSION" -o /dev/null 2>/dev/null || true
for c in "${CARTRIDGES[@]}"; do dav -X DELETE "$DAV/Cartridges/$VERSION/$c" -o /dev/null || true; done
dav -T "$TMP/cartridge.zip" "$DAV/Cartridges/irios-upload.zip" -o /dev/null
dav -X POST --data "method=UNZIP" "$DAV/Cartridges/irios-upload.zip" -o /dev/null
dav -X DELETE "$DAV/Cartridges/irios-upload.zip" -o /dev/null
echo "    uploaded: Business Manager → Administration → Site Development → Code Deployment"

if [[ ${1:-} == metadata ]]; then
    echo "==> Metadata → Impex/src/instance/irios-metadata.zip"
    mkdir -p "$TMP/meta/irios-metadata"
    cp -R metadata/site_import/. "$TMP/meta/irios-metadata/"
    (cd "$TMP/meta" && zip -qr ../irios-metadata.zip irios-metadata)
    dav -T "$TMP/irios-metadata.zip" "$DAV/Impex/src/instance/irios-metadata.zip" -o /dev/null
    echo "    uploaded: import it in Business Manager → Administration → Site Development → Site Import & Export"
fi
