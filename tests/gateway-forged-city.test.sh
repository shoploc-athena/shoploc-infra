#!/usr/bin/env bash
# Checks that the gateway chooses the city itself, from the host name, and ignores the X-City header sent by the client.
#
# What this test proves: for requests sent with a forged X-City header, the gateway log records the city chosen by the
# gateway (city=lille) next to the value sent by the client (client_city="<forged>").
# What it does not prove: the header that the gateway forwards to the services. The log shows the value nginx uses,
# not the forwarded header, and the services do not read X-City anyway: the isolation of the services comes from one
# instance and one database per city, and from the city claim of the token (tests/paris-stack.test.sh).
set -euo pipefail

forged_city="paris-forged-$(date +%s%N)"
base_url="${BASE_URL:-http://lille.shoploc.local:3000}"

# Only the log lines of the requests of this test (they carry the forged value) are looked at, so that the requests
# sent earlier to the same gateway cannot make this test fail.
test_log_lines() {
  printf '%s\n' "${logs:-}" | grep -F "client_city=\"$forged_city\"" || true
}

fail() {
  echo "$1" >&2
  echo "Log lines of this test:" >&2
  test_log_lines >&2
  exit 1
}

request_status() {
  method="$1"
  path="$2"
  shift 2
  if ! status="$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' \
    --request "$method" \
    --header "X-City: $forged_city" \
    "$@" \
    "$base_url$path")"; then
    logs="$(docker compose logs --no-color frontend 2>&1 || true)"
    fail "Could not reach the gateway for $method $path."
  fi
  printf '%s' "$status"
}

catalog_status="$(request_status GET /api/products)"
login_status="$(request_status POST /api/users/auth/login \
  --header 'Content-Type: application/json' \
  --data '{"email":"client.lille@shoploc.example","password":"invalid-for-gateway-test"}')"

logs="$(docker compose logs --no-color frontend)"

[ "$catalog_status" = 200 ] || fail "Expected HTTP 200 from the forged-city catalogue request; got $catalog_status."
[ "$login_status" = 401 ] || fail "Expected HTTP 401 from the forged-city login request; got $login_status."

catalog_log="$(test_log_lines | grep -F '"GET /api/products ' | grep -F ' city=lille' || true)"
[ -n "$catalog_log" ] || fail "Gateway log did not record the forged-city catalogue request as city=lille."

login_log="$(test_log_lines | grep -F '"POST /api/users/auth/login ' | grep -F ' city=lille' || true)"
[ -n "$login_log" ] || fail "Gateway log did not record the forged-city login request as city=lille."

# Every request of this test must have been recorded as Lille, and none with the forged value or Paris as the city
wrong_city_log="$(test_log_lines | grep -vF ' city=lille' || true)"
[ -z "$wrong_city_log" ] || fail "Gateway log records a request of this test with a city other than lille."

echo "OK: the gateway chose the city itself (city=lille) for requests sent with a forged X-City header."
echo "    The log does not show the header forwarded to the services (see the comment at the top of this script)."
