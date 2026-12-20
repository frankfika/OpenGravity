#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  cat <<'EOF'
Usage:
  OG_STUDIO_ROOT=/path/to/OpenGravityStudio \
  STUDIO_SIP_PROBE=/private/path/to/sip-probe.json \
  TOPIC_TEST_DATABASE_URL='mysql://<user>:<pass>@127.0.0.1:<port>/topic_test' \
  bash tests/studio-native/run.sh

Runs the isolated local native acceptance suite (loopback OIDC + Swift login +
Nest HTTPS + isolated topic_test MySQL + local Sip probe using GravityFixture).
EOF
  exit 0
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

# Prevent debug logs and proxy routing from leaking credentials or escaping loopback.
unset DEBUG NODE_DEBUG PLAYWRIGHT_DEBUG PWDEBUG PRISMA_LOG_LEVEL
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy
export NO_PROXY="127.0.0.1,localhost"
export no_proxy="127.0.0.1,localhost"

for bin in node python3.12 swiftc openssl; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "FAIL preflight: required tool not found in PATH: $bin" >&2
    exit 2
  fi
done

# Fail fast before generating temporary keys or compiling Swift.
node "$SCRIPT_DIR/preflight.cjs"

LAB="$(mktemp -d "${TMPDIR:-/tmp}/og-studio-native.XXXXXXXX")"
cleanup() {
  rm -rf "$LAB"
}
trap cleanup EXIT INT TERM HUP
chmod 700 "$LAB"

(
  set -euo pipefail
  umask 077
  cd "$LAB"
  openssl req -new -x509 -newkey rsa:2048 -nodes \
    -keyout root.key -out root.pem -days 2 \
    -subj '/CN=Studio local testing' \
    -addext 'basicConstraints=critical,CA:TRUE' \
    -addext 'keyUsage=critical,keyCertSign,cRLSign' >/dev/null 2>&1
  openssl req -new -newkey rsa:2048 -nodes \
    -keyout key.pem -out leaf.csr \
    -subj '/CN=localhost' >/dev/null 2>&1
  printf '%s\n' \
    'subjectAltName=IP:127.0.0.1,DNS:localhost' \
    'extendedKeyUsage=serverAuth' \
    'keyUsage=critical,digitalSignature,keyEncipherment' \
    'basicConstraints=critical,CA:FALSE' > leaf.cnf
  openssl x509 -req -in leaf.csr -CA root.pem -CAkey root.key -CAcreateserial \
    -out cert.pem -days 1 -extfile leaf.cnf >/dev/null 2>&1
  openssl x509 -in root.pem -outform DER -out cert.der >/dev/null 2>&1
  # Ephemeral CA private key and CSR intermediates are no longer needed once signed.
  rm -f root.key leaf.csr leaf.cnf root.srl
  chmod 600 key.pem cert.pem root.pem cert.der
)

(
  set -euo pipefail
  umask 077
  cd "$OG_STUDIO_ROOT"
  swiftc -swift-version 5 -parse-as-library \
    -vfsoverlay contracts/CLT.json \
    contracts/studio/StudioAuthorization.swift \
    contracts/studio/StudioLogin.swift \
    "$SCRIPT_DIR/Native.swift" \
    -o "$LAB/login"
  chmod 700 "$LAB/login"
)

export DATABASE_URL="$TOPIC_TEST_DATABASE_URL"
export NODE_EXTRA_CA_CERTS="$LAB/root.pem"
export STUDIO_NATIVE_RUNTIME_DIR="$LAB"

cd "$REPO_ROOT"
node "$SCRIPT_DIR/chain.cjs"
