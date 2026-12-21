#!/bin/bash
# Runs once, when the database volume is created for the first time.
# Creates one database and one owner per service instance.
set -e

if [ -n "${USER_PARIS_DB_PASSWORD:-}${STORE_PARIS_DB_PASSWORD:-}${ORDER_PARIS_DB_PASSWORD:-}" ]; then
  : "${USER_PARIS_DB_PASSWORD:?USER_PARIS_DB_PASSWORD is required when Paris is enabled}"
  : "${STORE_PARIS_DB_PASSWORD:?STORE_PARIS_DB_PASSWORD is required when Paris is enabled}"
  : "${ORDER_PARIS_DB_PASSWORD:?ORDER_PARIS_DB_PASSWORD is required when Paris is enabled}"
  enable_paris=1
else
  enable_paris=0
fi

create_db() {
  local name="$1" user="$2" password="$3"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
CREATE USER $user WITH PASSWORD '$password';
CREATE DATABASE $name OWNER $user;
REVOKE ALL ON DATABASE $name FROM PUBLIC;
SQL
}

create_db user_lille  user_lille  "$USER_LILLE_DB_PASSWORD"
create_db store_lille store_lille "$STORE_LILLE_DB_PASSWORD"
create_db order_lille order_lille "$ORDER_LILLE_DB_PASSWORD"

if [ "$enable_paris" -eq 1 ]; then
  create_db user_paris  user_paris  "$USER_PARIS_DB_PASSWORD"
  create_db store_paris store_paris "$STORE_PARIS_DB_PASSWORD"
  create_db order_paris order_paris "$ORDER_PARIS_DB_PASSWORD"
fi
