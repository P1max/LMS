# Один контейнер для бесплатного Render: nginx раздаёт React и проксирует API и Socket.IO в Express,
# как в docker-compose.yml, только оба процесса живут рядом. Сборка из корня репозитория.
FROM node:24-alpine AS client
WORKDIR /client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
ENV VITE_API_URL=/api VITE_SOCKET_URL=/
RUN npm run build

FROM node:24-alpine
RUN apk add --no-cache nginx gettext
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN rm -rf client
COPY --from=client /client/dist /usr/share/nginx/html
COPY deploy/render/nginx.conf.template /etc/nginx/templates/lms.conf.template
ENV NODE_ENV=production PORT=10000 API_PORT=3000
EXPOSE 10000
CMD ["sh", "deploy/render/start.sh"]
