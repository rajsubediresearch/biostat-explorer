/* BioStat Explorer: statistics engine.
 * Plain functions on plain arrays, no page code. Every result is compared with
 * R by tests/run.js. Works in the browser (global BSE) and in Node (require). */
(function (root) {
'use strict';
const S = {};

// ---- small helpers ----------------------------------------------------------
const sum = a => { let s = 0; for (const x of a) s += x; return s; };
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); let s = 0; for (const x of a) s += (x - m) ** 2; return s / (a.length - 1); };
const sd = a => Math.sqrt(variance(a));
const sorted = a => [...a].sort((x, y) => x - y);
const quantile = (a, p) => { const s = sorted(a), h = (s.length - 1) * p, l = Math.floor(h); return s[l] + (h - l) * ((s[l + 1] ?? s[l]) - s[l]); };
const ranks = a => { // average ranks for ties
  const ix = a.map((v, i) => i).sort((i, j) => a[i] - a[j]), r = new Array(a.length); const ties = [];
  for (let i = 0; i < ix.length;) { let j = i; while (j + 1 < ix.length && a[ix[j + 1]] === a[ix[i]]) j++;
    for (let k = i; k <= j; k++) r[ix[k]] = (i + j) / 2 + 1; if (j > i) ties.push(j - i + 1); i = j + 1; }
  return { r, ties };
};
Object.assign(S, { sum, mean, variance, sd, quantile, ranks });

// ---- distributions ----------------------------------------------------------
const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  x -= 1; let a = LG[0]; const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LG[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
// digamma and trigamma, for the negative binomial
function digamma(x) { let r = 0; while (x < 10) { r -= 1 / x; x++; } const f = 1 / (x * x);
  return r + Math.log(x) - 0.5 / x - f * (1 / 12 - f * (1 / 120 - f * (1 / 252 - f * (1 / 240 - f / 132)))); }
function trigamma(x) { let r = 0; while (x < 10) { r += 1 / (x * x); x++; } const f = 1 / (x * x);
  return r + 1 / x + f / 2 + f / x * (1 / 6 - f * (1 / 30 - f * (1 / 42 - f / 30))); }

// regularised incomplete gamma: [P, Q], each accurate when small
function gammaPQ(a, x) {
  if (x <= 0) return [0, 1]; if (x === Infinity) return [1, 0];
  const lead = Math.exp(-x + a * Math.log(x) - lgamma(a));
  if (x < a + 1) { let t = 1 / a, s = t, n = a; for (let i = 0; i < 10000; i++) { n++; t *= x / n; s += t; if (t < s * 1e-16) break; } const p = s * lead; return [p, 1 - p]; }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 10000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const e = d * c; h *= e; if (Math.abs(e - 1) < 1e-16) break; }
  const q = lead * h; return [1 - q, q];
}
function betaCF(x, a, b) {
  let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; let h = d;
  for (let m = 1; m < 10000; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c;
    aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const e = d * c; h *= e; if (Math.abs(e - 1) < 1e-15) break; }
  return h;
}
// regularised incomplete beta; pass y = 1 - x as well to keep precision
function ibeta(x, a, b, y = 1 - x) {
  if (x <= 0) return 0; if (y <= 0) return 1;
  const l = Math.exp(a * Math.log(x) + b * Math.log(y) + lgamma(a + b) - lgamma(a) - lgamma(b));
  return x < (a + 1) / (a + b + 2) ? l * betaCF(x, a, b) / a : 1 - l * betaCF(y, b, a) / b;
}
const pnormUpper = z => z >= 0 ? 0.5 * gammaPQ(0.5, z * z / 2)[1] : 1 - 0.5 * gammaPQ(0.5, z * z / 2)[1];
const pnorm = z => pnormUpper(-z);
const dnorm = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
function qnorm(p) {
  if (p <= 0) return -Infinity; if (p >= 1) return Infinity; if (p > 0.5) return -qnorm(1 - p);
  const t = Math.sqrt(-2 * Math.log(p)); // starting value, then Newton steps
  let z = -(t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t ** 3));
  for (let i = 0; i < 6; i++) { const e = (pnorm(z) - p) / dnorm(z); z -= e / (1 + z * e / 2); if (Math.abs(e) < 1e-15) break; }
  return z;
}
const p2z = z => 2 * pnormUpper(Math.abs(z));
const p2t = (t, df) => ibeta(df / (df + t * t), df / 2, 0.5, t * t / (df + t * t));
const pt = (t, df) => t > 0 ? 1 - p2t(t, df) / 2 : p2t(t, df) / 2;
function bisect(f, lo, hi) { for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; if (hi - lo < 1e-13 * Math.max(1, Math.abs(m))) break; } return (lo + hi) / 2; }
const qt = (p, df) => { if (p < 0.5) return -qt(1 - p, df); let hi = 2; while (p2t(hi, df) / 2 > 1 - p) hi *= 2; return bisect(t => 1 - p - p2t(t, df) / 2, 0, hi); };
const pchisqUpper = (x, df) => x <= 0 ? 1 : gammaPQ(df / 2, x / 2)[1];
const pfUpper = (f, d1, d2) => f <= 0 ? 1 : ibeta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2, d1 * f / (d2 + d1 * f));

