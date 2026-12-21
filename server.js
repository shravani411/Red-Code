'use strict';
// RED CODE MVP server. No dependencies. Needs Node 22.13 or newer (uses node:sqlite).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cfg = require('./lib/config');
const store = require('./lib/store');
const T = require('./lib/terms');
const { cleanProfile, str, fail, EMAIL, PHONE, TOKEN } = require('./lib/validate');
const { scanText } = require('./lib/scan');
const { hit } = require('./lib/limits');
const notify = require('./lib/notify');
const { db } = store;

const REASONS = ['Patient unconscious, cannot respond', 'Major trauma, history unknown', 'Cardiac arrest', 'Seizure or altered consciousness'];
const STAFF_ROLES = ['doctor', 'nurse', 'desk'];
const PUBLIC_DIR = path.join(__dirname, 'public');
const COOKIE = 'rc_sid';

/* ---------- small helpers ---------- */
const now = () => Date.now();
const lower = (s) => String(s).toLowerCase();
function send(res, status, body, headers) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, Object.assign({ 'content-length': Buffer.byteLength(data) }, headers));
  res.end(data);
}
const json = (res, status, obj, extra) => send(res, status, obj, Object.assign({ 'content-type': 'application/json; charset=utf-8' }, extra));
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
const istTime = (t) => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) + ' IST';
const durText = (s) => { s = Math.max(0, Math.round(s)); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + (s % 60) + ' s' : ''); };

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}
function cookieHeader(value, maxAgeSec) {
  return COOKIE + '=' + value + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + maxAgeSec + (cfg.secureCookies ? '; Secure' : '');
}
function clientIp(req) {
  if (cfg.trustProxy) { const f = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim(); if (f) return f; }
  return req.socket.remoteAddress || 'unknown';
}

function readBody(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) { reject(httpError(413, 'Request is too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(v && typeof v === 'object' ? v : {}); }
      catch (e) { reject(httpError(400, 'Request is not valid JSON')); }
    });
    req.on('error', reject);
  });
}

/* ---------- sessions ---------- */
function sessionFor(req) {
  const tok = parseCookies(req)[COOKIE];
  if (!tok || !/^[A-Za-z0-9_-]{20,80}$/.test(tok)) return null;
  const id = store.sha256(tok);
  const s = db.prepare('SELECT s.created_at AS s_created, s.last_seen AS s_seen, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?').get(id);
  if (!s) return null;
  const idle = (cfg.idleMinutes[s.role] || 10) * 60000, t = now();
  if (t - s.s_seen > idle || t - s.s_created > cfg.absoluteSessionHours * 3600000 || s.status === 'disabled') {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
    return null;
  }
  if (t - s.s_seen > 15000) db.prepare('UPDATE sessions SET last_seen = ? WHERE id = ?').run(t, id);
  return { sid: id, user: { id: s.id, role: s.role, email: s.email, name: s.name, status: s.status, phone: s.phone, cred_id: s.cred_id, hospital: s.hospital } };
}
function startSession(res, userId) {
  const tok = store.randToken(32);
  db.prepare('INSERT INTO sessions (id, user_id, created_at, last_seen) VALUES (?,?,?,?)').run(store.sha256(tok), userId, now(), now());
  res.setHeader('set-cookie', cookieHeader(tok, cfg.absoluteSessionHours * 3600));
}
const publicUser = (u) => ({ id: u.id, role: u.role, email: u.email, name: u.name, status: u.status, hospital: u.hospital, cred_id: u.cred_id });

/* ---------- alerts to emergency contacts ---------- */
function alertContacts(patientId, kind, text) {
  const p = store.getProfile(patientId);
  if (!p) return;
  for (const c of p.data.contacts) {
    const r = db.prepare('INSERT INTO alerts (patient_id, to_name, to_phone, kind, text, created_at) VALUES (?,?,?,?,?,?)').run(patientId, c[0], c[1], kind, text, now());
    notify.sendAlert({ id: Number(r.lastInsertRowid), to_name: c[0], to_phone: c[1], kind, text });
  }
}
const firstName = (d) => (d.name || 'The patient').split(' ')[0];

