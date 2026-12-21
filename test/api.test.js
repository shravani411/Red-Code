'use strict';
process.env.DATA_DIR = ':memory:';
process.env.TRUST_PROXY = '1';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer, sweepExpired } = require('../server');
const store = require('../lib/store');

let base, server, ipN = 0;
test.before(async () => { server = createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port; });
test.after(() => { server.close(); });

class Client {
  constructor() { this.cookie = ''; this.ip = '10.0.' + Math.floor(++ipN / 250) + '.' + (ipN % 250); }
  async call(method, path, body, extra) {
    const r = await fetch(base + path, { method, headers: Object.assign({ 'content-type': 'application/json', 'x-rc': '1', 'x-forwarded-for': this.ip, cookie: this.cookie }, extra || {}), body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0];
    let j = null; try { j = await r.json(); } catch (e) { /* none */ }
    return { status: r.status, body: j, headers: r.headers };
  }
  async signup(email, extra) {
    const r = await this.call('POST', '/api/auth/otp/request', Object.assign({ email, purpose: 'signup', name: 'Test Person', phone: '+91 98000 11111', role: 'patient' }, extra));
    assert.equal(r.status, 200); assert.ok(r.body.demoCode, 'demo code returned');
    return this.call('POST', '/api/auth/otp/verify', { email, code: r.body.demoCode });
  }
  async login(email) {
    const r = await this.call('POST', '/api/auth/otp/request', { email, purpose: 'login' });
    assert.ok(r.body.demoCode, 'login code for ' + email);
    return this.call('POST', '/api/auth/otp/verify', { email, code: r.body.demoCode });
  }
}
const PROFILE = (name) => ({ name, age: 54, id: '91-4821-7364-0529', bg: 'B+', lang: 'de',
  allergies: [['PEN', 'ANA', 3]], surgeries: [['CHL', 2019]], implants: ['STN'], conditions: ['DM2'], meds: ['CLP'],
  contacts: [['Rahul (son)', '+91 98000 00001'], ['Sunita (sister)', '+91 98000 00002']], src: { 'a:PEN': 'S' } });

async function setupPatient(email) {
  const p = new Client(); assert.equal((await p.signup(email)).status, 200);
  const put = await p.call('PUT', '/api/patient/profile', { profile: PROFILE('Anita Deshmukh') }); assert.equal(put.status, 200, JSON.stringify(put.body));
  const got = await p.call('GET', '/api/patient/profile');
  return { p, token: got.body.token };
}
async function setupStaff(email, role, admin) {
  const s = new Client();
  assert.equal((await s.signup(email, { role, name: 'Dr Test', credId: 'HPR-MH-20481', hospital: 'City General Hospital' })).status, 200);
  if (admin) {
    const list = await admin.call('GET', '/api/admin/staff');
    const row = list.body.staff.find((x) => x.email === email);
    assert.equal(row.status, 'pending');
    assert.equal((await admin.call('POST', '/api/admin/staff/' + row.id + '/decision', { decision: 'approve' })).status, 200);
  }
  return s;
}
let adminClient;
async function admin() { if (!adminClient) { adminClient = new Client(); assert.equal((await adminClient.login('admin@redcode.demo')).status, 200); } return adminClient; }

test('sign-up needs a one-time code, and wrong codes are refused', async () => {
  const c = new Client();
  const r = await c.call('POST', '/api/auth/otp/request', { email: 'wrong@example.com', purpose: 'signup', name: 'A B', phone: '+91 98000 11111', role: 'patient' });
  const bad = await c.call('POST', '/api/auth/otp/verify', { email: 'wrong@example.com', code: r.body.demoCode === '111111' ? '222222' : '111111' });
  assert.equal(bad.status, 400);
  for (let i = 0; i < 2; i++) await c.call('POST', '/api/auth/otp/verify', { email: 'wrong@example.com', code: '000000' });
  const after = await c.call('POST', '/api/auth/otp/verify', { email: 'wrong@example.com', code: r.body.demoCode });
  assert.equal(after.status, 400, 'code is dead after 3 wrong tries');
  assert.equal((await c.call('GET', '/api/me')).body.user, null);
});

test('patient signs up, edits a profile, and cannot reach staff or admin routes', async () => {
  const { p } = await setupPatient('anita@example.com');
  const me = await p.call('GET', '/api/me'); assert.equal(me.body.user.role, 'patient');
  assert.equal((await p.call('POST', '/api/staff/open', { token: 'x'.repeat(22), reason: 0 })).status, 403);
  assert.equal((await p.call('GET', '/api/admin/staff')).status, 403);
  const bad = await p.call('PUT', '/api/patient/profile', { profile: Object.assign(PROFILE('X'), { allergies: [['<img>', 'ANA', 3]] }) });
  assert.equal(bad.status, 400);
  const bad2 = await p.call('PUT', '/api/patient/profile', { profile: Object.assign(PROFILE('X'), { bg: 'Z+' }) });
  assert.equal(bad2.status, 400);
});

test('profile is encrypted at rest', async () => {
  const { p } = await setupPatient('enc@example.com');
  const raw = store.db.prepare('SELECT data FROM profiles').all().map((r) => Buffer.from(r.data).toString('latin1')).join('');
  assert.ok(!raw.includes('Anita') && !raw.includes('Penicillin') && !raw.includes('PEN'));
});

test('no data without a signed-in staff member; pending staff are refused until approved', async () => {
  const { p, token } = await setupPatient('p1@example.com');
  const a = await admin();
  const anon = new Client();
  assert.equal((await anon.call('POST', '/api/staff/open', { token, reason: 0 })).status, 401);
  const doc = await setupStaff('doc1@example.com', 'doctor');
  const pend = await doc.call('POST', '/api/staff/open', { token, reason: 0 });
  assert.equal(pend.status, 403); assert.match(pend.body.error, /approval/);
  const list = await a.call('GET', '/api/admin/staff');
  const row = list.body.staff.find((x) => x.email === 'doc1@example.com');
  await a.call('POST', '/api/admin/staff/' + row.id + '/decision', { decision: 'approve' });
  const ok = await doc.call('POST', '/api/staff/open', { token, reason: 1 });
  assert.equal(ok.status, 200); assert.equal(ok.body.summary.allergies[0][0], 'PEN');
  assert.equal((await doc.call('POST', '/api/staff/open', { token, reason: 9 })).status, 400, 'reason is required');
});

test('front desk sees identity and contacts only, never clinical data', async () => {
  const { token } = await setupPatient('p2@example.com');
  const desk = await setupStaff('desk1@example.com', 'desk', await admin());
  const r = await desk.call('POST', '/api/staff/open', { token, reason: 0 });
  assert.equal(r.status, 200);
  const s = r.body.summary;
  assert.equal(s.allergies.length, 0); assert.equal(s.meds.length, 0); assert.equal(s.implants.length, 0); assert.equal(s.restricted, true);
  assert.ok(!JSON.stringify(r.body).includes('PEN') && !JSON.stringify(r.body).includes('CLP'));
  assert.equal(s.contacts.length, 2);
});

test('opening a record is logged, alerts the contacts, and the patient sees it', async () => {
  const { p, token } = await setupPatient('p3@example.com');
  const doc = await setupStaff('doc2@example.com', 'doctor', await admin());
  const o = await doc.call('POST', '/api/staff/open', { token: 'https://example.org/p/' + token, reason: 2 });
  assert.equal(o.status, 200);
  const acc = await p.call('GET', '/api/patient/access');
  assert.equal(acc.body.access.length, 1);
  assert.equal(acc.body.access[0].who, 'Dr Test'); assert.equal(acc.body.access[0].hospital, 'City General Hospital'); assert.equal(acc.body.access[0].reason, 'Cardiac arrest'); assert.equal(acc.body.access[0].result, 'Still open');
  const al = await p.call('GET', '/api/patient/alerts');
  assert.equal(al.body.alerts.length, 2, 'both contacts alerted');
  assert.ok(al.body.alerts.every((a) => !/Penicillin|\bPEN\b|stent|diabetes/.test(a.text)), 'no medical details in alerts');
  const close = await doc.call('POST', '/api/staff/grant/' + o.body.grantId + '/close');
  assert.equal(close.status, 200);
  assert.equal((await doc.call('GET', '/api/staff/grant/' + o.body.grantId)).status, 410, 'closed access cannot be read again');
  const al2 = await p.call('GET', '/api/patient/alerts'); assert.equal(al2.body.alerts.length, 4, 'closing alerts the contacts too');
});

test('access ends after 30 minutes on the server', async () => {
  const { p, token } = await setupPatient('p4@example.com');
  const doc = await setupStaff('doc3@example.com', 'nurse', await admin());
  const o = await doc.call('POST', '/api/staff/open', { token, reason: 0 });
  store.db.prepare('UPDATE access_log SET expires_at = ? WHERE id = ?').run(Date.now() - 1000, o.body.grantId);
  assert.equal((await doc.call('GET', '/api/staff/grant/' + o.body.grantId)).status, 410);
  const acc = await p.call('GET', '/api/patient/access');
  assert.match(acc.body.access[0].result, /expired/);
  sweepExpired();
});

test('one staff member cannot read another staff member\'s grant', async () => {
  const { token } = await setupPatient('p5@example.com');
  const a = await setupStaff('doc4@example.com', 'doctor', await admin());
  const b = await setupStaff('doc5@example.com', 'doctor', await admin());
  const o = await a.call('POST', '/api/staff/open', { token, reason: 0 });
  assert.equal((await b.call('GET', '/api/staff/grant/' + o.body.grantId)).status, 404);
});

test('a scan without a staff sign-in shows nothing, is logged, and alerts the contacts', async () => {
  const { p, token } = await setupPatient('p6@example.com');
  const stranger = new Client();
  const r = await stranger.call('POST', '/api/public/scan', { token }); assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body), ['ok']);
  const acc = await p.call('GET', '/api/patient/access');
  assert.equal(acc.body.access[0].kind, 'bystander');
  assert.equal((await p.call('GET', '/api/patient/alerts')).body.alerts.length, 2);
  await stranger.call('POST', '/api/public/scan', { token });
  assert.equal((await p.call('GET', '/api/patient/access')).body.access.length, 1, 'repeat scans within a minute are not logged again');
});

