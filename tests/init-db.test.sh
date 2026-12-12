#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
init_script="$script_dir/../db/init-db.sh"

psql() {
  local line
  while IFS= read -r line; do
    case "$line" in
      "CREATE DATABASE "*) printf '%s\n' "$line" ;;
    esac
  done
}

run_init() (
  export POSTGRES_USER=example
  export USER_LILLE_DB_PASSWORD=test STORE_LILLE_DB_PASSWORD=test ORDER_LILLE_DB_PASSWORD=test
  unset USER_PARIS_DB_PASSWORD STORE_PARIS_DB_PASSWORD ORDER_PARIS_DB_PASSWORD

  case "$1" in
    paris)
      export USER_PARIS_DB_PASSWORD=test STORE_PARIS_DB_PASSWORD=test ORDER_PARIS_DB_PASSWORD=test
      ;;
    missing-user|missing-store|missing-order)
      export USER_PARIS_DB_PASSWORD=test STORE_PARIS_DB_PASSWORD=test ORDER_PARIS_DB_PASSWORD=test
      case "$1" in
        missing-user) unset USER_PARIS_DB_PASSWORD ;;
        missing-store) unset STORE_PARIS_DB_PASSWORD ;;
        missing-order) unset ORDER_PARIS_DB_PASSWORD ;;
      esac
      ;;
  esac

  source "$init_script"
)

lille_expected="$(printf '%s\n' \
  'CREATE DATABASE user_lille OWNER user_lille;' \
  'CREATE DATABASE store_lille OWNER store_lille;' \
  'CREATE DATABASE order_lille OWNER order_lille;')"
paris_expected="$(printf '%s\n%s\n%s\n%s' "$lille_expected" \
  'CREATE DATABASE user_paris OWNER user_paris;' \
  'CREATE DATABASE store_paris OWNER store_paris;' \
  'CREATE DATABASE order_paris OWNER order_paris;')"

if [[ "$(run_init lille)" != "$lille_expected" ]]; then
  echo "Échec : initialisation Lille inattendue." >&2
  exit 1
fi

if [[ "$(run_init paris)" != "$paris_expected" ]]; then
  echo "Échec : initialisation Paris inattendue." >&2
  exit 1
fi

for scenario in missing-user missing-store missing-order; do
  if output="$(run_init "$scenario" 2>/dev/null)"; then
    echo "Échec : configuration Paris incomplète acceptée ($scenario)." >&2
    exit 1
  fi
  if [[ -n "$output" ]]; then
    echo "Échec : une base a été créée avant la validation ($scenario)." >&2
    exit 1
  fi
done

echo "Initialisation des bases : tests réussis."