/* ---------- break-glass grants ---------- */
function closeGrant(row, why) {
  const t = why === 'expired' ? row.expires_at : now();
  const result = why === 'expired' ? 'Opened, expired after ' + cfg.accessMinutes + ' minutes' : 'Opened, closed by staff';
  const r = db.prepare('UPDATE access_log SET t1 = ?, result = ? WHERE id = ? AND t1 IS NULL').run(t, result, row.id);
  if (r.changes && row.patient_id) {
    const p = store.getProfile(row.patient_id);
    if (p) alertContacts(row.patient_id, 'closed', 'RED CODE: access to ' + firstName(p.data) + "'s emergency record ended after " + durText((t - row.t0) / 1000) + '. Hospital: ' + row.hospital + '.');
    store.audit('staff:' + row.staff_id, 'grant ' + row.id + ' ended (' + why + ')');
  }
}
function sweepExpired() {
  for (const r of db.prepare("SELECT * FROM access_log WHERE kind = 'open' AND t1 IS NULL AND expires_at <= ?").all(now())) closeGrant(r, 'expired');
}
const sweeper = setInterval(sweepExpired, 30000); sweeper.unref();

function summaryFor(d, scope) {
  if (scope === 'clinical') return d;
  return { kind: d.kind, id: d.id, name: d.name, age: d.age, bg: 'Unknown', lang: d.lang, allergies: [], surgeries: [], implants: [], conditions: [], meds: [], contacts: d.contacts, src: {}, restricted: true };
}
const scopeOf = (role) => (role === 'desk' ? 'admin' : 'clinical');

/* ---------- route table ---------- */
const routes = [];
function route(method, pattern, opts, handler) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:([a-z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, opts, handler });
}
const PUB = { auth: 'public' }, PATIENT = { auth: ['patient'] }, STAFF = { auth: STAFF_ROLES }, ADMIN = { auth: ['admin'] };

route('GET', '/api/health', PUB, (c) => ({ ok: true }));
route('GET', '/api/config', PUB, () => ({ demoMode: cfg.demoMode, reasons: REASONS, baseUrl: cfg.baseUrl, accessMinutes: cfg.accessMinutes }));
route('GET', '/api/me', PUB, (c) => ({ user: c.session ? publicUser(c.session.user) : null }));

/* sign up and sign in with a one-time code */
route('POST', '/api/auth/otp/request', PUB, async (c) => {
  const b = c.body, ip = c.ip;
  if (!hit('otp-ip:' + ip, 20, 3600000)) throw httpError(429, 'Too many requests. Try again later.');
  const email = typeof b.email === 'string' ? lower(b.email.trim()) : '';
  if (!EMAIL.test(email)) throw httpError(400, 'Enter a valid email address');
  if (!hit('otp-em:' + email, 5, 900000)) throw httpError(429, 'Too many codes requested. Wait a few minutes.');
  const purpose = b.purpose === 'signup' ? 'signup' : 'login';
  const generic = { ok: true, message: 'If the details are valid, a one-time code has been sent.' };
  let payload = {};
  const existing = db.prepare('SELECT id, status FROM users WHERE email = ?').get(email);
  if (purpose === 'signup') {
    const role = b.role;
    if (!['patient', ...STAFF_ROLES].includes(role)) throw httpError(400, 'Choose who you are');
    const name = str(b.name, 80); if (!name) throw httpError(400, 'Enter your full name');
    const phone = str(b.phone, 24); if (!phone || !PHONE.test(phone)) throw httpError(400, 'Enter a valid phone number');
    payload = { role, name, phone };
    if (role === 'patient') {
      payload.kind = b.patientType === 'VS' ? 'VS' : 'IN';
      payload.lang = T.LANGNAME[b.lang] ? b.lang : (payload.kind === 'VS' ? 'en' : 'hi');
    } else {
      const cred = str(b.credId, 40), hosp = str(b.hospital, 80);
      if (!cred || !/^[A-Za-z0-9-]+$/.test(cred)) throw httpError(400, 'Enter your registry or hospital ID (letters, numbers, dashes)');
      if (!hosp) throw httpError(400, 'Enter your hospital');
      payload.credId = cred; payload.hospital = hosp;
    }
    if (existing) return Object.assign({}, generic, cfg.demoMode ? { hint: 'Demo mode: this email already has an account. Use Sign in.' } : {});
  } else if (!existing || existing.status === 'rejected' || existing.status === 'disabled') {
    return Object.assign({}, generic, cfg.demoMode ? { hint: 'Demo mode: no code means this email has no active account.' } : {});
  }
  const code = String(crypto.randomInt(100000, 1000000));
  db.prepare('UPDATE otps SET used = 1 WHERE email = ? AND used = 0').run(email);
  db.prepare('INSERT INTO otps (email, purpose, code_hash, payload, expires_at, created_at) VALUES (?,?,?,?,?,?)')
    .run(email, purpose, store.hmac(email + '|' + code), JSON.stringify(payload), now() + 300000, now());
  try { await notify.sendOtp(email, code); } catch (e) { console.error('otp send failed:', e.message); }
  return Object.assign({}, generic, cfg.demoMode ? { demoCode: code } : {});
});

