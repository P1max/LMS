const MailComposer = require('nodemailer/lib/mail-composer');

// Отправка через Gmail API по HTTPS: на бесплатных хостингах SMTP-порты закрыты, а порт 443 открыт.
// Доступ — OAuth refresh-токен владельца ящика (получается один раз: npm run gmail:token).
const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN } = process.env;
const gmailConfigured = Boolean(GMAIL_CLIENT_ID && GMAIL_CLIENT_SECRET && GMAIL_REFRESH_TOKEN);
let token = null;

async function accessToken() {
  if (token && token.expires > Date.now() + 60_000) return token.value;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: GMAIL_CLIENT_ID, client_secret: GMAIL_CLIENT_SECRET,
      refresh_token: GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(8000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.access_token) {
    throw Object.assign(new Error(`Gmail OAuth ${response.status} ${body.error || ''}`.trim()), { code: 'GMAIL_AUTH' });
  }
  token = { value: body.access_token, expires: Date.now() + (body.expires_in || 3600) * 1000 };
  return token.value;
}

// Письмо в формате RFC 822, закодированное base64url, как требует users.messages.send.
async function rawMessage({ from, to, subject, text }) {
  const message = await new MailComposer({ from, to, subject, text, textEncoding: 'base64' }).compile().build();
  return message.toString('base64url');
}

async function sendViaGmail(mail) {
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: await rawMessage(mail) }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Object.assign(new Error(`Gmail HTTP ${response.status}`), { code: `GMAIL_${response.status}` });
}

module.exports = { gmailConfigured, sendViaGmail, rawMessage };
