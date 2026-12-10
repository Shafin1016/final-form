#!/usr/bin/env bash
# Runs the full test suite on a dev Mac: unit tests, SQL tests on a local throwaway Postgres, browser tests.
#   bash tools/local-test.sh [all|unit|sql|browser]     (npm run test:local)
# Postgres and the dev server are started only if not already running, and stopped again afterwards.
# Local only; CI (.github/workflows/test.yml) does not use this script.
# Overrides: FF_PGDATA (default ~/ff-pgtest), FF_PGPORT (5499), CHROME (browser binary).
set -euo pipefail
cd "$(dirname "$0")/.."
WHAT=${1:-all}
PGDATA_DIR=${FF_PGDATA:-$HOME/ff-pgtest}
PGPORT_LOCAL=${FF_PGPORT:-5499}
export LC_ALL=${LC_ALL:-en_US.UTF-8}   # Postgres refuses to start on macOS without a valid locale
CLEANUP=()
trap 'for c in "${CLEANUP[@]:-}"; do [ -n "$c" ] && eval "$c" || true; done' EXIT

run_unit() { echo "== unit"; npm test; }

run_sql() {
  echo "== sql"
  if ! command -v pg_ctl >/dev/null; then
    for d in /opt/homebrew/opt/postgresql@17/bin /opt/homebrew/opt/postgresql@16/bin /usr/local/opt/postgresql@17/bin; do
      [ -x "$d/pg_ctl" ] && { PATH="$d:$PATH"; break; }
    done
  fi
  command -v pg_ctl >/dev/null || { echo "Postgres not found: brew install postgresql@17" >&2; exit 1; }
  if [ ! -f "$PGDATA_DIR/PG_VERSION" ]; then
    echo "creating test cluster in $PGDATA_DIR"
    initdb -U postgres -A trust -D "$PGDATA_DIR" >/dev/null
  fi
  if ! pg_ctl -D "$PGDATA_DIR" status >/dev/null 2>&1; then
    pg_ctl -D "$PGDATA_DIR" -o "-p $PGPORT_LOCAL -k /tmp" -l "$PGDATA_DIR/pg.log" -w start >/dev/null
    CLEANUP+=("pg_ctl -D '$PGDATA_DIR' stop -m fast >/dev/null")
  fi
  # sql.test.sh creates the anon/authenticated/service_role roles (service_role with BYPASSRLS, as on Supabase)
  # in this local cluster only, and runs everything in a throwaway database it drops afterwards.
  PGHOST=/tmp PGPORT=$PGPORT_LOCAL PGUSER=postgres bash tests/sql.test.sh
}

find_chrome() {
  [ -n "${CHROME:-}" ] && { echo "$CHROME"; return; }
  local c
  c=$(ls -d "$HOME"/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-*/chrome-headless-shell 2>/dev/null | sort -V | tail -1)
  [ -z "$c" ] && c=$(ls -d "$HOME"/Library/Caches/ms-playwright/chromium-*/chrome-mac*/*.app/Contents/MacOS/* 2>/dev/null | sort -V | tail -1)
  [ -z "$c" ] && [ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ] && c="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  [ -z "$c" ] && c=$(command -v google-chrome chromium 2>/dev/null | head -1)
  echo "$c"
}

run_browser() {
  echo "== browser"
  local chrome; chrome=$(find_chrome)
  [ -n "$chrome" ] || { echo "No Chromium found: python3 -m pip install --user playwright && python3 -m playwright install chromium" >&2; exit 1; }
  echo "using $chrome"
  if ! curl -s -o /dev/null http://localhost:8790/; then
    bun tests/dev-server.ts >/dev/null 2>&1 &
    local pid=$!
    CLEANUP+=("kill $pid 2>/dev/null")
    for _ in $(seq 1 40); do curl -s -o /dev/null http://localhost:8790/ && break; sleep 0.25; done
  fi
  CHROME="$chrome" python3 tests/browser_test.py
  CHROME="$chrome" BASE=http://localhost:8790 python3 tests/practice_test.py
  CHROME="$chrome" BASE=http://localhost:8790 python3 tests/skip_test.py
  CHROME="$chrome" BASE=http://localhost:8790 python3 tests/versus_test.py
  CHROME="$chrome" BASE=http://localhost:8790 python3 tests/joint_test.py
  CHROME="$chrome" BASE=http://localhost:8790 python3 tests/mythic_test.py
  CHROME="$chrome" python3 tests/move_test.py
  CHROME="$chrome" python3 tests/devgate_test.py
}

case "$WHAT" in
  unit) run_unit ;;
  sql) run_sql ;;
  browser) run_browser ;;
  all) run_unit; run_sql; run_browser; echo "== all local tests passed" ;;
  *) echo "usage: $0 [all|unit|sql|browser]" >&2; exit 2 ;;
esac