route('POST', '/api/auth/otp/verify', PUB, (c) => {
  const b = c.body;
  if (!hit('otp-v:' + c.ip, 30, 900000)) throw httpError(429, 'Too many attempts. Try again later.');
  const email = typeof b.email === 'string' ? lower(b.email.trim()) : '';
  const code = typeof b.code === 'string' ? b.code.trim() : '';
  const bad = httpError(400, 'That code is not valid or has expired');
  if (!EMAIL.test(email) || !/^\d{6}$/.test(code)) throw bad;
  const row = db.prepare('SELECT * FROM otps WHERE email = ? AND used = 0 ORDER BY id DESC LIMIT 1').get(email);
  if (!row || row.expires_at < now()) throw bad;
  if (row.tries >= 3) { db.prepare('UPDATE otps SET used = 1 WHERE id = ?').run(row.id); throw bad; }
  if (!store.safeEqual(store.hmac(email + '|' + code), row.code_hash)) {
    db.prepare('UPDATE otps SET tries = tries + 1, used = CASE WHEN tries + 1 >= 3 THEN 1 ELSE used END WHERE id = ?').run(row.id);
    throw httpError(400, row.tries + 1 >= 3 ? 'Too many wrong codes. Request a new one.' : 'That code is not right. ' + (2 - row.tries) + ' tries left.');
  }
  db.prepare('UPDATE otps SET used = 1 WHERE id = ?').run(row.id);
  let user;
  if (row.purpose === 'signup') {
    const p = JSON.parse(row.payload);
    try {
      db.exec('BEGIN');
      const status = p.role === 'patient' ? 'active' : 'pending';
      const r = db.prepare('INSERT INTO users (role, email, phone, name, status, cred_id, hospital, created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(p.role, email, p.phone, p.name, status, p.credId || '', p.hospital || '', now());
      const uid = Number(r.lastInsertRowid);
      if (p.role === 'patient') {
        const prof = store.newProfile(p.kind); prof.name = p.name; prof.lang = p.lang;
        if (p.kind === 'VS') prof.id = 'VHP-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        store.createProfile(uid, prof);
      }
      db.exec('COMMIT');
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
      store.audit('user:' + uid, 'signed up as ' + p.role);
    } catch (e) { try { db.exec('ROLLBACK'); } catch (x) { /* nothing to undo */ } throw httpError(409, 'Could not create the account. Try signing in.'); }
  } else {
    user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || user.status === 'rejected' || user.status === 'disabled') throw bad;
    store.audit('user:' + user.id, 'signed in');
  }
  startSession(c.res, user.id);
  return { user: publicUser(user) };
});

route('POST', '/api/auth/logout', PUB, (c) => {
  if (c.session) db.prepare('DELETE FROM sessions WHERE id = ?').run(c.session.sid);
  c.res.setHeader('set-cookie', cookieHeader('', 0));
  return { ok: true };
});

/* what a person sees when they scan the QR without signing in as staff */
route('POST', '/api/public/scan', PUB, (c) => {
  const token = typeof c.body.token === 'string' ? c.body.token : '';
  if (!TOKEN.test(token)) return { ok: true };
  if (c.session && STAFF_ROLES.includes(c.session.user.role)) return { ok: true, staff: c.session.user.status === 'active' };
  if (!hit('scan-ip:' + c.ip, 30, 3600000)) return { ok: true };
  const pr = store.profileByToken(token);
  if (!pr) return { ok: true };
  if (hit('scan:' + token, 1, 60000)) {
    db.prepare("INSERT INTO access_log (patient_id, kind, staff_name, role, cred, hospital, viewed, result, t0, t1) VALUES (?, 'bystander', 'Unverified person', 'Bystander', 'None, not signed in', 'Unknown', 'Nothing', 'Locked, nothing shown', ?, ?)")
      .run(pr.userId, now(), now());
    if (hit('scan-alert:' + token, 1, 600000)) {
      alertContacts(pr.userId, 'bystander', 'RED CODE alert: ' + firstName(pr.data) + "'s emergency pass was scanned at " + istTime(now()) + ' by someone who is not signed in as medical staff. No information was shown.');
    }
  }
  return { ok: true };
});