test('replacing the pass code makes the old QR useless', async () => {
  const { p, token } = await setupPatient('p7@example.com');
  const doc = await setupStaff('doc6@example.com', 'doctor', await admin());
  const rot = await p.call('POST', '/api/patient/pass/rotate');
  assert.notEqual(rot.body.token, token);
  assert.equal((await doc.call('POST', '/api/staff/open', { token, reason: 0 })).status, 404);
  assert.equal((await doc.call('POST', '/api/staff/open', { token: rot.body.token, reason: 0 })).status, 200);
});

test('report text scan suggests items and records the document', async () => {
  const { p } = await setupPatient('p8@example.com');
  const r = await p.call('POST', '/api/patient/scan-text', { name: 'Lab report', text: 'Allergies: latex - severe, anaphylaxis\nSurgery: thyroidectomy 2020\nBlood group: O positive\nMedications: warfarin' });
  const codes = r.body.items.map((i) => i.t + ':' + i.code);
  assert.deepEqual(codes.sort(), ['a:LAT', 'b:O+', 'g:THY', 'm:WAR']);
  assert.equal((await p.call('GET', '/api/patient/docs')).body.docs[0].name, 'Lab report');
});

test('requests without the safety header, or from another site, are refused', async () => {
  const c = new Client();
  const r1 = await fetch(base + '/api/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(r1.status, 403);
  const r2 = await c.call('POST', '/api/auth/logout', {}, { origin: 'https://evil.example' });
  assert.equal(r2.status, 403);
});

test('sign-in sessions are HttpOnly and SameSite=Strict, and pages carry security headers', async () => {
  const c = new Client();
  const r = await c.call('POST', '/api/auth/otp/request', { email: 'admin@redcode.demo', purpose: 'login' });
  const v = await c.call('POST', '/api/auth/otp/verify', { email: 'admin@redcode.demo', code: r.body.demoCode });
  const sc = v.headers.get('set-cookie'); assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/);
  const page = await fetch(base + '/'); assert.match(page.headers.get('content-security-policy'), /script-src 'self'/); assert.equal(page.headers.get('x-frame-options'), 'DENY');
});