// studentised range: probability of the range of k normals, then average over
// the distribution of the standard deviation estimate
const simpson = (f, a, b, n) => { const h = (b - a) / n; let s = f(a) + f(b); for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2); return s * h / 3; };
const PHI = (() => { let tab; const step = 1 / 256, lim = 9; return z => { // interpolated normal CDF, error below 1e-12
  if (!tab) { tab = []; for (let i = 0; i <= 2 * lim / step + 1; i++) tab.push(pnorm(-lim + i * step)); }
  if (z <= -lim) return 0; if (z >= lim) return 1;
  const i = Math.round((z + lim) / step), z0 = -lim + i * step, h = z - z0, d = dnorm(z0);
  return tab[i] + d * h * (1 - z0 * h / 2 + (z0 * z0 - 1) * h * h / 6 - (z0 ** 3 - 3 * z0) * h ** 3 / 24); }; })();
const rangeProb = (w, k) => w <= 0 ? 0 : Math.min(1, k * simpson(z => dnorm(z) * Math.pow(PHI(z) - PHI(z - w), k - 1), -8, 8 + Math.min(w, 8), 240));
function ptukeyUpper(q, k, df) {
  if (q <= 0) return 1; if (df > 25000) return 1 - rangeProb(q, k);
  const lc = Math.log(2) + (df / 2) * Math.log(df / 2) - lgamma(df / 2);
  const dens = s => s <= 0 ? 0 : Math.exp(lc + (df - 1) * Math.log(s) - df * s * s / 2);
  const w = 9 / Math.sqrt(2 * df), a = Math.max(0, 1 - w), b = 1 + w * 1.3;
  return Math.max(0, Math.min(1, simpson(s => dens(s) * (1 - rangeProb(q * s, k)), a, b, 240)));
}
const qtukey = (p, k, df) => { // secant steps on the log of the tail probability
  const f = q => Math.log(ptukeyUpper(q, k, df) / (1 - p)); let a = 3, fa = f(a), c = fa > 0 ? 5 : 2, fc = f(c); for (let i = 0; i < 30 && Math.abs(c - a) > 1e-9 * c && fc !== fa; i++) { let n = c - fc * (c - a) / (fc - fa); if (!(n > .05)) n = c / 2; if (n > 3 * c) n = 3 * c; a = c; fa = fc; c = n; fc = f(c); } return c; };
Object.assign(S, { lgamma, digamma, trigamma, pnorm, qnorm, dnorm, p2z, p2t, pt, qt, pchisqUpper, pfUpper, ptukeyUpper, qtukey });

const holm = p => { const o = p.map((v, i) => i).sort((a, b) => p[a] - p[b]), out = []; let m = 0; o.forEach((i, r) => { m = Math.max(m, Math.min(1, p[i] * (p.length - r))); out[i] = m; }); return out; };
S.holm = holm;

// Shapiro-Wilk, Royston 1995 (algorithm AS R94), as in R's shapiro.test
S.shapiro = function (x) {
  const n = x.length, s = sorted(x); if (n < 3 || n > 5000 || s[0] === s[n - 1]) return null;
  const poly = (c, v) => c.reduceRight((r, k) => r * v + k, 0), n2 = Math.floor(n / 2), a = new Array(n2 + 1).fill(0);
  if (n === 3) a[1] = Math.SQRT1_2; else {
    const m = []; let ss = 0; for (let i = 1; i <= n2; i++) { m[i] = qnorm((i - 0.375) / (n + 0.25)); ss += m[i] ** 2; } ss *= 2;
    const r = 1 / Math.sqrt(n), a1 = poly([0, .221157, -.147981, -2.07119, 4.434685, -2.706056], r) - m[1] / Math.sqrt(ss); let i1, fac;
    if (n > 5) { i1 = 3; const a2 = -m[2] / Math.sqrt(ss) + poly([0, .042981, -.293762, -1.752461, 5.682633, -3.582633], r);
      fac = Math.sqrt((ss - 2 * m[1] ** 2 - 2 * m[2] ** 2) / (1 - 2 * a1 ** 2 - 2 * a2 ** 2)); a[2] = a2; } else { i1 = 2; fac = Math.sqrt((ss - 2 * m[1] ** 2) / (1 - 2 * a1 ** 2)); }
    a[1] = a1; for (let i = i1; i <= n2; i++) a[i] = -m[i] / fac;
  }
  const mu = mean(s); let num = 0, den = 0; for (let i = 1; i <= n2; i++) num += a[i] * (s[n - i] - s[i - 1]); for (const v of s) den += (v - mu) ** 2;
  const W = Math.min(1, num * num / den);
  if (n === 3) return { W, p: Math.max(0, 1.90985931710274 * (Math.asin(Math.sqrt(W)) - 1.04719755119660)) };
  let y = Math.log(1 - W); const l = Math.log(n); let m, sg;
  if (n <= 11) { const g = poly([-2.273, .459], n); if (y >= g) return { W, p: 1e-99 }; y = -Math.log(g - y); m = poly([.544, -.39978, .025054, -6.714e-4], n); sg = Math.exp(poly([1.3822, -.77857, .062767, -.0020322], n)); }
  else { m = poly([-1.5861, -.31082, -.083751, .0038915], l); sg = Math.exp(poly([-.4803, -.082676, .0030302], l)); }
  return { W, p: pnormUpper((y - m) / sg) };
};

