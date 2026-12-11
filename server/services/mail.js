const nodemailer = require('nodemailer');
const { fail } = require('../features/academic/store');

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM, SMTP_TLS_MODE } = process.env;
const transport = SMTP_HOST && SMTP_FROM ? nodemailer.createTransport({
  host: SMTP_HOST, port: Number(SMTP_PORT || 587),
  secure: SMTP_TLS_MODE === 'tls',
  requireTLS: SMTP_TLS_MODE === 'starttls',
  ignoreTLS: SMTP_TLS_MODE === 'plain',
  auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined,
  connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000,
}) : null;

const { gmailConfigured, sendViaGmail } = require('./gmail');
const gmail = !SMTP_HOST && gmailConfigured && SMTP_FROM;
const mailOptional = process.env.MAIL_OPTIONAL === 'true';

function checkMailConfig() {
  if (gmail || (mailOptional && !SMTP_HOST)) return;
  if (process.env.NODE_ENV === 'production' && (!transport || !['plain', 'tls', 'starttls'].includes(SMTP_TLS_MODE))) {
    throw new Error('Set SMTP_HOST, SMTP_FROM and SMTP_TLS_MODE');
  }
  if (process.env.REQUIRE_SMTP_TLS === 'true' && SMTP_TLS_MODE === 'plain') {
    throw new Error('Production SMTP requires tls or starttls');
  }
}

function requireMail() {
  if (!transport && !gmail) fail(503, 'Отправка писем временно недоступна');
}

function sendMail(email, subject, text) {
  requireMail();
  // Зона .test зарезервирована и недоставима: демо-аккаунты на живом сайте не должны слать отказы в ящик отправителя.
  if (gmail && email.endsWith('.test')) return console.log(`Письмо для демо-адреса ${email} пропущено`);
  if (gmail) return sendViaGmail({ from: SMTP_FROM, to: email, subject, text });
  return transport.sendMail({ from: SMTP_FROM, to: { address: email, name: '' }, subject, text });
}

module.exports = { checkMailConfig, mailConfigured: Boolean(transport || gmail), requireMail, sendMail };
