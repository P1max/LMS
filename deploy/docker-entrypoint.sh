#!/bin/sh
set -e

npx --no-install sequelize-cli db:migrate
if [ "${LMS_SEED_DEMO:-1}" = "1" ]; then
  npx --no-install sequelize-cli db:seed:all
fi
if [ -n "$LMS_ADMIN_PASSWORD" ]; then
  node scripts/bootstrap-admin.js
fi
if [ "${LMS_SEED_DEMO:-1}" = "1" ] && [ -n "$MONGO_URI" ]; then
  node server/features/learning/seed-materials.js
fi
exec node server.js