// ---- comparing groups -------------------------------------------------------
S.describe = x => ({ n: x.length, mean: mean(x), sd: x.length > 1 ? sd(x) : NaN, median: quantile(x, .5), q1: quantile(x, .25), q3: quantile(x, .75), min: Math.min.apply(null, x.length < 1e5 ? x : [quantile(x, 0)]), max: Math.max.apply(null, x.length < 1e5 ? x : [quantile(x, 1)]) });

S.welch = function (a, b, conf = .95) { // difference = mean(a) - mean(b)
  const va = variance(a) / a.length, vb = variance(b) / b.length, se = Math.sqrt(va + vb), diff = mean(a) - mean(b);
  const df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1)), t = diff / se, q = qt((1 + conf) / 2, df);
  const N = a.length + b.length - 2, sp = Math.sqrt(((a.length - 1) * variance(a) + (b.length - 1) * variance(b)) / N);
  return { diff, se, t, df, p: p2t(t, df), lo: diff - q * se, hi: diff + q * se, g: diff / sp * (1 - 3 / (4 * N - 1)) };
};
S.pairedT = function (d, conf = .95) { const n = d.length, se = sd(d) / Math.sqrt(n), m = mean(d), t = m / se, q = qt((1 + conf) / 2, n - 1); return { diff: m, sd: sd(d), se, t, df: n - 1, n, p: p2t(t, n - 1), lo: m - q * se, hi: m + q * se }; };

S.mannWhitney = function (a, b, mayExact = true) { // W for a, as wilcox.test(a, b)
  const { r, ties } = ranks([...a, ...b]), n = a.length, m = b.length, N = n + m, W = sum(r.slice(0, n)) - n * (n + 1) / 2; let p, exact = false;
  if (mayExact && n < 50 && m < 50 && !ties.length) { exact = true; // count the ways to reach each W
    let f = Array.from({ length: n + 1 }, () => new Float64Array(n * m + 1)); f[0][0] = 1;
    for (let k = 1; k <= N; k++) for (let i = Math.min(k, n); i >= 1; i--) { const add = k - i; if (add > m) continue; for (let w = n * m; w >= add; w--) f[i][w] += f[i - 1][w - add]; }
    const tot = sum(f[n]); let lo = 0, hi = 0; for (let w = 0; w <= n * m; w++) { if (w <= W) lo += f[n][w]; if (w >= W) hi += f[n][w]; } p = Math.min(1, 2 * Math.min(lo, hi) / tot);
  } else { const z0 = W - n * m / 2, sg = Math.sqrt(n * m / 12 * (N + 1 - sum(ties.map(t => t ** 3 - t)) / (N * (N - 1)))); p = sg > 0 ? Math.min(1, p2z((z0 - Math.sign(z0) * .5) / sg)) : 1; }
  return { W, p, exact, superiority: W / (n * m) };
};
S.signedRank = function (d0) {
  const d = d0.filter(v => v !== 0), n = d.length; if (!n) return { V: 0, p: 1, exact: false, zeros: d0.length };
  const { r, ties } = ranks(d.map(Math.abs)), V = sum(r.filter((_, i) => d[i] > 0)); let p, exact = false;
  if (n < 50 && !ties.length && n === d0.length) { exact = true; const M = n * (n + 1) / 2, f = new Float64Array(M + 1); f[0] = 1; for (let k = 1; k <= n; k++) for (let w = M; w >= k; w--) f[w] += f[w - k];
    let lo = 0, hi = 0; for (let w = 0; w <= M; w++) { if (w <= V) lo += f[w]; if (w >= V) hi += f[w]; } p = Math.min(1, 2 * Math.min(lo, hi) / 2 ** n);
  } else { const z0 = V - n * (n + 1) / 4, sg = Math.sqrt(n * (n + 1) * (2 * n + 1) / 24 - sum(ties.map(t => t ** 3 - t)) / 48); p = Math.min(1, p2z((z0 - Math.sign(z0) * .5) / sg)); }
  return { V, p, exact, zeros: d0.length - n };
};
S.anova = function (groups, conf = .95) {
  const k = groups.length, all = groups.flat(), N = all.length, gm = mean(all), ms = groups.map(mean);
  const ssb = sum(groups.map((g, i) => g.length * (ms[i] - gm) ** 2)), ssw = sum(groups.map((g, i) => sum(g.map(v => (v - ms[i]) ** 2)))), d1 = k - 1, d2 = N - k, msw = ssw / d2, F = ssb / d1 / msw;
  // Welch's version, which does not assume equal spread
  const w = groups.map(g => g.length / variance(g)), sw = sum(w), wm = sum(w.map((v, i) => v * ms[i])) / sw, tmp = sum(w.map((v, i) => (1 - v / sw) ** 2 / (groups[i].length - 1))) / (k * k - 1);
  const Fw = sum(w.map((v, i) => v * (ms[i] - wm) ** 2)) / (d1 * (1 + 2 * (k - 2) * tmp)), dw = 1 / (3 * tmp);
  const pairs = [], q = qtukey(conf, k, d2);
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const diff = ms[j] - ms[i], se = Math.sqrt(msw / 2 * (1 / groups[i].length + 1 / groups[j].length)); pairs.push({ i, j, diff, lo: diff - q * se, hi: diff + q * se, p: ptukeyUpper(Math.abs(diff) / se, k, d2) }); }
  return { ssb, ssw, d1, d2, msb: ssb / d1, msw, F, p: pfUpper(F, d1, d2), eta2: ssb / (ssb + ssw), welch: { F: Fw, d1, d2: dw, p: pfUpper(Fw, d1, dw) }, pairs };
};
S.kruskal = function (groups) {
  const { r, ties } = ranks(groups.flat()), N = r.length; let o = 0; const H0 = sum(groups.map(g => { const s = sum(r.slice(o, o + g.length)); o += g.length; return s * s / g.length; }));
  const H = (12 * H0 / (N * (N + 1)) - 3 * (N + 1)) / (1 - sum(ties.map(t => t ** 3 - t)) / (N ** 3 - N)), pairs = [];
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) pairs.push({ i, j, p: S.mannWhitney(groups[j], groups[i], false).p });
  holm(pairs.map(x => x.p)).forEach((p, i) => { pairs[i].padj = p; }); return { H, df: groups.length - 1, p: pchisqUpper(H, groups.length - 1), pairs };
};

