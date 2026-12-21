'use strict';
// Small in-memory rate limiter. Fine for one server. Use a shared store if you run several.
const buckets = new Map();

function hit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now - b.start >= windowMs) { b = { start: now, n: 0 }; buckets.set(key, b); }
  b.n++;
  return b.n <= max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now - b.start > 3600000) buckets.delete(k);
}, 60000).unref();

module.exports = { hit };
