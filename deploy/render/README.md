# Бесплатный хостинг: Render + MongoDB Atlas

Сайт — один Docker-контейнер (`deploy/render/Dockerfile`): nginx раздаёт React и проксирует `/api` и `/socket.io`
в Express. PostgreSQL и Redis (Key Value) создаёт Render по `render.yaml`, MongoDB — бесплатный кластер Atlas M0.

1. **MongoDB Atlas** (cloud.mongodb.com): кластер M0 → Database Access: пользователь с паролем →
   Network Access: `0.0.0.0/0` → Connect → Drivers: скопировать `mongodb+srv://…/lms_db?retryWrites=true&w=majority`.
2. **Render** (dashboard.render.com, вход через GitHub) → New → Blueprint → репозиторий LMS, ветка `coursework`.
   Ввести `MONGO_URI` (из шага 1) и `LMS_ADMIN_PASSWORD`. `BREVO_API_KEY` можно оставить пустым.
3. Когда сервис станет Live, наполнить базы демо-данными (один раз, с ноутбука, нужен Docker):
   Render → semester-db → Connect → External Database URL.

   ```bash
   HOSTED_DATABASE_URL='postgresql://…render.com/lms_db' HOSTED_MONGO_URI='mongodb+srv://…' HOSTED_ADMIN_PASSWORD='тот же пароль' npm run demo -- hosted
   ```

Ограничения бесплатного плана: сервис засыпает через 15 минут без запросов (первое открытие ~1 минута),
бесплатный PostgreSQL живёт 30 дней. SMTP-порты на бесплатном Render закрыты, поэтому письма идут через
HTTPS API Brevo (`BREVO_API_KEY`); без ключа регистрация по коду недоступна, вход и всё остальное работают.