// ---- tables of counts: rows = exposure, columns = outcome -------------------
S.crosstab = function (t, conf = .95) {
  const R = t.map(sum), C = t[0].map((_, j) => sum(t.map(r => r[j]))), N = sum(R), E = t.map((r, i) => r.map((_, j) => R[i] * C[j] / N)); let x2 = 0; t.forEach((r, i) => r.forEach((o, j) => { x2 += (o - E[i][j]) ** 2 / E[i][j]; }));
  const df = (R.length - 1) * (C.length - 1), small = E.flat().filter(e => e < 5).length;
  return { N, R, C, E, x2, df, p: pchisqUpper(x2, df), v: Math.sqrt(x2 / N / Math.min(R.length - 1, C.length - 1)), small, minE: Math.min(...E.flat()), cells: E.flat().length };
};
S.fisher2x2 = function (t) {
  const [[a, b], [c, d]] = t, r = a + b, s = c + d, k = a + c, n = r + s, lc = (x, y) => lgamma(x + 1) - lgamma(y + 1) - lgamma(x - y + 1);
  const f = x => Math.exp(lc(r, x) + lc(s, k - x) - lc(n, k)), p0 = f(a) * (1 + 1e-7); let p = 0; for (let x = Math.max(0, k - s); x <= Math.min(r, k); x++) { const v = f(x); if (v <= p0) p += v; } return Math.min(1, p);
};
// t = [[exposed with event, exposed without], [unexposed with, unexposed without]]
S.twoByTwo = function (t, conf = .95) {
  const z = qnorm((1 + conf) / 2); let [[a, b], [c, d]] = t; const n1 = a + b, n0 = c + d, r1 = a / n1, r0 = c / n0, rd = r1 - r0, sr = Math.sqrt(r1 * (1 - r1) / n1 + r0 * (1 - r0) / n0);
  const ci = (est, se) => ({ est, lo: Math.exp(Math.log(est) - z * se), hi: Math.exp(Math.log(est) + z * se) }), zero = [a, b, c, d].some(v => v === 0);
  return { r1, r0, rd: { est: rd, lo: rd - z * sr, hi: rd + z * sr }, zero, rr: a && c ? ci(r1 / r0, Math.sqrt(1 / a - 1 / n1 + 1 / c - 1 / n0)) : null, or: zero ? null : ci(a * d / (b * c), Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d)) };
};
S.pearson = function (x, y, conf = .95) {
  const n = x.length, mx = mean(x), my = mean(y); let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  const r = sxy / Math.sqrt(sxx * syy), t = r * Math.sqrt((n - 2) / (1 - r * r)), q = qnorm((1 + conf) / 2) / Math.sqrt(n - 3), z = Math.atanh(r); return { r, t, df: n - 2, n, p: p2t(t, n - 2), lo: Math.tanh(z - q), hi: Math.tanh(z + q) };
};
S.spearman = (x, y) => { const r = S.pearson(ranks(x).r, ranks(y).r); return { rho: r.r, p: r.p, n: x.length }; };