test('the audit trail is hash chained and detects edits', async () => {
  const a = await admin();
  const v = await a.call('GET', '/api/admin/audit'); assert.equal(v.body.chain.ok, true); assert.ok(v.body.chain.entries > 5);
  store.db.prepare("UPDATE audit SET event = 'edited' WHERE id = (SELECT MIN(id) + 3 FROM audit)").run();
  const v2 = await a.call('GET', '/api/admin/audit'); assert.equal(v2.body.chain.ok, false);
});

test('a patient can export and erase their data', async () => {
  const { p } = await setupPatient('p9@example.com');
  const ex = await p.call('GET', '/api/patient/export'); assert.equal(ex.body.profile.name, 'Anita Deshmukh');
  assert.equal((await p.call('DELETE', '/api/patient/account', {})).status, 400);
  assert.equal((await p.call('DELETE', '/api/patient/account', { confirm: 'DELETE' })).status, 200);
  assert.equal((await p.call('GET', '/api/me')).body.user, null);
  assert.equal(store.db.prepare("SELECT COUNT(*) n FROM users WHERE email = 'p9@example.com'").get().n, 0);
});

test('sessions end after the idle limit', async () => {
  const { p } = await setupPatient('p10@example.com');
  store.db.prepare('UPDATE sessions SET last_seen = ? WHERE user_id = (SELECT id FROM users WHERE email = ?)').run(Date.now() - 11 * 60000, 'p10@example.com');
  assert.equal((await p.call('GET', '/api/patient/profile')).status, 401);
});

test('too many code requests are slowed down', async () => {
  const c = new Client();
  let last;
  for (let i = 0; i < 7; i++) last = await c.call('POST', '/api/auth/otp/request', { email: 'spam@example.com', purpose: 'login' });
  assert.equal(last.status, 429);
});

test('hostile text is stored as text and unknown routes give clean errors', async () => {
  const { p } = await setupPatient('p11@example.com');
  const r = await p.call('PUT', '/api/patient/profile', { profile: Object.assign(PROFILE('<script>alert(1)</script>'), {}) });
  assert.equal(r.status, 200);
  assert.equal((await p.call('GET', '/api/patient/profile')).body.profile.name, '<script>alert(1)</script>', 'kept as plain text; the page escapes it');
  assert.equal((await p.call('GET', '/api/nope')).status, 404);
  const big = await fetch(base + '/api/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json', 'x-rc': '1' }, body: 'x'.repeat(300000) }).catch(() => ({ status: 413 }));
  assert.ok([413, 400].includes(big.status));
});
