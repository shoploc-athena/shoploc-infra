#!/usr/bin/env bash
set -euo pipefail

compose=(docker compose --project-name shoploc-paris-stack-test \
  -f docker-compose.yml -f docker-compose.demo.yml \
  -f docker-compose.paris.yml -f docker-compose.paris.demo.yml)

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    "${compose[@]}" logs --no-color || true
  fi
  "${compose[@]}" down -v
  exit "$status"
}
trap cleanup EXIT

# Simulate enabling Paris after Lille already initialized the persistent database volume.
docker compose --project-name shoploc-paris-stack-test \
  -f docker-compose.yml -f docker-compose.demo.yml up -d --wait --wait-timeout 180 db
"${compose[@]}" up -d --wait --wait-timeout 180 db
"${compose[@]}" exec -T db sh /usr/local/bin/ensure-paris-db.sh
"${compose[@]}" up -d --wait --wait-timeout 240 \
  store-service-lille user-service-lille order-service-lille \
  store-service-paris user-service-paris order-service-paris

for port in 8080 8081 8082 8084 8085 8086; do
  curl --fail --silent --show-error "http://localhost:$port/actuator/health" |
    jq --exit-status '.status == "UP"' > /dev/null
done

curl --fail --silent --show-error 'http://localhost:8080/api/products?size=50' |
  jq --exit-status '[.content[].storeName] | index("Le Fournil des Flandres") != null and index("Torréfaction du Canal") == null' > /dev/null ||
  { echo "Lille demo data is missing or contains a Paris store." >&2; exit 1; }
curl --fail --silent --show-error 'http://localhost:8084/api/products?size=50' |
  jq --exit-status '[.content[].storeName] | index("Torréfaction du Canal") != null and index("Le Fournil des Flandres") == null' > /dev/null ||
  { echo "Paris demo data is missing or contains a Lille store." >&2; exit 1; }

login_status() {
  port="$1"
  email="$2"
  curl --silent --show-error --output /dev/null --write-out '%{http_code}' \
    --header 'Content-Type: application/json' \
    --data "{\"email\":\"$email\",\"password\":\"ShopLoc-Demo-2026\"}" \
    "http://localhost:$port/api/users/auth/login"
}

assert_login_status() {
  port="$1"
  email="$2"
  expected="$3"
  actual="$(login_status "$port" "$email")"
  if [ "$actual" != "$expected" ]; then
    echo "Expected HTTP $expected for $email on port $port, got $actual." >&2
    return 1
  fi
}

assert_login_status 8081 client.lille@shoploc.example 200
assert_login_status 8081 client.paris@shoploc.example 401
assert_login_status 8085 client.paris@shoploc.example 200
assert_login_status 8085 client.lille@shoploc.example 401

login_token() {
  port="$1"
  email="$2"
  response="$(curl --fail --silent --show-error \
    --header 'Content-Type: application/json' \
    --data "{\"email\":\"$email\",\"password\":\"ShopLoc-Demo-2026\"}" \
    "http://localhost:$port/api/users/auth/login")"
  printf '%s' "$response" | jq --exit-status --raw-output '.accessToken'
}

assert_token_status() {
  port="$1"
  route="$2"
  token="$3"
  expected="$4"
  actual="$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' \
    --header "Authorization: Bearer $token" \
    "http://localhost:$port$route")"
  if [ "$actual" != "$expected" ]; then
    echo "Expected HTTP $expected for $route on port $port, got $actual." >&2
    return 1
  fi
}

lille_merchant_token="$(login_token 8081 commercant.lille@shoploc.example)"
paris_merchant_token="$(login_token 8085 commercant.paris@shoploc.example)"
lille_customer_token="$(login_token 8081 client.lille@shoploc.example)"
paris_customer_token="$(login_token 8085 client.paris@shoploc.example)"

assert_token_status 8080 /api/stores/mine "$lille_merchant_token" 200
assert_token_status 8084 /api/stores/mine "$lille_merchant_token" 401
assert_token_status 8084 /api/stores/mine "$paris_merchant_token" 200
assert_token_status 8080 /api/stores/mine "$paris_merchant_token" 401
assert_token_status 8082 /api/cart "$lille_customer_token" 200
assert_token_status 8086 /api/cart "$lille_customer_token" 401
assert_token_status 8086 /api/cart "$paris_customer_token" 200
assert_token_status 8082 /api/cart "$paris_customer_token" 401

echo "Lille and Paris services started with isolated demo data."