// ---- regression -------------------------------------------------------------
// Weighted least squares by orthogonalising the columns one at a time (twice,
// for accuracy). Columns that are combinations of earlier ones are left out and
// listed in `aliased`, as R does. X: array of rows.
function wls(X, y, w) {
  const n = X.length, p = X[0].length, Q = [], keep = [], R = []; const sw = w ? w.map(Math.sqrt) : null; const col = j => { const v = new Float64Array(n); for (let i = 0; i < n; i++) v[i] = X[i][j] * (sw ? sw[i] : 1); return v; };
  const dot = (a, b) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; };
  for (let j = 0; j < p; j++) { const v = col(j), len = Math.sqrt(dot(v, v)), rj = new Array(Q.length).fill(0);
    for (let pass = 0; pass < 2; pass++) Q.forEach((q, k) => { const c = dot(q, v); rj[k] += c; for (let i = 0; i < n; i++) v[i] -= c * q[i]; });
    const l = Math.sqrt(dot(v, v)); if (!(l > 1e-7 * len) || len === 0) continue; for (let i = 0; i < n; i++) v[i] /= l; Q.push(v); rj.push(l); R.push(rj); keep.push(j); }
  const k = keep.length, wy = new Float64Array(n); for (let i = 0; i < n; i++) wy[i] = y[i] * (sw ? sw[i] : 1); const qy = Q.map(q => dot(q, wy)), Ri = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let c = 0; c < k; c++) { Ri[c][c] = 1 / R[c][c]; for (let r = c - 1; r >= 0; r--) { let s = 0; for (let m = r + 1; m <= c; m++) s += R[m][r] * Ri[m][c]; Ri[r][c] = -s / R[r][r]; } }
  const b = Ri.map(r => { let s = 0; for (let c = 0; c < k; c++) s += r[c] * qy[c]; return s; }), V = Ri.map(r => Ri.map(q => { let s = 0; for (let c = 0; c < k; c++) s += r[c] * q[c]; return s; }));
  const h = new Array(n).fill(0); Q.forEach(q => { for (let i = 0; i < n; i++) h[i] += q[i] * q[i]; });
  return { b, V, h, keep, aliased: [...Array(p).keys()].filter(j => !keep.includes(j)) };
}
const pick = (X, keep) => keep.length === X[0].length ? X : X.map(r => keep.map(j => r[j]));
const lin = (X, b) => X.map(r => { let s = 0; for (let j = 0; j < b.length; j++) s += r[j] * b[j]; return s; });
function solve(A, B) { // general inverse or solve by elimination
  const n = A.length, M = A.map((r, i) => [...r, ...(B ? [B[i]] : r.map((_, j) => +(i === j)))]);
  for (let c = 0; c < n; c++) { let m = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[m][c])) m = r; if (!(Math.abs(M[m][c]) > 1e-300)) return null; [M[c], M[m]] = [M[m], M[c]];
    const d = M[c][c]; for (let j = c; j < M[c].length; j++) M[c][j] /= d; for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let j = c; j < M[r].length; j++) M[r][j] -= f * M[c][j]; } }
  return B ? M.map(r => r[n]) : M.map(r => r.slice(n));
}
// (X'WX)^-1 (sum u_i^2 x_i x_i') (X'WX)^-1
function sandwich(X, V, u) { const p = V.length, M = Array.from({ length: p }, () => new Array(p).fill(0)); X.forEach((x, i) => { const u2 = u[i] ** 2; for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) M[a][b] += u2 * x[a] * x[b]; });
  const mul = (A, B) => A.map(r => B[0].map((_, j) => sum(r.map((v, k) => v * B[k][j])))); return mul(mul(V, M), V); }

function coefTable(b, V, names, df, conf) { const q = df ? qt((1 + conf) / 2, df) : qnorm((1 + conf) / 2); return b.map((est, j) => { const se = Math.sqrt(V[j][j]), stat = est / se; return { term: names[j], est, se, stat, p: df ? p2t(stat, df) : p2z(stat), lo: est - q * se, hi: est + q * se }; }); }

S.lm = function (X0, y, names, { conf = .95, robust = false } = {}) {
  const f = wls(X0, y), X = pick(X0, f.keep), n = y.length, p = f.b.length, df = n - p; if (df < 1) throw new Error('There are more terms than observations.');
  const fitted = lin(X, f.b), res = y.map((v, i) => v - fitted[i]), rss = sum(res.map(r => r * r)), my = mean(y), tss = sum(y.map(v => (v - my) ** 2)), s2 = rss / df;
  const V = robust ? sandwich(X, f.V, res.map((r, i) => r / (1 - f.h[i]))) : f.V.map(r => r.map(v => v * s2)), F = (tss - rss) / (p - 1) / s2; // robust = HC3
  const std = res.map((r, i) => r / Math.sqrt(s2 * (1 - f.h[i])));
  return { kind: 'lm', coef: coefTable(f.b, V, f.keep.map(j => names[j]), df, conf), aliased: f.aliased.map(j => names[j]), X, V, n, p, df, rss, sigma: Math.sqrt(s2), r2: 1 - rss / tss, adj: 1 - rss / df / (tss / (n - 1)), F, Fp: pfUpper(F, p - 1, df), fitted, res, std, h: f.h, cook: std.map((r, i) => r * r * f.h[i] / (1 - f.h[i]) / p), aic: n * Math.log(rss / n) + n * (1 + Math.log(2 * Math.PI)) + 2 * (p + 1) };
};
S.breuschPagan = function (m) { const u = m.res.map(r => r * r), f = wls(m.X, u), fit = lin(m.X, f.b), mu = mean(u), stat = m.n * (1 - sum(u.map((v, i) => (v - fit[i]) ** 2)) / sum(u.map(v => (v - mu) ** 2))); return { stat, df: m.p - 1, p: pchisqUpper(stat, m.p - 1) }; };

