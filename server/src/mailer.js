// Minimal SMTP mailer. Fully optional — if SMTP_HOST isn't set in .env,
// every call below just logs and returns, so the rest of the app behaves
// identically whether or not email is configured.
let nodemailer;
try {
  nodemailer = require('nodemailer');
} catch {
  nodemailer = null;
}

function isConfigured() {
  return !!(nodemailer && process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

let transporter = null;
function getTransporter() {
  if (!isConfigured()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transporter;
}

async function sendMail({ to, subject, html }) {
  const t = getTransporter();
  if (!t || !to) {
    console.log(`[mailer] (not sent — SMTP not configured or no recipient) to=${to} subject="${subject}"`);
    return { sent: false };
  }
  try {
    await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, html });
    return { sent: true };
  } catch (e) {
    console.error('[mailer] send failed:', e.message);
    return { sent: false, error: e.message };
  }
}

function sendPassEmail(user, subjectName, percentage) {
  return sendMail({
    to: user.email,
    subject: `You passed ${subjectName} — GetCertified`,
    html: `<p>Hi ${user.name},</p><p>You scored <b>${percentage}%</b> on the <b>${subjectName}</b> assessment and passed. The practical task for this subject is now unlocked.</p><p>— GetCertified</p>`,
  });
}

function sendCertificateEmail(user, domainName) {
  return sendMail({
    to: user.email,
    subject: `Your ${domainName} certificate is ready — GetCertified`,
    html: `<p>Hi ${user.name},</p><p>Congratulations — you've completed every assessment and practical task in the <b>${domainName}</b> track. Your certificate of completion is now available to view and print from your dashboard.</p><p>— GetCertified</p>`,
  });
}

module.exports = { isConfigured, sendMail, sendPassEmail, sendCertificateEmail };
