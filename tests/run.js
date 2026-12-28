// node tests/run.js : compare every method with R (tests/reference.json) and test the rest
const fs = require('fs'), path = require('path'), { cases, S, D, M, load } = require('./cases.js'), f = n => path.join(__dirname, n);
if (process.argv.includes('--emit')) { fs.writeFileSync(f('cases.json'), JSON.stringify(cases.map(c => { const r = c.run(); return { name: c.name, code: r.code, r: r.r }; }))); console.log('wrote tests/cases.json'); process.exit(); }
let ok = 0, bad = 0, worst = 0, nums = 0; const check = (what, t) => { let r; try { r = t(); } catch (e) { r = false; what += ' : ' + e.message; } if (r) ok++; else { bad++; console.log('FAIL ', what); } };
const ref = JSON.parse(fs.readFileSync(f('reference.json'))), gap = (a, b) => Math.abs(a - b) / Math.max(1e-6, Math.abs(b));
for (const c of cases) check(c.name, () => { const j = c.run().js, r = ref[c.name]; if (!r || r.length !== j.length) throw new Error(`${j.length} numbers here, ${r && r.length} from R`); const g = j.map((v, i) => Math.abs(v - r[i]) < 1e-9 ? 0 : gap(v, r[i])), m = Math.max(...g); nums += j.length; worst = Math.max(worst, m); if (m > c.tol) throw new Error(`differs by ${m.toExponential(1)} at number ${g.indexOf(m)}: ${j[g.indexOf(m)]} here, ${r[g.indexOf(m)]} in R`); return true; });
console.log(`${nums} numbers compared with R; largest relative difference ${worst.toExponential(1)}`);

// reading files
const T = (t, s) => D.fromText(t, 't', 't.csv', s), v = (d, c) => D.col(d, c).val;
check('plain CSV keeps its columns', () => { const d = T('id,sex,age\n1,M,30\n2,F,40\n3,F,50'); return v(d, 'sex').join() === 'M,F,F' && v(d, 'age').join() === '30,40,50'; });
check('quotes, commas and line breaks inside text', () => { const d = T('a,b\n"x, y",1\n"say ""hi""\nthere",2\nz,3'); return d.n === 3 && D.col(d, 'a').raw[1] === 'say "hi"\nthere' && v(d, 'b').join() === '1,2,3'; });
check('finds semicolons and decimal commas', () => { const d = T('a;b\n1,5;x\n2,5;y\n3,5;x'); return v(d, 'a').join() === '1.5,2.5,3.5'; });
check('semicolons win when the values use decimal commas', () => { const d = T('g;"v, mmol"\na;1,5\nb;2,5\na;4,1'); return d.cols.length === 2 && v(d, 'v, mmol').join() === '1.5,2.5,4.1'; });
check('tabs, byte-order mark, thousands', () => { const d = T('\ufeffa\tb\n1,200\tx\n5\ty\n7\tx'); return v(d, 'a')[0] === 1200; });
check('missing stays missing, never 0', () => { const d = T('a,b\n1,x\nNA,y\n,x\n4,y\n9,x'); return v(d, 'a')[1] === null && v(d, 'a')[2] === null && D.complete(d, ['a', 'b']).n === 3; });
check('codes with leading zeros are not numbers', () => D.col(T('zip,b\n0123,1\n0456,2\n0123,3'), 'zip').type !== 'num');
check('text among numbers can be made missing', () => { const d = T('a,b\n1,1\n2,2\n3,3\n4,4\nunknown,5\n6,9'), c = D.col(d, 'a'); const t = c.type; D.setType(c, 'num'); return t !== 'num' && c.lost === 1 && c.val[4] === null; });
check('known orders are used', () => D.col(T('a,b\nhigh,1\nlow,2\nmedium,3\nlow,4'), 'a').levels.join() === 'low,medium,high');
check('IDs are left out', () => D.col(T('id,b\n' + [...Array(20)].map((_, i) => `${i + 1},${i % 3}`).join('\n')), 'id').type === 'skip');