const FAM = {
  binomial: { inv: e => 1 / (1 + Math.exp(-e)), w: m => m * (1 - m), start: y => (y + .5) / 2, link: m => Math.log(m / (1 - m)), dev: (y, m) => -2 * Math.log(y ? m : 1 - m), ll: (y, m) => Math.log(y ? m : 1 - m) },
  poisson: { inv: e => Math.exp(Math.min(e, 700)), w: m => m, start: y => y + .1, link: Math.log, dev: (y, m) => 2 * ((y ? y * Math.log(y / m) : 0) - (y - m)), ll: (y, m) => y * Math.log(m) - m - lgamma(y + 1) }
};
const nbFam = th => ({ inv: FAM.poisson.inv, w: m => m / (1 + m / th), start: y => y + 1 / 6, link: Math.log, dev: (y, m) => 2 * ((y ? y * Math.log(y / m) : 0) - (y + th) * Math.log((y + th) / (m + th))), ll: (y, m) => lgamma(th + y) - lgamma(th) - lgamma(y + 1) + th * Math.log(th) + (y ? y * Math.log(m) : 0) - (th + y) * Math.log(th + m) });
function irls(X, y, F, off) {
  const n = y.length; let mu = y.map(F.start), eta = mu.map(F.link), dev = Infinity, f, conv = false, it = 0; const o = off || new Array(n).fill(0);
  for (; it < 60; it++) { const w = mu.map(m => Math.max(F.w(m), 1e-14)), dm = F === FAM.binomial ? w : mu; // d mu / d eta
    f = wls(X, eta.map((e, i) => e - o[i] + (y[i] - mu[i]) / dm[i]), w); eta = lin(pick(X, f.keep), f.b).map((e, i) => e + o[i]); mu = eta.map(F.inv);
    const d = sum(y.map((v, i) => F.dev(v, F === FAM.binomial ? Math.min(Math.max(mu[i], 1e-15), 1 - 1e-15) : Math.max(mu[i], 1e-300)))); if (Math.abs(d - dev) / (Math.abs(d) + .1) < 1e-11) { dev = d; conv = true; break; } dev = d; }
  const last = wls(X, eta, mu.map(m => Math.max(F.w(m), 1e-14))); return { ...f, V: last.V, h: last.h, mu, eta, dev, conv, it };
}
S.glm = function (X0, y, names, { family = 'binomial', offset = null, conf = .95, robust = false } = {}) {
  let F = FAM[family], theta = null, f, seTheta = null;
  if (family === 'nb') { // alternate between the means and theta, as MASS::glm.nb
    f = irls(X0, y, FAM.poisson, offset); let th = y.length / sum(y.map((v, i) => (v / f.mu[i] - 1) ** 2)), last = 0; if (!(th > 0)) th = 1;
    for (let k = 0; k < 100; k++) {
      for (let j = 0; j < 100; j++) { let s = 0, i2 = 0; y.forEach((v, i) => { const m = f.mu[i]; s += digamma(th + v) - digamma(th) + Math.log(th) + 1 - Math.log(th + m) - (v + th) / (m + th); i2 += -trigamma(th + v) + trigamma(th) - 1 / th + 2 / (m + th) - (v + th) / (m + th) ** 2; }); let step = s / i2; if (th + step <= 0) step = -th / 2; if (!isFinite(step)) break; th += step; seTheta = Math.sqrt(1 / i2); if (Math.abs(step) < 1e-9 * th || th > 1e7) break; }
      if (th > 1e6) throw new Error('The counts vary no more than Poisson, so a negative binomial model is not needed. Use Poisson.');
      F = nbFam(th); f = irls(X0, y, F, offset); const ll = sum(y.map((v, i) => F.ll(v, f.mu[i]))); if (Math.abs(ll - last) < 1e-10 * Math.abs(ll)) break; last = ll; }
    theta = th;
  } else f = irls(X0, y, F, offset);
  const X = pick(X0, f.keep), n = y.length, p = f.b.length, clip = m => family === 'binomial' ? Math.min(Math.max(m, 1e-15), 1 - 1e-15) : Math.max(m, 1e-300), ll = sum(y.map((v, i) => F.ll(v, clip(f.mu[i]))));
  const f0 = irls(y.map(() => [1]), y, F, offset), ll0 = sum(y.map((v, i) => F.ll(v, clip(f0.mu[i])))), V = robust ? sandwich(X, f.V, y.map((v, i) => (v - f.mu[i]) * (family === 'nb' ? 1 / (1 + f.mu[i] / theta) : 1))) : f.V;
  const pear = y.map((v, i) => (v - f.mu[i]) / Math.sqrt(Math.max(family === 'nb' ? f.mu[i] + f.mu[i] ** 2 / theta : F.w(f.mu[i]), 1e-14)));
  const sep = family === 'binomial' && (!f.conv || f.mu.some(m => m < 1e-8 || m > 1 - 1e-8));
  return { kind: 'glm', family, coef: coefTable(f.b, V, f.keep.map(j => names[j]), null, conf), aliased: f.aliased.map(j => names[j]), X, V, n, p, mu: f.mu, eta: f.eta, dev: f.dev, dev0: f0.dev, df: n - p, ll, ll0, aic: -2 * ll + 2 * (p + (theta ? 1 : 0)), lr: 2 * (ll - ll0), lrp: p > 1 ? pchisqUpper(2 * (ll - ll0), p - 1) : null, theta, seTheta, pear, h: f.h, std: pear.map((r, i) => r / Math.sqrt(1 - f.h[i])), cook: pear.map((r, i) => (r / (1 - f.h[i])) ** 2 * f.h[i] / p), disp: sum(pear.map(r => r * r)) / (n - p), sep, conv: f.conv };
};
S.auc = (y, s) => { const r = ranks(s).r, n1 = sum(y), n0 = y.length - n1; return (sum(r.filter((_, i) => y[i] === 1)) - n1 * (n1 + 1) / 2) / (n1 * n0); };
S.calibration = (y, m, g = 10) => { // groups by quantiles of the prediction, as ResourceSelection::hoslem.test
  const cut = [...new Set([...Array(g + 1).keys()].map(k => quantile(m, k / g)))], b = Array.from({ length: cut.length - 1 }, () => ({ n: 0, o: 0, e: 0 }));
  m.forEach((v, i) => { let k = 0; while (k < b.length - 1 && v > cut[k + 1]) k++; b[k].n++; b[k].o += y[i]; b[k].e += v; }); const u = b.filter(x => x.n), x2 = sum(u.map(x => (x.o - x.e) ** 2 / x.e + (x.o - x.e) ** 2 / (x.n - x.e)));
  return { bins: u, x2, df: u.length - 2, p: u.length > 2 ? pchisqUpper(x2, u.length - 2) : null }; };

