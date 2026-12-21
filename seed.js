'use strict';
// Demo data for recording the video. Fictional people only.
// Run once with: node seed.js   (then start the server with: node server.js)
const store = require('./lib/store');
const cfg = require('./lib/config');
const { db } = store;
const now = Date.now();

function user(role, email, name, phone, status, cred, hosp) {
  const ex = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (ex) return ex.id;
  const r = db.prepare('INSERT INTO users (role, email, phone, name, status, cred_id, hospital, created_at) VALUES (?,?,?,?,?,?,?,?)').run(role, email, phone, name, status, cred || '', hosp || '', now);
  return Number(r.lastInsertRowid);
}
const H = 'City General Hospital (demo)';
user('admin', cfg.adminEmail, 'Hospital admin', '', 'active', '', H);
user('doctor', 'doctor@redcode.demo', 'Dr. Kavita Mehta', '+91 98200 11111', 'active', 'HPR-MH-20481', H);
user('nurse', 'nurse@redcode.demo', 'Prakash Iyer', '+91 98200 22222', 'active', 'HPR-MH-31877', H);
user('desk', 'desk@redcode.demo', 'Sneha Rao', '+91 98200 33333', 'active', 'HID-4471', H);
user('doctor', 'pending@redcode.demo', 'Dr. Arjun Nair', '+91 98200 44444', 'pending', 'HPR-MH-55102', H);

function patient(email, name, phone, data) {
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) return;
  const id = user('patient', email, name, phone, 'active');
  const p = Object.assign(store.newProfile(data.kind), data, { name });
  store.createProfile(id, p);
}
patient('anita@redcode.demo', 'Anita Deshmukh', '+91 98765 43210', {
  kind: 'IN', id: '91-1234-5678-9012', age: 58, bg: 'B+', lang: 'hi',
  allergies: [['PEN', 'ANA', 3], ['SUL', 'RSH', 2]], surgeries: [['APP', 2009], ['CHL', 2016]], implants: ['STN'],
  conditions: ['DM2', 'HTN'], meds: ['CLP', 'MET', 'AML'], contacts: [['Rahul Deshmukh (son)', '+91 98200 55555']],
  src: { 'a:PEN': 'S', 'g:APP': 'F' }
});
patient('hans@redcode.demo', 'Hans Becker', '+49 170 1234567', {
  kind: 'VS', id: 'VHP-7F3A9C21', age: 41, bg: 'O+', lang: 'de',
  allergies: [['PEN', 'ANA', 3]], surgeries: [['KNR', 2019]], implants: ['PMK'], conditions: ['EPI'], meds: ['WAR'],
  contacts: [['Greta Becker (wife)', '+49 171 7654321']], src: { 'a:PEN': 'S' }
});

console.log('\nDemo accounts ready. Sign in with the email, then type the code shown on screen:\n');
console.log('  Patient (India):  anita@redcode.demo');
console.log('  Patient (German): hans@redcode.demo');
console.log('  Doctor:           doctor@redcode.demo');
console.log('  Nurse:            nurse@redcode.demo');
console.log('  Front desk:       desk@redcode.demo');
console.log('  Admin:            ' + cfg.adminEmail + '  (approve pending@redcode.demo)\n');
