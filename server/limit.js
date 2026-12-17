/** Fixed-window limiter. Enough for one process; use Redis when running several. */
export function limiter(max, windowMs, now = Date.now) {
  const hits = new Map();
  return (key) => {
    const t = now();
    if (hits.size > 10_000) for (const [k, h] of hits) if (t > h.reset) hits.delete(k);
    let h = hits.get(key);
    if (!h || t > h.reset) hits.set(key, (h = { n: 0, reset: t + windowMs }));
    return ++h.n <= max;
  };
}
