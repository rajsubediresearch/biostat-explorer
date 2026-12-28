/* BioStat Explorer: reading data and deciding what each column is.
 * A dataset is {name, file, n, cols: [column]}; a column is
 * {name, raw: [string|null], type: 'num'|'cat'|'skip', levels: [string], val: [number|string|null], note} */
(function (root) {
'use strict';
const D = {};
const NA = new Set(['', 'na', 'n/a', '#n/a', 'nan', 'null', 'none given', '.', '-']);
const NUM = /^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?([eE][-+]?\d+)?$/;
const toNum = s => s != null && NUM.test(s) && /\d/.test(s) ? Number(s.replace(/,/g, '')) : null;

// Delimited text following the CSV rules: quotes, doubled quotes, line breaks inside quotes
D.parse = function (text, sep) {
  const rows = []; let row = [], cur = '', q = false, was = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"' && !cur.trim()) { q = true; was = true; cur = ''; }
    else if (c === sep) { row.push(was ? cur : cur.trim()); cur = ''; was = false; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(was ? cur : cur.trim()); if (row.length > 1 || row[0] !== '') rows.push(row); row = []; cur = ''; was = false; }
    else cur += c; }
  row.push(was ? cur : cur.trim()); if (row.length > 1 || row[0] !== '') rows.push(row); return rows;
};
D.sniff = text => { const l = text.split(/\r?\n/).filter(x => x.trim()).slice(0, 20); let best = ',', top = 0; for (const s of ['\t', ';', '|']) { const c = l.map(x => D.parse(x, s)[0]?.length || 0); if (c[0] > 1 && c.every(v => v === c[0])) return s; } for (const s of [',', '\t', ';', '|']) { const c = l.map(x => D.parse(x, s)[0]?.length || 0), m = c[0]; if (m > 1 && c.filter(v => v === m).length / c.length > .7 && m > top) { top = m; best = s; } } return best; };

const ORDERS = [['no', 'yes'], ['false', 'true'], ['never', 'former', 'current'], ['never', 'ex', 'current'], ['low', 'medium', 'high'], ['low', 'middle', 'high'], ['low', 'moderate', 'high'], ['none', 'mild', 'moderate', 'severe'], ['mild', 'moderate', 'severe'], ['poor', 'fair', 'good', 'very good', 'excellent'], ['control', 'treatment'], ['placebo', 'treatment'], ['normal', 'pre-hypertensive', 'hypertensive'], ['worsened', 'stable', 'improved']];
function orderLevels(u) {
  if (u.every(v => toNum(v) != null)) return u.sort((a, b) => toNum(a) - toNum(b));
  const low = u.map(v => v.toLowerCase()); for (const o of ORDERS) if (low.every(v => o.includes(v))) return u.sort((a, b) => o.indexOf(a.toLowerCase()) - o.indexOf(b.toLowerCase()));
  const k = low.findIndex(v => /^(control|placebo|reference|unexposed)$/.test(v)), s = u.slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true })); if (k >= 0) { const r = u[k]; return [r, ...s.filter(v => v !== r)]; } return s;
}
D.setType = function (c, type, levels) { // (re)derive the values used in analyses
  c.type = type; if (type === 'num') { c.val = c.raw.map(toNum); c.levels = []; }
  else { c.val = c.raw.slice(); const u = [...new Set(c.raw.filter(v => v != null))]; c.levels = levels && levels.filter(v => u.includes(v)).length === u.length ? levels.filter(v => u.includes(v)) : orderLevels(u); }
  c.missing = c.val.filter(v => v == null).length; c.lost = type === 'num' ? c.raw.filter((v, i) => v != null && c.val[i] == null).length : 0;
};
function guess(c, n) {
  const v = c.raw.filter(x => x != null), u = new Set(v), nums = v.filter(x => toNum(x) != null), zero = v.some(x => /^0\d/.test(x)); c.note = '';
  if (!v.length) { c.note = 'Empty column'; return 'skip'; }
  if (u.size === 1) c.note = 'Only one value';
  if (nums.length === v.length && !zero) {
    if (u.size <= 2) return 'cat';
    if (/(^|[^a-z])(id|no|number)$/i.test(c.name) && u.size === v.length) { c.note = 'Looks like an ID'; return 'skip'; }
    if (u.size <= 5 && v.every(x => Number.isInteger(toNum(x)))) c.note = `Only ${u.size} different values. If these are codes, change it to Category`;
    return 'num';
  }
  if (nums.length > .7 * v.length && !zero) { const bad = [...new Set(v.filter(x => toNum(x) == null))]; c.note = `Has text among the numbers (${bad.slice(0, 3).join(', ')}). Change it to Number to treat those as missing`; }
  if (u.size > 30 || (u.size === v.length && n > 12)) { c.note = c.note || `${u.size} different texts, so it is left out`; return 'skip'; }
  return 'cat';
}
D.fromRows = function (rows, name, file, levels) {
  if (rows.length < 2) throw new Error('The file needs a header row and at least one row of data.');
  const w = Math.max(...rows.map(r => r.length)), seen = {}; let head = Array.from({ length: w }, (_, j) => String(rows[0][j] ?? '').trim() || `column_${j + 1}`); head = head.map(h => { seen[h] = (seen[h] || 0) + 1; return seen[h] > 1 ? `${h}_${seen[h]}` : h; });
  const body = rows.slice(1), cols = head.map((nm, j) => ({ name: nm, raw: body.map(r => { const v = r[j] == null ? '' : String(r[j]).trim(); return NA.has(v.toLowerCase()) ? null : v; }) })).filter((c, j) => !(rows[0][j] == null || rows[0][j] === '') || c.raw.some(v => v != null));
  const ragged = body.filter(r => r.length !== rows[0].length).length;
  cols.forEach(c => { const l = levels && levels[c.name]; D.setType(c, l ? 'cat' : guess(c, body.length), l); });
  return { name, file, n: body.length, cols, warn: ragged ? `${ragged} rows have more or fewer values than the header. Check the separator and any commas inside text.` : '' };
};
D.fromText = function (text, name, file, sep, levels) {
  text = text.replace(/^\ufeff/, ''); sep = sep || D.sniff(text); let rows = D.parse(text, sep);
  if (sep === ';' || sep === '\t') { // decimal commas, as saved by Excel in much of Europe
    const cells = rows.slice(1).flat(); if (cells.some(v => /^-?\d+,(\d{1,2}|\d{4,})$/.test(v)) && !cells.some(v => /^-?\d+\.\d+$/.test(v))) rows = rows.map((r, i) => i ? r.map(v => /^-?\d+,\d+$/.test(v) ? v.replace(',', '.') : v) : r); }
  if (rows[0].length < 2 && rows.length > 1 && /[,;\t|]/.test(text)) throw new Error('Only one column was found. Choose the separator that the file uses.');
  const d = D.fromRows(rows, name, file, levels); d.sep = sep; return d;
};
D.col = (d, name) => d.cols.find(c => c.name === name);
// Rows with a value in every named column; how many were left out, and why
D.complete = function (d, names) { const cs = [...new Set(names)].map(n => D.col(d, n)), ix = []; for (let i = 0; i < d.n; i++) if (cs.every(c => c.val[i] != null)) ix.push(i); return { ix, n: ix.length, dropped: d.n - ix.length, why: cs.filter(c => c.missing).map(c => `${c.name} ${c.missing}`) }; };
if (typeof module !== 'undefined') module.exports = D; root.Data = D;
})(typeof window !== 'undefined' ? window : globalThis);
