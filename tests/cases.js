// Analyses to compare with R. `r` is R code, run after the code the app shows,
// giving the same numbers in the same order as `js`.
const fs = require('fs'), path = require('path'), here = f => path.join(__dirname, '..', f);
const S = require(here('js/stats.js')), D = require(here('js/data.js')), M = require(here('js/methods.js'));
global.window = {}; eval(fs.readFileSync(here('js/examples.js'), 'utf8'));
const load = k => { const e = window.EXAMPLE_DATA[k]; return D.fromText(e.csv, k, `data/${k}.csv`, ',', e.levels); };
const coef = c => c.flatMap(x => [x.est, x.se, x.lo, x.hi, x.p]);
const glmR = (V = 'vcov(m)', q = 'qnorm(1 - a/2)', p = '2*pnorm(-abs(b/s))') => `{a <- 1 - CONF; b <- unname(coef(m)); s <- unname(sqrt(diag(${V}))[seq_along(b)]); as.numeric(rbind(b, s, b - ${q}*s, b + ${q}*s, ${p}))}`;
const dropR = t => `unname(drop1(m, test = "${t}")[-1, ${t === 'F' ? '"Pr(>F)"' : '"Pr(>Chi)"'}])`;
const X = {
  two: { js: n => [-n.t.diff, n.t.t, n.t.df, n.t.p, -n.t.hi, -n.t.lo, n.w.p, n.t.g], r: 'c(t$estimate[1] - t$estimate[2], -t$statistic, t$parameter, t$p.value, t$conf.int, suppressWarnings(w$p.value), -effectsize::hedges_g(m0, data = d)$Hedges_g)', pre: v => `m0 <- ${v.y} ~ ${v.x}`, tol: 1e-3 },
  many: { js: n => [...n.k.pairs.map(q => q.padj), n.a.F, n.a.p, n.a.welch.F, n.a.welch.d2, n.a.welch.p, n.k.H, n.k.p, ...n.a.pairs.flatMap(q => [q.diff, q.lo, q.hi, q.p])], r: v => `{s <- summary(m)[[1]]; o <- oneway.test(${v.y} ~ ${v.x}, d); k <- kruskal.test(${v.y} ~ ${v.x}, d); z <- pairwise.wilcox.test(d$${v.y}, d$${v.x}, p.adjust.method = "holm", exact = FALSE)$p.value; c(z[!is.na(z)], s[1, 4], s[1, 5], o$statistic, o$parameter[2], o$p.value, k$statistic, k$p.value, t(TukeyHSD(m, conf.level = CONF)[[1]]))}`, tol: 1e-4 },
  paired: { js: n => [n.t.diff, n.t.t, n.t.p, n.t.lo, n.t.hi, n.w.V, n.w.p], r: 'c(t$estimate, t$statistic, t$p.value, t$conf.int, w$statistic, w$p.value)' },
  cross: { js: n => [n.k.x2, n.k.p, ...(n.fisher != null ? [n.fisher] : [])], r: '{x <- suppressWarnings(chisq.test(tab, correct = FALSE)); c(x$statistic, x$p.value, if (all(dim(tab) == 2)) fisher.test(tab)$p.value)}' },
  corr: { js: n => [n.r.r, n.r.lo, n.r.hi, n.r.p, n.s.rho, n.s.p], r: 'c(r$estimate, r$conf.int, r$p.value, s$estimate, s$p.value)' },
  lm: { js: (n, o) => [...coef(n.m.coef), n.m.r2, n.m.adj, n.m.F, n.m.Fp, n.m.sigma, n.bp.stat, n.bp.p, n.sw.W, n.sw.p, Math.max(...n.m.cook), ...(n.overall || []), ...(n.vif ? n.vif.map(v => v.gvif) : [])],
    r: (v, o) => `c(${glmR(o.robust ? 'V' : 'vcov(m)', 'qt(1 - a/2, df.residual(m))', '2*pt(-abs(b/s), df.residual(m))')}, {s <- summary(m); c(s$r.squared, s$adj.r.squared, s$fstatistic[1], pf(s$fstatistic[1], s$fstatistic[2], s$fstatistic[3], lower.tail = FALSE), s$sigma)}, {b <- lmtest::bptest(m); c(b$statistic, b$p.value)}, {w <- shapiro.test(resid(m)); c(w$statistic, w$p.value)}, max(cooks.distance(m))${o.robust ? '' : ', ' + dropR('F')}${(v.cov || []).length ? ', {z <- car::vif(m); if (is.matrix(z)) z[, 1] else z}' : ''})` },
  logit: { js: n => [...coef(n.m.coef), n.m.aic, n.m.lr, Math.max(...n.m.cook), ...n.overall, n.auc], r: `c(${glmR()}, AIC(m), m$null.deviance - m$deviance, max(cooks.distance(m)), ${dropR('Chisq')}, {p <- fitted(m); y <- m$y; mean(outer(p[y == 1], p[y == 0], function(a, b) (a > b) + .5 * (a == b)))})` },
  rr: { js: n => coef(n.m.coef), r: glmR('V'), tol: 1e-4 },
  count: { js: n => [...coef(n.m.coef), n.m.aic, ...(n.m.theta ? [n.m.theta, n.m.seTheta] : [n.disp]), ...n.overall], r: (v, o) => o.nb ? `c(${glmR()}, AIC(m), m$theta, m$SE.theta, sapply(attr(terms(m), "term.labels"), function(t) {r <- update(m, as.formula(paste(". ~ . -", t))); pchisq(as.numeric(2 * (logLik(m) - logLik(r))), attr(logLik(m), "df") - attr(logLik(r), "df"), lower.tail = FALSE)}))` : `c(${glmR()}, AIC(m), sum(resid(m, "pearson")^2) / df.residual(m), ${dropR('Chisq')})`, tol: 1e-4 },
  ordinal: { pre: () => 'm <- update(m, control = list(reltol = 1e-15, maxit = 1000))', js: n => [...coef(n.m.coef), ...n.m.cuts.flatMap(c => [c.est, c.se]), n.m.aic], r: `c(${glmR()}, {k <- length(coef(m)); rbind(m$zeta, sqrt(diag(vcov(m)))[-seq_len(k)])}, AIC(m))`, tol: 1e-3 }, // R's standard errors come from a rougher numerical second derivative
  multi: { js: n => [...n.m.eq.flatMap(coef), n.m.aic], r: '{a <- 1 - CONF; B <- coef(m); E <- summary(m)$standard.errors; c(unlist(lapply(seq_len(nrow(B)), function(i) {b <- B[i, ]; s <- E[i, ]; as.numeric(rbind(b, s, b - qnorm(1 - a/2)*s, b + qnorm(1 - a/2)*s, 2*pnorm(-abs(b/s))))})), AIC(m))}', tol: 2e-3 }
};
const C = [
  ['two', 'nhanes', { y: 'sbp_first', x: 'diabetes' }], ['two', 'birthweight', { y: 'birth_weight_g', x: 'smoker' }, { conf: .9 }], ['two', 'epilepsy', { y: 'seizures', x: 'treatment' }],
  ['many', 'birthweight', { y: 'birth_weight_g', x: 'race' }], ['many', 'nhanes', { y: 'bmi', x: 'education' }], ['many', 'lung_cancer', { y: 'cases', x: 'age_group' }, { conf: .99 }],
  ['paired', 'nhanes', { y: 'sbp_first', x: 'sbp_third' }], ['paired', 'epilepsy', { y: 'baseline_seizures', x: 'seizures' }],
  ['cross', 'streptomycin', { x: 'arm', y: 'died', event: 'Yes' }], ['cross', 'nhanes', { x: 'smoking', y: 'health' }], ['cross', 'birthweight', { x: 'hypertension', y: 'low_weight', event: 'Yes' }],
  ['corr', 'nhanes', { x: 'age', y: 'sbp_first' }], ['corr', 'birthweight', { x: 'mother_weight_lb', y: 'birth_weight_g' }],
  ['lm', 'birthweight', { y: 'birth_weight_g', x: 'smoker' }], ['lm', 'birthweight', { y: 'birth_weight_g', x: 'smoker', cov: ['race', 'mother_weight_lb', 'mother_age'] }], ['lm', 'nhanes', { y: 'sbp_first', x: 'bmi', cov: ['age', 'sex', 'smoking', 'education'] }], ['lm', 'nhanes', { y: 'sbp_first', x: 'bmi', cov: ['age', 'smoking'] }, { robust: true }],
  ['logit', 'birthweight', { y: 'low_weight', event: 'Yes', x: 'smoker', cov: ['race', 'mother_weight_lb'] }], ['logit', 'nhanes', { y: 'diabetes', event: 'Yes', x: 'bmi', cov: ['age', 'sex', 'income_ratio', 'health'] }], ['logit', 'streptomycin', { y: 'improved', event: 'No', x: 'arm' }],
  ['rr', 'streptomycin', { y: 'improved', event: 'Yes', x: 'arm', cov: ['condition'] }], ['rr', 'nhanes', { y: 'active', event: 'Yes', x: 'education', cov: ['age', 'sex'] }],
  ['count', 'lung_cancer', { y: 'cases', x: 'city', cov: ['age_group'], time: 'population' }], ['count', 'epilepsy', { y: 'seizures', x: 'treatment', cov: ['age', 'baseline_seizures'] }], ['count', 'epilepsy', { y: 'seizures', x: 'treatment', cov: ['age', 'baseline_seizures'] }, { nb: true }], ['count', 'birthweight', { y: 'visits', x: 'race', cov: ['mother_age'] }, { nb: true }],
  ['ordinal', 'streptomycin', { y: 'xray_6m', x: 'arm', cov: ['condition'] }], ['ordinal', 'nhanes', { y: 'health', x: 'smoking', cov: ['age', 'bmi'] }],
  ['multi', 'birthweight', { y: 'race', x: 'mother_age', cov: ['smoker'] }], ['multi', 'nhanes', { y: 'smoking', x: 'education', cov: ['age', 'sex'] }]
];
exports.cases = C.map(([id, data, v, o = {}]) => { const x = X[id], opt = { conf: .95, ...o }, f = z => typeof z === 'function' ? z(v, opt) : z, name = [id, data, ...Object.entries(v).map(([k, w]) => `${k}=${w}`), ...Object.entries(o).map(([k, w]) => `${k}=${w}`)].join(' ');
  return { name, tol: x.tol || 1e-5, run: () => { const r = M.run(id, { d: load(data), v, o: opt }); return { js: x.js(r.num, opt), code: r.code.filter(l => l !== 'plot(m)').join('\n'), r: [x.pre ? x.pre(v) : '', f(x.r)].join('\n').replace(/CONF/g, opt.conf) }; } }; });
Object.assign(exports, { S, D, M, load });