// Newton's method with step halving; fg returns {f, g} to maximise
function newton(fg, x) { let c = fg(x), H; const hess = x => x.map((_, j) => { const h = 1e-5 * Math.max(1, Math.abs(x[j])), a = [...x], b = [...x]; a[j] += h; b[j] -= h; const ga = fg(a).g, gb = fg(b).g; return ga.map((v, k) => -(v - gb[k]) / (2 * h)); });
  for (let it = 0; it < 100; it++) { H = hess(x); const d = solve(H, c.g); if (!d) return null; let s = 1, nx, nc; const slope = sum(d.map((v, j) => v * c.g[j])); for (;;) { nx = x.map((v, j) => v + s * d[j]); nc = fg(nx); if (isFinite(nc.f) && nc.f >= c.f - 1e-12) break; s /= 2; if (s < 1e-10) { nx = x; nc = c; break; } } x = nx; c = nc; if (Math.abs(slope) < 1e-13 * Math.max(1, Math.abs(c.f)) || s < 1e-10) break; }
  H = hess(x); const V = solve(H); return V && { x, f: c.f, V: V.map((r, i) => r.map((v, j) => (v + V[j][i]) / 2)) }; }

// proportional odds: logit P(Y <= k) = cut_k - x'b, y = 0..J-1, X without intercept
S.ordinal = function (X0, y, names, J, conf = .95) {
  const a = wls(X0.map(r => [1, ...r]), y), keep = a.keep.filter(j => j).map(j => j - 1), X1 = X0.map(r => keep.map(j => r[j])), nm = keep.map(j => names[j]), n = y.length, p = keep.length, K = J - 1, F = v => 1 / (1 + Math.exp(-v));
  const mx = keep.map((_, j) => mean(X1.map(r => r[j]))), sx = keep.map((_, j) => sd(X1.map(r => r[j]))), X = X1.map(r => r.map((v, j) => (v - mx[j]) / sx[j])); // standardised for the search only
  const fg = q => { let f = 0; const g = new Array(K + p).fill(0); for (let i = 0; i < n; i++) { let e = 0; for (let j = 0; j < p; j++) e += X[i][j] * q[K + j]; const k = y[i], hi = k < K ? F(q[k] - e) : 1, lo = k > 0 ? F(q[k - 1] - e) : 0, pr = hi - lo; if (!(pr > 0)) return { f: -Infinity, g }; f += Math.log(pr); const dh = k < K ? hi * (1 - hi) : 0, dl = k > 0 ? lo * (1 - lo) : 0; if (k < K) g[k] += dh / pr; if (k > 0) g[k - 1] -= dl / pr; const s = -(dh - dl) / pr; for (let j = 0; j < p; j++) g[K + j] += s * X[i][j]; } return { f, g }; };
  const cum = [...Array(K).keys()].map(k => y.filter(v => v <= k).length / n), start = [...cum.map(c => Math.log(c / (1 - c))), ...new Array(p).fill(0)], ll0 = fg(start).f, r = newton(fg, start); if (!r || r.x.slice(K).some(v => Math.abs(v) > 40)) throw new Error('The ordinal model did not converge. A predictor may separate the outcome completely.');
  const b = r.x.slice(K).map((v, j) => v / sx[j]), T = Array.from({ length: K + p }, (_, i) => Array.from({ length: K + p }, (_, j) => i < K ? (i === j ? 1 : j >= K ? mx[j - K] / sx[j - K] : 0) : (i === j ? 1 / sx[i - K] : 0)));
  const V = T.map(t => T.map(u => { let s = 0; t.forEach((x, a) => { if (x) u.forEach((z, c) => { if (z) s += x * z * r.V[a][c]; }); }); return s; })), shift = sum(b.map((v, j) => v * mx[j]));
  return { kind: 'ordinal', coef: coefTable(b, V.slice(K).map(r => r.slice(K)), nm, null, conf), aliased: names.filter(v => !nm.includes(v)), cuts: r.x.slice(0, K).map((v, k) => ({ est: v + shift, se: Math.sqrt(V[k][k]) })), n, p, ll: r.f, ll0, aic: -2 * r.f + 2 * (K + p), lr: 2 * (r.f - ll0), lrp: pchisqUpper(2 * (r.f - ll0), p) };
};
// multinomial logit, all equations fitted together; y = 0..J-1, 0 = reference
S.multinom = function (X0, y, names, J, conf = .95) {
  const a = wls(X0, y), X1 = pick(X0, a.keep), nm = a.keep.map(j => names[j]), n = y.length, p = nm.length, K = J - 1, sc = nm.map((_, j) => Math.sqrt(mean(X1.map(r => r[j] ** 2))) || 1), X = X1.map(r => r.map((v, j) => v / sc[j]));
  const fg = q => { let f = 0; const g = new Array(K * p).fill(0); for (let i = 0; i < n; i++) { const e = []; let mxe = 0; for (let k = 0; k < K; k++) { let s = 0; for (let j = 0; j < p; j++) s += X[i][j] * q[k * p + j]; e.push(s); if (s > mxe) mxe = s; } let den = Math.exp(-mxe); for (const v of e) den += Math.exp(v - mxe); f += (y[i] ? e[y[i] - 1] : 0) - mxe - Math.log(den); for (let k = 0; k < K; k++) { const u = (y[i] === k + 1 ? 1 : 0) - Math.exp(e[k] - mxe) / den; for (let j = 0; j < p; j++) g[k * p + j] += u * X[i][j]; } } return { f, g }; };
  const r = newton(fg, new Array(K * p).fill(0)); if (!r || r.x.some(v => Math.abs(v) > 60)) throw new Error('The multinomial model did not converge. A predictor may separate the outcome completely.');
  const cnt = [...Array(J).keys()].map(k => y.filter(v => v === k).length), ll0 = sum(cnt.map(c => c ? c * Math.log(c / n) : 0));
  return { kind: 'multinom', eq: [...Array(K).keys()].map(k => coefTable(nm.map((_, j) => r.x[k * p + j] / sc[j]), nm.map((_, i) => nm.map((_, j) => r.V[k * p + i][k * p + j] / sc[i] / sc[j])), nm, null, conf)), aliased: names.filter(v => !nm.includes(v)), n, p, ll: r.f, ll0, aic: -2 * r.f + 2 * K * p, lr: 2 * (r.f - ll0), lrp: p > 1 ? pchisqUpper(2 * (r.f - ll0), K * (p - 1)) : null };
};
// generalised variance inflation, one value per term; groups = column indexes in X (1 = first after intercept)
S.vif = function (X, groups) { const p = X[0].length, cols = [...Array(p - 1).keys()].map(j => X.map(r => r[j + 1])), C = cols.map(a => cols.map(b => S.pearson(a, b).r)), det = A => { const M = A.map(r => [...r]); let d = 1; for (let c = 0; c < M.length; c++) { let m = c; for (let r = c + 1; r < M.length; r++) if (Math.abs(M[r][c]) > Math.abs(M[m][c])) m = r; if (!M[m][c]) return 0; if (m !== c) { [M[c], M[m]] = [M[m], M[c]]; d = -d; } d *= M[c][c]; for (let r = c + 1; r < M.length; r++) { const f = M[r][c] / M[c][c]; for (let j = c; j < M.length; j++) M[r][j] -= f * M[c][j]; } } return d; }, sub = ix => ix.length ? det(ix.map(i => ix.map(j => C[i][j]))) : 1, all = [...Array(p - 1).keys()], D = sub(all);
  return groups.map(g => { const s = g.map(j => j - 1), o = all.filter(j => !s.includes(j)), v = sub(s) * sub(o) / D; return { gvif: v, df: s.length, adj: v ** (1 / (2 * s.length)) }; }); };

if (typeof module !== 'undefined') module.exports = S; root.Stats = S;
})(typeof window !== 'undefined' ? window : globalThis);
