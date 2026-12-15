import nodemailer from 'nodemailer';

// SMTP settings come from the environment (see .env.example). With a Gmail account, use an "App password"
// (Google Account -> Security -> 2-Step Verification -> App passwords), never the normal account password.
export function isMailConfigured() {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  return Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);
}

let cached;
function transport() {
  if (!cached) {
    const port = Number(process.env.SMTP_PORT) || 465;
    cached = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return cached;
}

// Throws on failure; callers decide what the customer is told.
export async function sendMail({ to, subject, text }) {
  const from = process.env.SMTP_FROM || `Janai <${process.env.SMTP_USER}>`;
  await transport().sendMail({ from, to, subject, text });
}
