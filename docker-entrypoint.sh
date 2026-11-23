#!/bin/sh
set -e

npx --no-install sequelize-cli db:migrate
npx --no-install sequelize-cli db:seed:all
if [ -n "$MONGO_URI" ]; then
  node features/learning/seed-materials.js
fi
exec node server.js
