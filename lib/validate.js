'use strict';
// Input checks. Everything that reaches the database passes through here.
const T = require('./terms');

const codes = (list) => new Set(list.map((x) => x.c));
const SETS = {
  allergen: codes(T.ALLERGENS), reaction: codes(T.REACTIONS), surgery: codes(T.SURGERIES),
  implant: codes(T.IMPLANTS), condition: codes(T.CONDITIONS), med: codes(T.MEDS)
};
const BG = new Set(T.GROUPS.concat(['Unknown']));

const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[A-Za-z]{2,24}$/;
const PHONE = /^[+0-9][0-9 ()-]{5,22}$/;
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
const SRCKEY = /^[agicm]:[A-Z0-9]{3}$/;

function str(x, max) {
  if (typeof x !== 'string') return null;
  const s = x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return s.length <= max ? s : null;
}
function fail(msg) { const e = new Error(msg); e.status = 400; throw e; }
const unique = (a) => Array.from(new Set(a));

function cleanProfile(p, kind) {
  if (!p || typeof p !== 'object') fail('Profile is missing');
  const out = { kind: kind === 'VS' ? 'VS' : 'IN' };
  const name = str(p.name, 80); if (!name) fail('Enter a name of up to 80 characters');
  out.name = name;
  const age = Number(p.age); if (!Number.isInteger(age) || age < 0 || age > 120) fail('Age must be a whole number from 0 to 120');
  out.age = age;
  const id = str(p.id == null ? '' : p.id, 30); if (id === null || !/^[A-Za-z0-9-]*$/.test(id)) fail('ID can only use letters, numbers and dashes');
  out.id = id;
  if (!BG.has(p.bg)) fail('Choose a blood group');
  out.bg = p.bg;
  if (!T.LANGNAME[p.lang]) fail('Choose a second language');
  out.lang = p.lang;
  if (!Array.isArray(p.allergies) || p.allergies.length > 20) fail('Too many allergies');
  const seen = new Set();
  out.allergies = p.allergies.map((a) => {
    if (!Array.isArray(a) || a.length !== 3 || !SETS.allergen.has(a[0]) || !SETS.reaction.has(a[1]) || ![1, 2, 3].includes(a[2])) fail('An allergy entry is not valid');
    return a;
  }).filter((a) => (seen.has(a[0]) ? false : seen.add(a[0])));
  if (!Array.isArray(p.surgeries) || p.surgeries.length > 20) fail('Too many surgeries');
  out.surgeries = p.surgeries.map((s) => {
    if (!Array.isArray(s) || s.length !== 2 || !SETS.surgery.has(s[0]) || !Number.isInteger(s[1]) || (s[1] !== 0 && (s[1] < 1900 || s[1] > 2100))) fail('A surgery entry is not valid');
    return s;
  });
  for (const [k, set, label] of [['implants', SETS.implant, 'implant'], ['conditions', SETS.condition, 'condition'], ['meds', SETS.med, 'medicine']]) {
    if (!Array.isArray(p[k]) || p[k].length > 20 || !p[k].every((c) => set.has(c))) fail('A ' + label + ' entry is not valid');
    out[k] = unique(p[k]);
  }
  if (!Array.isArray(p.contacts) || p.contacts.length > 3) fail('Add up to 3 emergency contacts');
  out.contacts = p.contacts.map((c) => {
    const n = Array.isArray(c) ? str(c[0], 60) : null, ph = Array.isArray(c) ? str(c[1], 24) : null;
    if (!n || !ph || !PHONE.test(ph)) fail('Each contact needs a name and a phone number');
    return [n, ph];
  });
  out.src = {};
  if (p.src && typeof p.src === 'object') {
    for (const [k, v] of Object.entries(p.src)) if (SRCKEY.test(k) && ['S', 'F', 'A'].includes(v)) out.src[k] = v;
  }
  return out;
}

module.exports = { cleanProfile, str, fail, EMAIL, PHONE, TOKEN, SETS };
