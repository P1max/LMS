const nodemailer = require('nodemailer');
const { fail } = require('../features/academic/store');

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM, SMTP_TLS_MODE, BREVO_API_KEY } = process.env;
const transport = SMTP_HOST && SMTP_FROM ? nodemailer.createTransport({
  host: SMTP_HOST, port: Number(SMTP_PORT || 587),
  secure: SMTP_TLS_MODE === 'tls',
  requireTLS: SMTP_TLS_MODE === 'starttls',
  ignoreTLS: SMTP_TLS_MODE === 'plain',
  auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined,
  connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000,
}) : null;

// На бесплатных хостингах SMTP-порты закрыты, поэтому письма можно отправлять через HTTPS API Brevo.
const brevo = !SMTP_HOST && BREVO_API_KEY && SMTP_FROM ? {
  name: SMTP_FROM.match(/^(.*?)\s*</)?.[1] || 'Семестр',
  email: SMTP_FROM.match(/<([^>]+)>/)?.[1] || SMTP_FROM,
} : null;
const mailOptional = process.env.MAIL_OPTIONAL === 'true';

async function sendViaBrevo(email, subject, text) {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sender: brevo, to: [{ email }], subject, textContent: text }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Object.assign(new Error(`Brevo HTTP ${response.status}`), { code: `BREVO_${response.status}` });
}

function checkMailConfig() {
  if (brevo || (mailOptional && !SMTP_HOST)) return;
  if (process.env.NODE_ENV === 'production' && (!transport || !['plain', 'tls', 'starttls'].includes(SMTP_TLS_MODE))) {
    throw new Error('Set SMTP_HOST, SMTP_FROM and SMTP_TLS_MODE');
  }
  if (process.env.REQUIRE_SMTP_TLS === 'true' && SMTP_TLS_MODE === 'plain') {
    throw new Error('Production SMTP requires tls or starttls');
  }
}

function requireMail() {
  if (!transport && !brevo) fail(503, 'Отправка писем временно недоступна');
}

function sendMail(email, subject, text) {
  requireMail();
  if (brevo) return sendViaBrevo(email, subject, text);
  return transport.sendMail({ from: SMTP_FROM, to: { address: email, name: '' }, subject, text });
}

module.exports = { checkMailConfig, mailConfigured: Boolean(transport || brevo), requireMail, sendMail };