// behaviour
const run = (id, d, v, o) => M.run(id, { d, v, o }), throws = (t, re) => { try { t(); return false; } catch (e) { return re.test(e.message); } };
check('missing rows are dropped and reported', () => { const d = load('nhanes'), r = run('lm', d, { y: 'sbp_first', x: 'bmi' }); return r.used.dropped > 0 && r.used.n + r.used.dropped === d.n && r.used.n === r.num.m.n; });
check('perfect separation is flagged', () => { const d = T('y,x\n' + [1, 2, 3, 4, 5, 6, 7, 8].map(i => `${i > 4 ? 'yes' : 'no'},${i}`).join('\n')); return run('logit', d, { y: 'y', x: 'x', event: 'yes' }).warn.some(w => /separates/.test(w)); });
check('repeated predictor is left out, not fatal', () => { const d = T('y,x,z\n' + [3, 1, 4, 1, 5, 9, 2, 6].map((v, i) => `${v},${i},${2 * i}`).join('\n')), r = run('lm', d, { y: 'y', x: 'x', cov: ['z'] }); return r.num.m.aliased.join() === 'z'; });
check('same variable twice is refused', () => throws(() => run('lm', load('nhanes'), { y: 'bmi', x: 'bmi' }), /twice/));
check('three groups refused by the t-test', () => throws(() => run('two', load('birthweight'), { y: 'visits', x: 'race' }), /exactly two/));
check('negative or fractional counts refused', () => throws(() => run('count', load('nhanes'), { y: 'bmi', x: 'age' }), /whole numbers/));
check('risk ratio by hand: 4/55 and 14/52', () => { const r = run('cross', load('streptomycin'), { x: 'arm', y: 'died', event: 'Yes' }).num.two[0]; return Math.abs(r.rr.est - (4 / 55) / (14 / 52)) < 1e-12; });
check('names with spaces and symbols work', () => { const d = T('Blood pressure (mm),"Group, A"\n1,x\n2,y\n4,x\n3,y\n9,x\n5,y'); const r = run('two', d, { y: 'Blood pressure (mm)', x: 'Group, A' }); return r.code.some(l => l.includes('`Blood pressure (mm)`')); });
check('HTML in data is escaped', () => { const d = T('y,x\n1,<img src=x>\n2,b\n3,<img src=x>\n5,b'); return !run('two', d, { y: 'y', x: 'x' }).key.join('').includes('<img'); });
check('Table 1 counts and SMD', () => { const t = M.table1(load('birthweight'), ['mother_age', 'race', 'hypertension'], 'low_weight', { p: true }), a = load('birthweight'), g = l => D.col(a, 'mother_age').val.filter((_, i) => D.col(a, 'low_weight').val[i] === l), x = g('No'), z = g('Yes'); return Math.abs(t.rows[0].smd - Math.abs(S.mean(x) - S.mean(z)) / Math.sqrt((S.variance(x) + S.variance(z)) / 2)) < 1e-12 && t.rows.some(r => r.cells[0] === 'Black'); });
check('every method runs on every suggestion in every example', () => { for (const k of Object.keys(window.EXAMPLE_DATA)) { const d = load(k), c = d.cols.filter(q => q.type !== 'skip'); for (const y of c) for (const x of c) for (const id of M.suggest(d, y.name, x.name)) { let r; try { r = run(id, d, { y: y.name, x: x.name }); } catch (e) { if (/converge|only one|at least two groups|does not vary|not vary|fewer than two|twice/.test(e.message)) continue; throw new Error(`${k} ${id} ${y.name} ~ ${x.name}: ${e.message}`); } if (/NaN|undefined/.test(JSON.stringify([r.key, r.tables]))) throw new Error(`${k} ${id} ${y.name} ~ ${x.name} shows NaN`); } } return true; });
console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
