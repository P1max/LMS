# Бесплатный хостинг: Render + MongoDB Atlas

Сайт — один Docker-контейнер (`deploy/render/Dockerfile`): nginx раздаёт React и проксирует `/api` и `/socket.io`
в Express. PostgreSQL и Redis (Key Value) создаёт Render по `render.yaml`, MongoDB — бесплатный кластер Atlas M0.

1. **MongoDB Atlas** (cloud.mongodb.com): кластер M0 → Database Access: пользователь с паролем →
   Network Access: `0.0.0.0/0` → Connect → Drivers: скопировать `mongodb+srv://…/lms_db?retryWrites=true&w=majority`.
2. **Render** (dashboard.render.com, вход через GitHub) → New → Blueprint → репозиторий LMS, ветка `coursework`.
   Ввести `MONGO_URI` (из шага 1) и `LMS_ADMIN_PASSWORD`. Поля почты (`SMTP_FROM`, `GMAIL_*`) можно оставить пустыми
   и заполнить позже в Environment — см. раздел «Почта через Gmail».
3. Когда сервис станет Live, наполнить базы демо-данными (один раз, с ноутбука, нужен Docker):
   Render → semester-db → Connect → External Database URL.

   ```bash
   HOSTED_DATABASE_URL='postgresql://…render.com/lms_db' HOSTED_MONGO_URI='mongodb+srv://…' HOSTED_ADMIN_PASSWORD='тот же пароль' npm run demo -- hosted
   ```

Ограничения бесплатного плана: сервис засыпает через 15 минут без запросов (первое открытие ~1 минута),
бесплатный PostgreSQL живёт 30 дней.

## Почта через Gmail

SMTP-порты на бесплатном Render закрыты, поэтому письма уходят через Gmail API по HTTPS от вашего ящика.
Без этих настроек не работает только регистрация по коду из письма.

1. console.cloud.google.com → создать проект → APIs & Services → Library → **Gmail API** → Enable.
2. APIs & Services → **OAuth consent screen**: тип External, название «Семестр», свой email; в Audience добавить
   себя в Test users, затем нажать **Publish app** (в режиме Testing токен перестаёт работать через 7 дней).
3. APIs & Services → **Credentials** → Create credentials → OAuth client ID → тип **Desktop app** → скопировать Client ID и Client secret.
4. На ноутбуке получить refresh-токен (Google предупредит «приложение не проверено» → Advanced → перейти):

   ```bash
   GMAIL_CLIENT_ID='…' GMAIL_CLIENT_SECRET='…' npm run gmail:token
   ```

5. В Render → semester-lms → Environment: `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`
   и `SMTP_FROM` = `Семестр <ваш_адрес@gmail.com>` (тот же ящик, в который входили на шаге 4).
