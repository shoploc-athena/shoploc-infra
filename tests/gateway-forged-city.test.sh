#!/usr/bin/env bash
set -euo pipefail

forged_city="paris-forged-$(date +%s%N)"
base_url="http://lille.shoploc.local:3000"

print_relevant_logs() {
  if [ -n "${logs:-}" ]; then
    printf '%s\n' "$logs" |
      grep -E "(${forged_city}|/api/products|/api/users/auth/login|city=paris)" || true
  fi
}

fail() {
  echo "$1" >&2
  print_relevant_logs >&2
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

catalog_log="$(printf '%s\n' "$logs" | grep -F '"GET /api/products ' | grep -F "client_city=\"$forged_city\" city=lille" || true)"
[ -n "$catalog_log" ] || fail "Gateway log did not record the forged-city catalogue request as Lille."

login_log="$(printf '%s\n' "$logs" | grep -F '"POST /api/users/auth/login ' | grep -F "client_city=\"$forged_city\" city=lille" || true)"
[ -n "$login_log" ] || fail "Gateway log did not record the forged-city login request as Lille."

wrong_city_log="$(printf '%s\n' "$logs" | grep -E " city=($forged_city|paris)([[:space:]]|$)" || true)"
[ -z "$wrong_city_log" ] || fail "Gateway log contains a request routed with a forged or Paris city."

echo "Gateway replaced the forged X-City header for catalogue and login requests."
