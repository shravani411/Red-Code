'use strict';
const path = require('node:path');

const port = Number(process.env.PORT || 3000);
const env = process.env;

module.exports = {
  port,
  host: env.HOST || '0.0.0.0',
  dataDir: env.DATA_DIR || path.join(__dirname, '..', 'data'),
  // Public address used inside QR codes and links.
  baseUrl: (env.BASE_URL || 'http://localhost:' + port).replace(/\/$/, ''),
  // DEMO_MODE=1 shows one-time codes on screen. Set DEMO_MODE=0 for anything real.
  demoMode: env.DEMO_MODE !== '0',
  // Set to 1 only behind a proxy you control that sets X-Forwarded-For.
  trustProxy: env.TRUST_PROXY === '1',
  // Set to 1 when the site is served over HTTPS.
  secureCookies: env.SECURE_COOKIES === '1',
  adminEmail: (env.ADMIN_EMAIL || 'admin@redcode.demo').toLowerCase(),
  alertWebhookUrl: env.ALERT_WEBHOOK_URL || '',
  otpWebhookUrl: env.OTP_WEBHOOK_URL || '',
  // Session idle limits in minutes.
  idleMinutes: { patient: 10, doctor: 15, nurse: 15, desk: 15, admin: 15 },
  absoluteSessionHours: 8,
  accessMinutes: 30
};
