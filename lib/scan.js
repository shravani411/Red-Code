'use strict';
// Reads pasted report text and suggests items. Nothing is saved until the patient reviews it.
const T = require('./terms');

function scanText(text, profile) {
  const out = { allergies: [], surgeries: [], implants: [], conditions: [], meds: [], bg: null };
  const seen = {};
  let inAllergy = false;
  const has = (ln, ws) => ws.some((w) => ln.includes(w));
  for (const raw of String(text).split(/\r?\n/)) {
    const ln = raw.toLowerCase();
    if (/^\s*(known\s+)?allerg/.test(ln)) inAllergy = true;
    else if (!ln.trim() || /^\s*(medic|surg|procedur|implant|condition|diagnos|blood|history)/.test(ln)) inAllergy = false;
    const isAllergy = inAllergy || /allerg|anaphyla|intoleran/.test(ln);
    if (isAllergy) {
      for (const al of T.ALLERGENS) {
        if (has(ln, al.w) && !seen['a' + al.c]) {
          seen['a' + al.c] = 1;
          const r = T.REACTIONS.find((x) => x.w && x.w.test(ln)) || T.REACTIONS.find((x) => x.c === 'UNK');
          const s = /severe|life.?threat/.test(ln) ? 3 : /moderate/.test(ln) ? 2 : /\bmild\b/.test(ln) ? 1 : r.s;
          out.allergies.push([al.c, r.c, s]);
        }
      }
    } else {
      const y = Number((ln.match(/\b(19|20)\d\d\b/) || [0])[0]);
      for (const x of T.SURGERIES) if (has(ln, x.w) && !seen['g' + x.c]) { seen['g' + x.c] = 1; out.surgeries.push([x.c, y]); }
      for (const x of T.IMPLANTS) if (has(ln, x.w) && !seen['i' + x.c]) { seen['i' + x.c] = 1; out.implants.push(x.c); }
      for (const x of T.CONDITIONS) if (has(ln, x.w) && !seen['c' + x.c]) { seen['c' + x.c] = 1; out.conditions.push(x.c); }
      for (const x of T.MEDS) if (has(ln, x.w) && !seen['m' + x.c]) { seen['m' + x.c] = 1; out.meds.push(x.c); }
    }
  }
  const bm = String(text).match(/blood\s*(?:group|type)\s*[:\-]?\s*(AB|A|B|O)\s*(\+|-|positive|negative|pos|neg)/i);
  if (bm) out.bg = bm[1].toUpperCase() + (/\+|pos/i.test(bm[2]) ? '+' : '-');

  const items = [];
  for (const x of out.allergies) items.push({ t: 'a', code: x[0], r: x[1], s: x[2], dup: profile.allergies.some((y) => y[0] === x[0]) });
  for (const x of out.surgeries) items.push({ t: 'g', code: x[0], y: x[1], dup: profile.surgeries.some((y) => y[0] === x[0] && (y[1] === x[1] || !x[1])) });
  for (const c of out.implants) items.push({ t: 'i', code: c, dup: profile.implants.includes(c) });
  for (const c of out.conditions) items.push({ t: 'c', code: c, dup: profile.conditions.includes(c) });
  for (const c of out.meds) items.push({ t: 'm', code: c, dup: profile.meds.includes(c) });
  if (out.bg) items.push({ t: 'b', code: out.bg, dup: profile.bg === out.bg });
  return items;
}

module.exports = { scanText };
