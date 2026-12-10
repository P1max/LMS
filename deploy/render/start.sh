#!/bin/sh
set -e
# Render передаёт публичный порт в PORT: его слушает nginx, Express работает на API_PORT внутри контейнера.
PUBLIC_PORT="${PORT:-10000}"
# Render сам сообщает публичный адрес сервиса; он нужен для проверки Origin и ссылок в письмах.
export APP_ORIGIN="${APP_ORIGIN:-$RENDER_EXTERNAL_URL}"
export PUBLIC_PORT API_PORT="${API_PORT:-3000}"
mkdir -p /run/nginx
envsubst '${PUBLIC_PORT} ${API_PORT}' < /etc/nginx/templates/lms.conf.template > /etc/nginx/http.d/default.conf
nginx
export PORT="$API_PORT"
exec sh deploy/docker-entrypoint.sh
