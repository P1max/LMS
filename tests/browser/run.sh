#!/usr/bin/env bash
set -euo pipefail

project="lms-e2e-$$"
compose=(docker compose --file docker-compose.yml --env-file /dev/null --project-name "$project")

export FRONTEND_PORT="${E2E_FRONTEND_PORT:-18099}"
export BACKEND_PORT="${E2E_BACKEND_PORT:-15099}"
export MAILPIT_PORT="${E2E_MAIL_PORT:-18033}"
export E2E_ORIGIN="http://127.0.0.1:$FRONTEND_PORT"
export E2E_MAIL_ORIGIN="http://127.0.0.1:$MAILPIT_PORT"
export POSTGRES_USER="lms"
export POSTGRES_DB="lms_test"
export LMS_ADMIN_EMAIL="admin@semester.test"
export LMS_SCHEDULE_TIMEZONE="Europe/Minsk"
export REGISTRATION_DOMAINS=""
export LMS_RATE_LIMIT_SCALE=20
POSTGRES_PASSWORD="$(node -p "require('node:crypto').randomBytes(18).toString('hex')")"
JWT_SECRET="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
LMS_ADMIN_PASSWORD="$(node -p "require('node:crypto').randomBytes(18).toString('hex')")"
export POSTGRES_PASSWORD JWT_SECRET LMS_ADMIN_PASSWORD

cleanup() {
  status=$?
  trap - EXIT
  if ! "${compose[@]}" down --volumes; then
    echo "Не удалось убрать тестовые контейнеры ($project)" >&2
    if [[ "$status" == 0 ]]; then status=1; fi
  fi
  for service in backend frontend; do
    if docker image inspect "$project-$service:latest" >/dev/null 2>&1; then
      docker image rm "$project-$service:latest"
    fi
  done
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

"${compose[@]}" up --build --wait --wait-timeout 120
npx --no-install playwright test "$@"
