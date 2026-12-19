#!/usr/bin/env bash
set -euo pipefail

compose=(docker compose --project-name shoploc-paris-stack-test \
  -f docker-compose.yml -f docker-compose.paris.yml -f docker-compose.paris.demo.yml)

cleanup() {
  "${compose[@]}" down -v
}
trap cleanup EXIT

# Simulate enabling Paris after Lille already initialized the persistent database volume.
docker compose --project-name shoploc-paris-stack-test \
  -f docker-compose.yml up -d --wait --wait-timeout 180 db
"${compose[@]}" up -d --wait --wait-timeout 180 db
"${compose[@]}" exec -T db sh /usr/local/bin/ensure-paris-db.sh
"${compose[@]}" up -d --wait --wait-timeout 240 \
  store-service-lille store-service-paris user-service-paris order-service-paris

for port in 8084 8085 8086; do
  curl --fail --silent --show-error "http://localhost:$port/actuator/health" |
    jq --exit-status '.status == "UP"' > /dev/null
done

curl --fail --silent --show-error 'http://localhost:8084/api/products?size=50' |
  jq --exit-status '[.content[].storeName] | index("Torréfaction du Canal") != null' > /dev/null
curl --fail --silent --show-error 'http://localhost:8080/api/products?size=50' |
  jq --exit-status '[.content[].storeName] | index("Torréfaction du Canal") == null' > /dev/null

login_status() {
  curl --silent --show-error --output /dev/null --write-out '%{http_code}' \
    --header 'Content-Type: application/json' \
    --data "{\"email\":\"$1\",\"password\":\"ShopLoc-Demo-2026\"}" \
    http://localhost:8085/api/users/auth/login
}

test "$(login_status client.paris@shoploc.example)" = 200
test "$(login_status client.lille@shoploc.example)" = 401

echo "Paris services started with isolated demo data."