/* ---------- patient ---------- */
route('GET', '/api/patient/profile', PATIENT, (c) => {
  const p = store.getProfile(c.user.id);
  return { profile: p.data, token: p.token, url: cfg.baseUrl + '/p/' + p.token, email: c.user.email };
});
route('PUT', '/api/patient/profile', PATIENT, (c) => {
  const cur = store.getProfile(c.user.id);
  const clean = cleanProfile(c.body.profile, cur.data.kind);
  store.putProfile(c.user.id, clean);
  store.audit('user:' + c.user.id, 'profile updated');
  return { ok: true, profile: clean };
});
route('POST', '/api/patient/scan-text', PATIENT, (c) => {
  const text = typeof c.body.text === 'string' ? c.body.text.slice(0, 200000) : '';
  const name = str(c.body.name || 'Pasted text', 100) || 'Pasted text';
  if (!text.trim()) throw httpError(400, 'Paste some text from the report');
  const items = scanText(text, store.getProfile(c.user.id).data);
  db.prepare('INSERT INTO docs (user_id, name, found, created_at) VALUES (?,?,?,?)').run(c.user.id, name, items.length, now());
  return { items };
});
route('GET', '/api/patient/docs', PATIENT, (c) => ({ docs: db.prepare('SELECT id, name, found, created_at FROM docs WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(c.user.id) }));
route('GET', '/api/patient/access', PATIENT, (c) => {
  sweepExpired();
  const rows = db.prepare('SELECT * FROM access_log WHERE patient_id = ? ORDER BY t0 DESC LIMIT 300').all(c.user.id);
  return { access: rows.map((r) => ({ id: r.id, kind: r.kind, who: r.staff_name, role: r.role, cred: r.cred, hospital: r.hospital, reason: r.reason, viewed: r.viewed, result: r.result || 'Still open', t0: r.t0, t1: r.t1, dur: r.t1 ? Math.round((r.t1 - r.t0) / 1000) : null })) };
});
route('GET', '/api/patient/alerts', PATIENT, (c) => ({ alerts: db.prepare('SELECT id, to_name, to_phone, kind, text, created_at, delivered_at, channel FROM alerts WHERE patient_id = ? ORDER BY id DESC LIMIT 300').all(c.user.id) }));
route('POST', '/api/patient/pass/rotate', PATIENT, (c) => {
  const t = store.randToken(16);
  db.prepare('UPDATE profiles SET token = ? WHERE user_id = ?').run(t, c.user.id);
  store.audit('user:' + c.user.id, 'pass code replaced');
  return { token: t, url: cfg.baseUrl + '/p/' + t };
});
route('GET', '/api/patient/export', PATIENT, (c) => {
  const p = store.getProfile(c.user.id);
  return { exportedAt: new Date().toISOString(), account: publicUser(c.user), profile: p.data,
    access: db.prepare('SELECT kind, staff_name, role, hospital, reason, viewed, result, t0, t1 FROM access_log WHERE patient_id = ?').all(c.user.id),
    alerts: db.prepare('SELECT to_name, kind, text, created_at FROM alerts WHERE patient_id = ?').all(c.user.id),
    docs: db.prepare('SELECT name, found, created_at FROM docs WHERE user_id = ?').all(c.user.id) };
});
route('DELETE', '/api/patient/account', PATIENT, (c, res) => {
  if (c.body.confirm !== 'DELETE') throw httpError(400, 'Type DELETE to confirm');
  db.prepare('DELETE FROM users WHERE id = ?').run(c.user.id);
  store.audit('user:' + c.user.id, 'account and data erased');
  c.res.setHeader('set-cookie', cookieHeader('', 0));
  return { ok: true };
});

/* ---------- medical staff ---------- */
function requireActiveStaff(user) {
  if (user.status === 'pending') throw httpError(403, 'Your registration is waiting for approval by the hospital admin');
  if (user.status !== 'active') throw httpError(403, 'Your account is not active');
}
function extractToken(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  const m = s.match(/\/p\/([A-Za-z0-9_-]{16,64})\/?(?:[?#].*)?$/);
  const t = m ? m[1] : s;
  return TOKEN.test(t) ? t : null;
}
route('POST', '/api/staff/open', STAFF, (c) => {
  const u = c.user; requireActiveStaff(u);
  if (!hit('open:' + u.id, 30, 3600000)) throw httpError(429, 'Too many openings this hour');
  const token = extractToken(c.body.token);
  const reason = REASONS[Number(c.body.reason)];
  if (!reason) throw httpError(400, 'Choose a reason. It is recorded before the record opens.');
  const pr = token && store.profileByToken(token);
  if (!pr) { store.audit('user:' + u.id, 'tried a pass code that does not exist'); throw httpError(404, 'No pass found for that code'); }
  const scope = scopeOf(u.role), t0 = now(), exp = t0 + cfg.accessMinutes * 60000;
  const viewed = scope === 'clinical' ? 'Emergency summary (allergies, surgeries, implants, medicines)' : 'Identity and emergency contacts only';
  const r = db.prepare("INSERT INTO access_log (patient_id, kind, staff_id, staff_name, role, cred, hospital, reason, viewed, t0, expires_at) VALUES (?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(pr.userId, u.id, u.name, u.role[0].toUpperCase() + u.role.slice(1), 'ID ' + u.cred_id, u.hospital, reason, viewed, t0, exp);
  alertContacts(pr.userId, 'open', 'RED CODE alert: ' + firstName(pr.data) + "'s emergency record was opened at " + u.hospital + ' by ' + u.name + ' (' + u.role + ') at ' + istTime(t0) + '. Reason: ' + reason + '. No medical details are included in this message.');
  store.audit('user:' + u.id, 'break-glass opened grant ' + r.lastInsertRowid + ' (' + scope + ')');
  return { grantId: Number(r.lastInsertRowid), expiresAt: exp, scope, summary: summaryFor(pr.data, scope) };
});
route('GET', '/api/staff/grant/:id', STAFF, (c) => {
  requireActiveStaff(c.user);
  const row = db.prepare("SELECT * FROM access_log WHERE id = ? AND staff_id = ? AND kind = 'open'").get(Number(c.params.id), c.user.id);
  if (!row) throw httpError(404, 'Access not found');
  if (row.t1 || row.expires_at <= now()) { if (!row.t1) closeGrant(row, 'expired'); throw httpError(410, 'This access has ended'); }
  const p = row.patient_id && store.getProfile(row.patient_id);
  if (!p) throw httpError(410, 'This record is no longer available');
  return { grantId: row.id, expiresAt: row.expires_at, scope: scopeOf(c.user.role), summary: summaryFor(p.data, scopeOf(c.user.role)) };
});
route('POST', '/api/staff/grant/:id/close', STAFF, (c) => {
  const row = db.prepare("SELECT * FROM access_log WHERE id = ? AND staff_id = ? AND kind = 'open'").get(Number(c.params.id), c.user.id);
  if (!row) throw httpError(404, 'Access not found');
  if (!row.t1) closeGrant(row, row.expires_at <= now() ? 'expired' : 'closed');
  return { ok: true };
});
route('GET', '/api/staff/history', STAFF, (c) => {
  sweepExpired();
  const rows = db.prepare("SELECT id, reason, viewed, result, t0, t1, expires_at FROM access_log WHERE staff_id = ? AND kind = 'open' ORDER BY t0 DESC LIMIT 100").all(c.user.id);
  return { history: rows };
});

/* ---------- hospital admin ---------- */
route('GET', '/api/admin/staff', ADMIN, () => ({
  staff: db.prepare("SELECT id, role, name, email, phone, cred_id, hospital, status, created_at FROM users WHERE role IN ('doctor','nurse','desk') ORDER BY (status = 'pending') DESC, created_at DESC LIMIT 300").all()
}));
route('POST', '/api/admin/staff/:id/decision', ADMIN, (c) => {
  const d = c.body.decision;
  if (!['approve', 'reject', 'disable'].includes(d)) throw httpError(400, 'Choose approve, reject or disable');
  const u = db.prepare("SELECT id, role FROM users WHERE id = ? AND role IN ('doctor','nurse','desk')").get(Number(c.params.id));
  if (!u) throw httpError(404, 'Staff member not found');
  const status = d === 'approve' ? 'active' : d === 'reject' ? 'rejected' : 'disabled';
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, u.id);
  if (status !== 'active') db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  store.audit('user:' + c.user.id, d + ' staff ' + u.id);
  return { ok: true, status };
});
route('GET', '/api/admin/audit', ADMIN, () => ({
  chain: store.verifyAudit(),
  entries: db.prepare('SELECT id, t, actor, event, hash FROM audit ORDER BY id DESC LIMIT 100').all()
}));

/* ---------- static files ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function serveStatic(req, res, pathname) {
  let file;
  if (pathname === '/' || /^\/p\/[A-Za-z0-9_-]{1,64}\/?$/.test(pathname)) file = 'index.html';
  else if (pathname === '/terms.js') {
    const body = 'window.TERMS=' + JSON.stringify(Object.assign(T.publicTerms(), { REASONS })) + ';';
    return send(res, 200, body, { 'content-type': MIME['.js'], 'cache-control': 'no-cache' });
  } else if (/^\/[A-Za-z0-9._-]+$/.test(pathname)) file = pathname.slice(1);
  else return send(res, 404, 'Not found', { 'content-type': 'text/plain' });
  const full = path.join(PUBLIC_DIR, file);
  if (!full.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return send(res, 404, 'Not found', { 'content-type': 'text/plain' });
  send(res, 200, fs.readFileSync(full), { 'content-type': MIME[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-cache' });
}

const SECURITY_HEADERS = {
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=()', 'cross-origin-opener-policy': 'same-origin'
};

async function handle(req, res) {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  if (cfg.secureCookies) res.setHeader('strict-transport-security', 'max-age=31536000');
  const url = new URL(req.url, 'http://x');
  const pathname = url.pathname;
  try {
    if (!pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') throw httpError(405, 'Method not allowed');
      return serveStatic(req, res, pathname);
    }
    res.setHeader('cache-control', 'no-store');
    if (!hit('ip:' + clientIp(req), 600, 60000)) throw httpError(429, 'Too many requests');
    const unsafe = req.method !== 'GET' && req.method !== 'HEAD';
    if (unsafe) {
      const origin = req.headers.origin;
      if (origin) { let h = ''; try { h = new URL(origin).host; } catch (e) { /* bad origin */ } if (h !== req.headers.host) throw httpError(403, 'Blocked cross-site request'); }
      if (req.headers['x-rc'] !== '1') throw httpError(403, 'Missing request header');
    }
    let found = null, params = {};
    for (const r of routes) {
      const m = r.re.exec(pathname);
      if (m && r.method === req.method) { found = r; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); break; }
    }
    if (!found) {
      if (routes.some((r) => r.re.test(pathname))) throw httpError(405, 'Method not allowed');
      throw httpError(404, 'Not found');
    }
    const session = sessionFor(req);
    if (found.opts.auth !== 'public') {
      if (!session) throw httpError(401, 'Please sign in');
      if (!found.opts.auth.includes(session.user.role)) throw httpError(403, 'Not allowed for your role');
    }
    const body = unsafe ? await readBody(req, 262144) : {};
    const out = await found.handler({ req, res, params, body, session, user: session && session.user, ip: clientIp(req) });
    json(res, 200, out);
  } catch (e) {
    if (e.status) return json(res, e.status, { error: e.message });
    console.error(e);
    json(res, 500, { error: 'Something went wrong' });
  }
}

function seedAdmin() {
  if (!db.prepare("SELECT id FROM users WHERE role = 'admin'").get()) {
    const r = db.prepare("INSERT INTO users (role, email, phone, name, status, hospital, created_at) VALUES ('admin', ?, '', 'Hospital admin', 'active', 'City General Hospital (demo)', ?)").run(cfg.adminEmail, now());
    store.audit('system', 'admin account created for ' + cfg.adminEmail + ' (id ' + r.lastInsertRowid + ')');
  }
}

function createServer() {
  seedAdmin();
  return http.createServer((req, res) => { handle(req, res); });
}

if (require.main === module) {
  const server = createServer();
  server.listen(cfg.port, cfg.host, () => {
    console.log('RED CODE MVP running at ' + cfg.baseUrl + (cfg.demoMode ? '  (demo mode: one-time codes are shown on screen)' : ''));
    console.log('Admin sign-in email: ' + cfg.adminEmail);
  });
  const stop = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}

module.exports = { createServer, sweepExpired, REASONS };
