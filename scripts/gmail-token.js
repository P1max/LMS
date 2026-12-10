// Однократно получает refresh-токен Gmail для отправки писем сайтом.
// Запуск: GMAIL_CLIENT_ID=... GMAIL_CLIENT_SECRET=... npm run gmail:token
// Откроется ссылка Google: войдите в ящик-отправитель и разрешите «Отправлять письма от вашего имени».
const http = require('node:http');

const { GMAIL_CLIENT_ID: clientId, GMAIL_CLIENT_SECRET: clientSecret } = process.env;
if (!clientId || !clientSecret) {
  console.error('Задайте GMAIL_CLIENT_ID и GMAIL_CLIENT_SECRET из Google Cloud (OAuth-клиент типа «Desktop app»).');
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const code = url.searchParams.get('code');
  if (!code) { res.end(url.searchParams.get('error') || 'Нет кода авторизации'); return; }
  const redirectUri = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
  });
  const body = await response.json();
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  if (!body.refresh_token) {
    res.end('Google не выдал refresh-токен, смотрите терминал.');
    console.error('Ответ Google:', body);
  } else {
    res.end('Готово, вернитесь в терминал.');
    console.log(`\nGMAIL_REFRESH_TOKEN=${body.refresh_token}\n\nДобавьте это значение в переменные окружения Render. Никому его не показывайте.`);
  }
  server.close();
});

server.listen(0, '127.0.0.1', () => {
  const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  auth.search = new URLSearchParams({
    client_id: clientId, redirect_uri: `http://127.0.0.1:${server.address().port}`, response_type: 'code',
    scope: 'https://www.googleapis.com/auth/gmail.send', access_type: 'offline', prompt: 'consent',
  });
  console.log(`Откройте ссылку в браузере и войдите в Gmail-отправитель:\n\n${auth}\n`);
});
