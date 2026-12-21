'use strict';
// Sending codes and alerts. Alerts are always written to the database first.
// In demo mode they are shown in the app. Add a real provider by setting
// ALERT_WEBHOOK_URL and OTP_WEBHOOK_URL (a function that forwards to your SMS or email service),
// or replace sendAlert and sendOtp below.
const cfg = require('./config');
const { db } = require('./store');

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
}

function sendAlert(row) {
  if (!cfg.alertWebhookUrl) {
    db.prepare('UPDATE alerts SET delivered_at = ?, channel = ? WHERE id = ?').run(Date.now(), 'demo', row.id);
    return;
  }
  post(cfg.alertWebhookUrl, { to: row.to_phone, name: row.to_name, text: row.text, kind: row.kind })
    .then(() => db.prepare('UPDATE alerts SET delivered_at = ?, channel = ? WHERE id = ?').run(Date.now(), 'webhook', row.id))
    .catch((e) => { console.error('alert delivery failed:', e.message); });
}

async function sendOtp(email, code) {
  if (cfg.otpWebhookUrl) { await post(cfg.otpWebhookUrl, { to: email, text: 'Your RED CODE code is ' + code + '. It expires in 5 minutes.' }); return 'webhook'; }
  if (!cfg.demoMode) console.warn('[otp] no OTP_WEBHOOK_URL set. Code for ' + email + ': ' + code);
  return 'demo';
}

module.exports = { sendAlert, sendOtp };
