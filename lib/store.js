'use strict';
// Database, encryption at rest and the tamper-evident audit chain.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const cfg = require('./config');

const memory = cfg.dataDir === ':memory:';
if (!memory) fs.mkdirSync(cfg.dataDir, { recursive: true, mode: 0o700 });

const db = new DatabaseSync(memory ? ':memory:' : path.join(cfg.dataDir, 'redcode.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('patient','doctor','nurse','desk','admin')),
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','pending','rejected','disabled')),
  cred_id TEXT NOT NULL DEFAULT '',
  hospital TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS otps (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL,
  purpose TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  expires_at INTEGER NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS otps_email ON otps(email);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  data BLOB NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS access_log (
  id INTEGER PRIMARY KEY,
  patient_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  staff_id INTEGER,
  staff_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  cred TEXT NOT NULL DEFAULT '',
  hospital TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  viewed TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT '',
  t0 INTEGER NOT NULL,
  t1 INTEGER,
  expires_at INTEGER
);
CREATE INDEX IF NOT EXISTS access_patient ON access_log(patient_id, t0);
CREATE INDEX IF NOT EXISTS access_staff ON access_log(staff_id, t0);
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY,
  patient_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  to_name TEXT NOT NULL,
  to_phone TEXT NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  delivered_at INTEGER,
  channel TEXT NOT NULL DEFAULT 'demo'
);
CREATE TABLE IF NOT EXISTS docs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  found INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY,
  t INTEGER NOT NULL,
  actor TEXT NOT NULL,
  event TEXT NOT NULL,
  prev TEXT NOT NULL,
  hash TEXT NOT NULL
);
`);

/* ---------- master key and encryption at rest ---------- */
function loadKey() {
  if (process.env.REDCODE_KEY) {
    const k = Buffer.from(process.env.REDCODE_KEY, 'base64');
    if (k.length !== 32) throw new Error('REDCODE_KEY must be 32 bytes, base64 encoded');
    return k;
  }
  if (memory) return crypto.randomBytes(32);
  const f = path.join(cfg.dataDir, 'master.key');
  if (fs.existsSync(f)) return Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'base64');
  const k = crypto.randomBytes(32);
  fs.writeFileSync(f, k.toString('base64'), { mode: 0o600 });
  return k;
}
const KEY = loadKey();

function encrypt(obj, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  c.setAAD(Buffer.from(String(aad)));
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}
function decrypt(buf, aad) {
  const b = Buffer.from(buf);
  const d = crypto.createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12));
  d.setAAD(Buffer.from(String(aad)));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hmac = (s) => crypto.createHmac('sha256', KEY).update(s).digest('hex');
const randToken = (n) => crypto.randomBytes(n).toString('base64url');
function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/* ---------- audit chain ---------- */
function audit(actor, event) {
  const last = db.prepare('SELECT hash FROM audit ORDER BY id DESC LIMIT 1').get();
  const prev = last ? last.hash : '0';
  const t = Date.now();
  const hash = sha256(prev + '|' + t + '|' + actor + '|' + event);
  db.prepare('INSERT INTO audit (t, actor, event, prev, hash) VALUES (?,?,?,?,?)').run(t, actor, event, prev, hash);
}
function verifyAudit() {
  let prev = '0', n = 0;
  for (const r of db.prepare('SELECT * FROM audit ORDER BY id').all()) {
    if (r.prev !== prev || r.hash !== sha256(prev + '|' + r.t + '|' + r.actor + '|' + r.event)) return { ok: false, brokenAt: r.id, entries: n };
    prev = r.hash; n++;
  }
  return { ok: true, entries: n };
}

/* ---------- profiles ---------- */
const newProfile = (kind) => ({
  kind, id: '', name: '', age: 0, bg: 'Unknown', allergies: [], surgeries: [], implants: [], conditions: [], meds: [], contacts: [], lang: 'hi', src: {}
});
function getProfile(userId) {
  const r = db.prepare('SELECT token, data, updated_at FROM profiles WHERE user_id = ?').get(userId);
  return r ? { token: r.token, updated_at: r.updated_at, data: decrypt(r.data, 'profile:' + userId) } : null;
}
function putProfile(userId, data) {
  db.prepare('UPDATE profiles SET data = ?, updated_at = ? WHERE user_id = ?').run(encrypt(data, 'profile:' + userId), Date.now(), userId);
}
function createProfile(userId, data) {
  db.prepare('INSERT INTO profiles (user_id, token, data, updated_at) VALUES (?,?,?,?)').run(userId, randToken(16), encrypt(data, 'profile:' + userId), Date.now());
}
function profileByToken(token) {
  const r = db.prepare('SELECT user_id, data FROM profiles WHERE token = ?').get(token);
  return r ? { userId: r.user_id, data: decrypt(r.data, 'profile:' + r.user_id) } : null;
}

module.exports = { db, encrypt, decrypt, sha256, hmac, randToken, safeEqual, audit, verifyAudit, newProfile, getProfile, putProfile, createProfile, profileByToken };
