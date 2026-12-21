#!/bin/sh
set -eu

: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"
: "${USER_PARIS_DB_PASSWORD:?USER_PARIS_DB_PASSWORD is required}"
: "${STORE_PARIS_DB_PASSWORD:?STORE_PARIS_DB_PASSWORD is required}"
: "${ORDER_PARIS_DB_PASSWORD:?ORDER_PARIS_DB_PASSWORD is required}"

export PGPASSWORD="$POSTGRES_PASSWORD"

ensure_role() {
  role="$1"
  password="$2"
  # Keep the role password out of psql's process arguments.
  DB_ROLE_PASSWORD="$password" psql --no-psqlrc --set ON_ERROR_STOP=1 \
    --username "$POSTGRES_USER" --dbname postgres --set=role="$role" <<'SQL'
\getenv password DB_ROLE_PASSWORD
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'role', :'password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'role')
\gexec
ALTER ROLE :"role" WITH LOGIN PASSWORD :'password';
SQL
}

ensure_database() {
  database="$1"
  role="$2"
  psql --no-psqlrc --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
    --set=database="$database" --set=role="$role" <<'SQL'
SELECT format('CREATE DATABASE %I OWNER %I', :'database', :'role')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'database')
\gexec
ALTER DATABASE :"database" OWNER TO :"role";
REVOKE ALL ON DATABASE :"database" FROM PUBLIC;
SQL
}

ensure_role user_paris "$USER_PARIS_DB_PASSWORD"
ensure_role store_paris "$STORE_PARIS_DB_PASSWORD"
ensure_role order_paris "$ORDER_PARIS_DB_PASSWORD"

ensure_database user_paris user_paris
ensure_database store_paris store_paris
ensure_database order_paris order_paris
