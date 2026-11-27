/* ===== Food Holding P&L Hub — application ===== */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lsGet = (k, d) => { try { const v = localStorage.getItem('fhpl.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem('fhpl.' + k, JSON.stringify(v)); } catch {} };

/* ---------- state ---------- */
const S = {
  view: lsGet('view', 'overview'), period: lsGet('period', null), scn: lsGet('scn', 'A'), cmp: lsGet('cmp', 'LM'), unit: lsGet('unit', 'M'),
  stmtEnt: 'FH', stmtMode: 'cur', stmtStat: false, hideZero: true, stmtDivs: null, collapsed: {},
  entryEnt: lsGet('entryEnt', 'NRTC'), trendMetric: 'NS',
  docs: new Map(), approvals: new Map(), notes: new Map(), activity: [],
  db: null, user: null, me: null, canWrite: true, isAdmin: false, loaded: false, slow: false, readOnlyHit: false,
  names: {},
};
const PERIODS = []; for (let y = 2025; y <= 2027; y++) for (let m = 1; m <= 12; m++) PERIODS.push(`${y}-${String(m).padStart(2, '0')}`);
const docId = (scn, per, ent) => `${scn}_${per}_${ent}`;

/* ---------- data access ---------- */
function rawDoc(scn, per, ent) { return S.docs.get(docId(scn, per, ent)); }
function hasEntity(scn, per, ent) { const d = rawDoc(scn, per, ent); return !!(d && d.values && Object.keys(d.values).length); }
function values(scn, per, ent) {
  if (ent === 'FH') {
    const parts = ['NRTC', 'MIRAK', 'ELIM'].filter(e => hasEntity(scn, per, e));
    if (parts.length) return addValues(parts.map(e => rawDoc(scn, per, e).values));
    return hasEntity(scn, per, 'FHL') ? rawDoc(scn, per, 'FHL').values : null;
  }
  return hasEntity(scn, per, ent) ? rawDoc(scn, per, ent).values : null;
}
const sheet = (scn, per, ent) => { const v = values(scn, per, ent); return v ? calcSheet(v) : null; };
function cmpLabel(cmp, per = S.period) { const t = compareTarget(S.scn, per, cmp); return cmp === 'LM' || cmp === 'LY' ? `${SCN[t.scn].n} ${periodLabel(t.period)}` : `${SCN[t.scn].n} ${periodLabel(t.period)}`; }
function cmpSheet(ent) { const t = compareTarget(S.scn, S.period, S.cmp); return sheet(t.scn, t.period, ent); }
function statusOf(scn, per, ent) {
  const id = docId(scn, per, ent); const a = S.approvals.get(id);
  if (a && a.state === 'approved') return 'approved';
  const d = S.docs.get(id); if (!d || !d.values || !Object.keys(d.values).length) return 'missing';
  return d.status === 'submitted' ? 'submitted' : 'draft';
}
const STATUS_TXT = { approved: 'Approved', submitted: 'Submitted', draft: 'Draft', missing: 'No data' };
function activeDivs(...sheets) {
  return ALL_DIVS.filter(d => sheets.some(s => s && s.divs[d] && (Math.abs(s.divs[d].NS) > 0.5 || Math.abs(s.divs[d].NIBT) > 0.5 || Math.abs(s.divs[d].OPEX) > 0.5 || Math.abs(s.divs[d].EBITDA) > 0.5)));
}

/* ---------- formatting ---------- */
function fmt(v, unit = S.unit, dp) {
  if (v == null || !isFinite(v)) return '–';
  if (Math.abs(v) < 0.005) return '–';
  if (unit === 'M') { const d = dp ?? 2; if (Math.abs(v / 1e6) < 0.5 * Math.pow(10, -d)) v = 0; return (v / 1e6).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  if (unit === 'K') return (v / 1e3).toLocaleString('en-US', { maximumFractionDigits: dp ?? 0 });
  return v.toLocaleString('en-US', { maximumFractionDigits: dp ?? 0 });
}
const unitLbl = () => ({ M: 'AED M', K: 'AED K', AED: 'AED' }[S.unit]);
const pct = (v, dp = 1) => (v == null || !isFinite(v) ? '–' : (v * 100).toFixed(dp) + '%');
const ppt = v => (v == null || !isFinite(v) ? '–' : (v >= 0 ? '+' : '') + (v * 100).toFixed(1) + ' pts');
function deltaCls(d, fav) { if (Math.abs(d) < 0.5) return 'flat'; return (d > 0) === (fav > 0) ? 'good' : 'bad'; }
const signed = (v, unit) => (v > 0 ? '+' : '') + fmt(v, unit);
const fmtRaw = v => (v == null || v === 0 ? '' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
function parseNum(s) {
  if (s == null) return 0; s = String(s).trim(); if (!s || s === '-' || s === '–') return 0;
  let neg = false; if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[,\sAEDaed]/g, ''); const v = parseFloat(s); return isFinite(v) ? (neg ? -v : v) : NaN;
}
function ago(t) { if (!t) return ''; const s = (Date.now() - t) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago'; return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
const who = id => (id && S.names[id]) || (id === S.me ? 'You' : id ? 'Teammate' : 'Import');

/* ---------- toasts & modal ---------- */
function toast(msg, err) { const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; $('#toasts').appendChild(t); setTimeout(() => t.remove(), err ? 6000 : 3200); }
function modal({ title, body, actions }) {
  return new Promise(res => {
    const sc = document.createElement('div'); sc.className = 'scrim';
    sc.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mdl-t"><div class="mh"><h2 id="mdl-t"></h2></div><div class="mb"></div><div class="mf"></div></div>`;
    $('#mdl-t', sc).textContent = title;
    const mb = $('.mb', sc); if (typeof body === 'string') mb.innerHTML = body; else if (body) mb.appendChild(body);
    const close = v => { sc.remove(); document.removeEventListener('keydown', onKey); res(v); };
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    (actions || [{ label: 'Close', value: null }]).forEach(a => {
      const b = document.createElement('button'); b.className = 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : ''); b.textContent = a.label;
      b.onclick = () => { if (a.onClick) { const r = a.onClick(sc); if (r === false) return; } close(a.value); }; $('.mf', sc).appendChild(b);
    });
    sc.addEventListener('click', e => { if (e.target === sc) close(null); });
    document.body.appendChild(sc); const f = $('.mf .primary', sc) || $('.mf .btn', sc); f && f.focus();
  });
}
const confirmBox = (title, text, label = 'Continue', danger) => modal({ title, body: `<p style="margin:0">${esc(text)}</p>`, actions: [{ label: 'Cancel', value: false }, { label, value: true, primary: !danger, danger }] });

/* ---------- lazy libraries ---------- */
const LIBS = {
  excel: 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js',
  jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  autotable: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.31/jspdf.plugin.autotable.min.js',
};
const loaded = {};
function loadScript(k) { return loaded[k] || (loaded[k] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = LIBS[k]; s.onload = res; s.onerror = () => { delete loaded[k]; rej(new Error('Could not load ' + k)); }; document.head.appendChild(s); })); }

/* ---------- saving files ---------- */
async function saveFile(filename, data) {
  const dl = await window.claude?.use?.('downloads').catch(() => null);
  if (!dl) { toast('Downloads are not available in this view. Open the page in a browser to export.', true); return; }
  try { const r = await dl.save({ filename, data }); if (r && r.status === 'saved') toast('Saved ' + filename); }
  catch (e) { if (e && e.code === 'declined') return; toast('Export was not saved: ' + (e?.message || e?.code || 'unknown error'), true); }
}

/* ---------- db writes ---------- */
const writeQueue = new Map();
async function serialWrite(path, fn) {
  const prev = writeQueue.get(path) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  writeQueue.set(path, next); return next;
}
function writeErr(e) {
  if (e && e.code === 'invalid_argument') { S.readOnlyHit = true; toast('You have view-only access, so changes cannot be saved. Ask the owner for Contributor access.', true); render(); }
  else if (e && e.code === 'quota_exceeded') toast('The database is full: ' + e.message, true);
  else toast('Could not save: ' + (e?.message || e?.code || 'unknown error'), true);
}
async function logActivity(type, text, ref) {
  if (!S.db) return;
  try { await S.db.collection('activity').add({ at: Date.now(), by: S.me || null, type, text, ref: ref || null }); } catch {}
}

/* ---------- icons ---------- */
const IC = {
  overview: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  entry: '<path d="M4 4h16v16H4zM4 10h16M10 4v16"/>',
  statement: '<path d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8"/>',
  variance: '<path d="M3 20h18M7 16V9M12 16V4M17 16v-5"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  exports: '<path d="M12 3v12M7 10l5 5 5-5M4 19h16"/>',
  activity: '<path d="M12 7v5l3 2M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z"/>',
  upload: '<path d="M12 21V9M7 14l5-5 5 5M4 5h16"/>', copy: '<path d="M8 8h12v12H8zM4 16V4h12"/>', check: '<path d="M4 12l5 5L20 6"/>', calc: '<path d="M5 3h14v18H5zM8 7h8M8 12h2M12 12h2M16 12h0M8 16h2M12 16h2"/>',
};
const icon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
const VIEWS = [
  { k: 'overview', n: 'Overview', t: 'Division overview' }, { k: 'entry', n: 'Data entry', t: 'Data entry' }, { k: 'statement', n: 'P&L statement', t: 'P&L statement' },
  { k: 'variance', n: 'Variance analysis', t: 'Variance analysis' }, { k: 'trend', n: 'Monthly trend', t: 'Monthly trend' }, { k: 'exports', n: 'Reports & export', t: 'Reports & export' }, { k: 'activity', n: 'Activity', t: 'Activity' },
];

/* ---------- shell ---------- */
function renderShell() {
  $('#nav').innerHTML = VIEWS.map(v => `<button data-view="${v.k}" ${S.view === v.k ? 'aria-current="page"' : ''} title="${v.n}">${icon(v.k)}<span>${v.n}</span></button>`).join('');
  $$('#nav button').forEach(b => b.onclick = () => go(b.dataset.view));
  const v = VIEWS.find(x => x.k === S.view) || VIEWS[0];
  $('#ctx-title').textContent = v.t;
  $('#ctx-sub').textContent = `${SCN[S.scn].n} · ${periodLong(S.period)} · compared with ${cmpLabel(S.cmp)}`;
  $('#sel-period').innerHTML = PERIODS.map(p => `<option value="${p}" ${p === S.period ? 'selected' : ''}>${periodLabel(p)}${anyData(p) ? '' : ' ·'}</option>`).join('');
  $('#sel-scn').innerHTML = SCENARIOS.map(s => `<option value="${s.k}" ${s.k === S.scn ? 'selected' : ''}>${s.n}</option>`).join('');
  $('#sel-cmp').innerHTML = COMPARES.filter(c => c.k !== S.scn).map(c => `<option value="${c.k}" ${c.k === S.cmp ? 'selected' : ''}>${c.n}</option>`).join('');
  $$('#seg-unit button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.u === S.unit)));
  const st = $('#conn');
  st.innerHTML = S.db ? `<span class="dot${S.loaded ? '' : ' off'}"></span>${S.loaded ? 'Live · shared with your team' : S.slow ? 'Waiting for the database…' : 'Connecting…'}` : `<span class="dot off"></span>Offline preview · nothing is saved`;
}
function anyData(p) { for (const k of S.docs.keys()) if (k.split('_')[1] === p) return true; return false; }
function go(view) { S.view = view; lsSet('view', view); render(); window.scrollTo(0, 0); }

function render() {
  renderShell();
  const w = $('#work');
  const fn = { overview: vOverview, entry: vEntry, statement: vStatement, variance: vVariance, trend: vTrend, exports: vExports, activity: vActivity }[S.view] || vOverview;
  const banner = !S.db ? `<div class="banner">The shared database is not available in this view (you may be signed out or viewing outside claude.ai). You can look around, but entries are not saved.</div>` : S.readOnlyHit || !S.canWrite ? `<div class="banner info">You have view-only access. You can read every report and export, but data entry is locked.</div>` : '';
  w.innerHTML = banner;
  const el = document.createElement('div'); el.style.display = 'contents'; w.appendChild(el);
  if (!S.loaded && S.db) { el.innerHTML = skeleton(); return; }
  fn(el);
}
function skeleton() { return `<div class="kpis">${'<div class="card kpi"><div class="sk" style="width:60%"></div><div class="sk" style="height:24px"></div><div class="sk" style="width:80%"></div></div>'.repeat(5)}</div><div class="card" style="padding:18px;display:grid;gap:10px">${'<div class="sk"></div>'.repeat(8)}</div>${S.slow ? '<p class="muted">The database has not answered yet. Data will appear as soon as it connects.</p>' : ''}`; }

/* ---------- charts (SVG) ---------- */
const axisM = (v, dp = 0) => Math.abs(v) < 1 ? '0' : fmt(v, 'M', dp);
function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
function hbarChart(rows, { w = 560 } = {}) {
  // rows: [{label, cur, cmp}]
  const rh = 34, top = 8, left = 112, right = 70, h = top + rows.length * rh + 22;
  const mx = Math.max(...rows.map(r => Math.max(r.cur, r.cmp, 0)), 1), mn = Math.min(...rows.map(r => Math.min(r.cur, r.cmp, 0)), 0);
  const span = niceMax(mx - mn), lo = mn < 0 ? -niceMax(-mn) : 0, hi = lo + Math.max(span, niceMax(mx) - lo);
  const x = v => left + ((v - lo) / (hi - lo)) * (w - left - right);
  let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Bar chart">`;
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; s += `<line class="grid-l" x1="${x(v)}" x2="${x(v)}" y1="${top}" y2="${h - 20}"/><text x="${x(v)}" y="${h - 6}" text-anchor="middle">${esc(axisM(v, 1))}</text>`; }
  rows.forEach((r, i) => {
    const y = top + i * rh; const z = x(0);
    s += `<text x="${left - 8}" y="${y + 19}" text-anchor="end" class="lbl">${esc(r.label)}</text>`;
    s += `<rect class="cmp" x="${Math.min(z, x(r.cmp))}" y="${y + 6}" width="${Math.max(1, Math.abs(x(r.cmp) - z))}" height="9" rx="2"><title>${esc(r.label)} comparison: ${esc(fmt(r.cmp))}</title></rect>`;
    s += `<rect class="cur" x="${Math.min(z, x(r.cur))}" y="${y + 16}" width="${Math.max(1, Math.abs(x(r.cur) - z))}" height="11" rx="2"><title>${esc(r.label)}: ${esc(fmt(r.cur))}</title></rect>`;
    s += `<text x="${Math.max(z, x(r.cur)) + 6}" y="${y + 26}">${esc(fmt(r.cur, 'M', 2))}</text>`;
  });
  s += `<line class="axis" x1="${x(0)}" x2="${x(0)}" y1="${top}" y2="${h - 20}"/></svg>`;
  return s;
}
function waterfall(start, steps, end, { w = 1000, labels } = {}) {
  const items = [{ label: labels[0], v: start, kind: 'tot' }, ...steps.map(s => ({ label: s.label, v: s.v, kind: s.v >= 0 ? 'up' : 'down' })), { label: labels[1], v: end, kind: 'tot' }];
  const h = 240, top = 18, bottom = 46, left = 46, right = 10; const bw = (w - left - right) / items.length;
  let run = 0; const bars = items.map((it, i) => { if (it.kind === 'tot') { run = it.v; return { ...it, a: 0, b: it.v }; } const a = run; run += it.v; return { ...it, a, b: run }; });
  const mx = Math.max(...bars.map(b => Math.max(b.a, b.b))), mn = Math.min(0, ...bars.map(b => Math.min(b.a, b.b)));
  const lo = mn < 0 ? -niceMax(-mn) : 0; const hi = niceMax(mx);
  const y = v => top + (1 - (v - lo) / (hi - lo)) * (h - top - bottom);
  let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Gross profit bridge">`;
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; s += `<line class="grid-l" x1="${left}" x2="${w - right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 6}" y="${y(v) + 4}" text-anchor="end">${esc(axisM(v))}</text>`; }
  bars.forEach((b, i) => {
    const x0 = left + i * bw + bw * 0.18, ww = bw * 0.64; const y1 = y(Math.max(b.a, b.b)), y2 = y(Math.min(b.a, b.b));
    s += `<rect class="${b.kind}" x="${x0}" y="${y1}" width="${ww}" height="${Math.max(1.5, y2 - y1)}" rx="2"><title>${esc(b.label)}: ${esc(fmt(b.v))}</title></rect>`;
    s += `<text x="${x0 + ww / 2}" y="${y1 - 5}" text-anchor="middle" class="lbl">${esc((b.kind === 'tot' ? '' : b.v >= 0 ? '+' : '') + fmt(b.v, 'M', b.kind === 'tot' || Math.abs(b.v) >= 5e4 ? 1 : 2))}</text>`;
    s += `<text x="${x0 + ww / 2}" y="${h - bottom + 16}" text-anchor="middle">${esc(b.label)}</text>`;
    if (i < bars.length - 1) s += `<line class="axis" stroke-dasharray="2 3" x1="${x0 + ww}" x2="${x0 + bw}" y1="${y(b.b)}" y2="${y(b.b)}"/>`;
  });
  return s + '</svg>';
}
function lineChart(series, { w = 760, h = 230, pctAxis = false, labels = MONTHS } = {}) {
  // series: [{cls, vals:[n|null], bars?:bool}]
  const top = 14, bottom = 26, left = 50, right = 12; const all = series.flatMap(s => s.vals).filter(v => v != null);
  if (!all.length) return '<div class="empty"><strong>No monthly data yet</strong>Enter or import months to see the trend.</div>';
  let hi = Math.max(...all, 0), lo = Math.min(...all, 0); hi = hi > 0 ? niceMax(hi) : 0; lo = lo < 0 ? -niceMax(-lo) : 0; if (hi === lo) hi = lo + 1;
  const n = labels.length, bw = (w - left - right) / n; const x = i => left + bw * (i + 0.5); const y = v => top + (1 - (v - lo) / (hi - lo)) * (h - top - bottom);
  const f = v => pctAxis ? pct(v, 0) : axisM(v);
  let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Monthly trend">`;
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; s += `<line class="grid-l" x1="${left}" x2="${w - right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 6}" y="${y(v) + 4}" text-anchor="end">${esc(f(v))}</text>`; }
  labels.forEach((l, i) => s += `<text x="${x(i)}" y="${h - 8}" text-anchor="middle">${esc(l)}</text>`);
  series.forEach(se => {
    if (se.bars) se.vals.forEach((v, i) => { if (v == null) return; const y0 = y(0), y1 = y(v); s += `<rect class="${se.cls}" x="${x(i) - bw * 0.3}" y="${Math.min(y0, y1)}" width="${bw * 0.6}" height="${Math.max(1, Math.abs(y1 - y0))}" rx="2"><title>${esc(labels[i])}: ${esc(f(v))}</title></rect>`; });
    else { let d = ''; se.vals.forEach((v, i) => { if (v == null) return; d += (d ? 'L' : 'M') + x(i) + ' ' + y(v); }); s += `<path class="${se.cls}" d="${d}"/>`; let last = -1; se.vals.forEach((v, i) => { if (v != null) last = i; }); if (last >= 0) s += `<circle cx="${x(last)}" cy="${y(se.vals[last])}" r="3.5" class="${se.cls === 'ln' ? 'cur' : 'cmp'}"/>`; }
  });
  return s + '</svg>';
}

/* ---------- Overview ---------- */
function kpiTile(label, cur, cmp, fav, { extra = '', isPct = false, split } = {}) {
  const d = cur != null && cmp != null ? cur - cmp : null;
  const dTxt = d == null ? '' : isPct ? ppt(d) : signed(d);
  const rel = !isPct && d != null && cmp ? ` (${(d / Math.abs(cmp) * 100).toFixed(1)}%)` : '';
  return `<div class="card kpi"><div class="eyebrow">${esc(label)}</div><div class="v">${isPct ? pct(cur) : esc(fmt(cur))}${isPct ? '' : `<small>${unitLbl()}</small>`}</div>
  <div class="cmp">${d == null ? '<span class="faint">No comparison data</span>' : `<span class="delta ${deltaCls(isPct ? d * 1e6 : d, fav)}">${esc(dTxt)}${rel}</span><span>vs ${isPct ? pct(cmp) : esc(fmt(cmp))}</span>`}</div>${split ? `<div class="split">${split}</div>` : ''}${extra}</div>`;
}
function vOverview(el) {
  const cur = sheet(S.scn, S.period, 'FH'), cmp = cmpSheet('FH');
  if (!cur) { el.innerHTML = emptyPeriod(); bindEmpty(el); return; }
  const n = sheet(S.scn, S.period, 'NRTC'), m = sheet(S.scn, S.period, 'MIRAK');
  const sp = k => n || m ? `NRTC ${fmt(n?.total[k] ?? 0)} · Mirak ${fmt(m?.total[k] ?? 0)}` : 'Consolidated figures only';
  const c = cmp?.total;
  const divs = activeDivs(cur, cmp);
  const opDivs = divs.filter(d => d !== 'SUP');
  const maxNS = Math.max(...divs.map(d => Math.abs(cur.divs[d].NS)), 1);
  el.innerHTML = `
  <div class="kpis">
    ${kpiTile('Net sales', cur.total.NS, c?.NS, 1, { split: sp('NS') })}
    ${kpiTile('Gross profit', cur.total.GP, c?.GP, 1, { split: 'GP margin ' + pct(cur.total.GPP) + (c ? ' vs ' + pct(c.GPP) : '') })}
    ${kpiTile('Operating expenses', cur.total.OPEX, c?.OPEX, -1, { split: pct(cur.total.OPP) + ' of net sales' })}
    ${kpiTile('Net profit before tax', cur.total.NIBT, c?.NIBT, 1, { split: 'Net margin ' + pct(cur.total.NPP) })}
    ${kpiTile('EBITDA', cur.total.EBITDA, c?.EBITDA, 1, { split: sp('EBITDA') })}
  </div>
  <div class="grid g-main">
    <div class="card"><div class="card-h"><h2>Division performance</h2><span class="sub">${unitLbl()} · Δ vs ${esc(cmpLabel(S.cmp))}</span><span class="spacer"></span><button class="btn sm ghost" data-go="variance">Open variance analysis →</button></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th class="stick">Division</th><th class="n">Net sales</th><th></th><th class="n">Δ sales</th><th class="n">GP</th><th class="n">GP %</th><th class="n">Δ GP %</th><th class="n">NPBT</th><th class="n">Δ NPBT</th></tr></thead><tbody>
      ${divs.map(d => { const a = cur.divs[d], b = cmp?.divs[d]; return `<tr><td class="stick">${esc(DIV[d].n)}</td><td class="n">${fmt(a.NS)}</td><td><div class="bar-track"><div class="bar-in" style="width:${Math.max(0, a.NS) / maxNS * 100}%"></div></div></td>
        <td class="n">${b ? `<span class="delta ${deltaCls(a.NS - b.NS, 1)}">${signed(a.NS - b.NS)}</span>` : '–'}</td><td class="n">${fmt(a.GP)}</td><td class="n">${pct(a.GPP)}</td>
        <td class="n">${b && a.GPP != null && b.GPP != null ? `<span class="delta ${deltaCls((a.GPP - b.GPP) * 1e6, 1)}">${ppt(a.GPP - b.GPP)}</span>` : '–'}</td><td class="n ${a.NIBT < 0 ? 'neg' : ''}">${fmt(a.NIBT)}</td>
        <td class="n">${b ? `<span class="delta ${deltaCls(a.NIBT - b.NIBT, 1)}">${signed(a.NIBT - b.NIBT)}</span>` : '–'}</td></tr>`; }).join('')}
      <tr class="tot"><td class="stick">Food Holding</td><td class="n">${fmt(cur.total.NS)}</td><td></td><td class="n">${c ? `<span class="delta ${deltaCls(cur.total.NS - c.NS, 1)}">${signed(cur.total.NS - c.NS)}</span>` : '–'}</td><td class="n">${fmt(cur.total.GP)}</td><td class="n">${pct(cur.total.GPP)}</td><td class="n">${c ? `<span class="delta ${deltaCls((cur.total.GPP - c.GPP) * 1e6, 1)}">${ppt(cur.total.GPP - c.GPP)}</span>` : '–'}</td><td class="n">${fmt(cur.total.NIBT)}</td><td class="n">${c ? `<span class="delta ${deltaCls(cur.total.NIBT - c.NIBT, 1)}">${signed(cur.total.NIBT - c.NIBT)}</span>` : '–'}</td></tr>
      </tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>Data status · ${esc(periodLabel(S.period))}</h2><span class="sub">Click a cell to open it</span></div><div class="card-b">${statusMatrix()}</div></div>
  </div>
  <div class="grid g2">
    <div class="card"><div class="card-h"><h2>Gross profit by division</h2><span class="spacer"></span><div class="legend"><span><i style="background:var(--bar-cur)"></i>${esc(SCN[S.scn].n)} ${esc(periodLabel(S.period))}</span><span><i style="background:var(--bar-cmp)"></i>${esc(cmpLabel(S.cmp))}</span></div></div>
      <div class="card-b">${hbarChart(opDivs.filter(d => Math.abs(cur.divs[d].GP) > 1 || Math.abs(cmp?.divs[d].GP || 0) > 1).map(d => ({ label: DIV[d].s, cur: cur.divs[d].GP, cmp: cmp?.divs[d].GP || 0 })))}</div></div>
    <div class="card"><div class="card-h"><h2>Net sales & GP margin · ${S.period.slice(0, 4)}</h2><span class="spacer"></span><button class="btn sm ghost" data-go="trend">Monthly trend →</button></div><div class="card-b">${miniTrend()}</div></div>
  </div>`;
  $$('[data-go]', el).forEach(b => b.onclick = () => go(b.dataset.go));
  bindMatrix(el);
}
function miniTrend() {
  const y = S.period.slice(0, 4); const ns = [], gp = [];
  for (let m = 1; m <= 12; m++) { const s = sheet(S.scn, `${y}-${String(m).padStart(2, '0')}`, 'FH'); ns.push(s ? s.total.NS : null); gp.push(s ? s.total.GPP : null); }
  const last = gp.filter(v => v != null);
  return lineChart([{ cls: 'cur', vals: ns, bars: true }], { h: 200 }) + `<div class="legend" style="margin-top:6px"><span><i style="background:var(--bar-cur)"></i>Net sales (AED M)</span><span>GP margin by month: ${gp.map((v, i) => v == null ? '' : `${MONTHS[i]} ${pct(v, 0)}`).filter(Boolean).join(' · ') || '–'}</span></div>`;
}
function statusMatrix() {
  const ents = ['NRTC', 'MIRAK', 'ELIM'];
  let h = `<div class="matrix-wrap"><div class="matrix"><span></span>${SCENARIOS.map(s => `<span class="h">${s.n}</span>`).join('')}`;
  ents.forEach(e => { h += `<span style="font-weight:600">${ENT[e].n}</span>` + SCENARIOS.map(s => { const st = statusOf(s.k, S.period, e); return `<button data-ent="${e}" data-scn="${s.k}" title="Open ${ENT[e].n} ${s.n}"><span class="pill ${st}">${STATUS_TXT[st]}</span></button>`; }).join(''); });
  const fhl = SCENARIOS.some(s => hasEntity(s.k, S.period, 'FHL'));
  if (fhl) h += `<span style="font-weight:600">Consol. (imported)</span>` + SCENARIOS.map(s => { const st = statusOf(s.k, S.period, 'FHL'); return `<button data-ent="FHL" data-scn="${s.k}"><span class="pill ${st}">${STATUS_TXT[st]}</span></button>`; }).join('');
  return h + '</div></div><p class="muted" style="font-size:12px;margin:12px 0 0">Food Holding = NRTC + Mirak + Eliminations. Months without entity data fall back to an imported consolidated sheet.</p>';
}
function bindMatrix(el) { $$('.matrix button', el).forEach(b => b.onclick = () => { S.entryEnt = b.dataset.ent; S.scn = b.dataset.scn; lsSet('scn', S.scn); lsSet('entryEnt', S.entryEnt); go('entry'); }); }
function emptyPeriod() {
  return `<div class="card"><div class="empty"><strong>No figures for ${esc(SCN[S.scn].n)} ${esc(periodLong(S.period))} yet</strong>
  <span>Enter them in Data entry, import your Excel sheet, or copy last month as a starting point.</span>
  <div class="row" style="justify-content:center"><button class="btn primary" data-go="entry">${icon('entry')}Open data entry</button>${latestPeriod() && latestPeriod() !== S.period ? `<button class="btn" data-jump="${latestPeriod()}">Go to ${esc(periodLabel(latestPeriod()))}</button>` : ''}</div></div>
  <div class="card-b">${statusMatrix()}</div></div>`;
}
function bindEmpty(el) { $$('[data-go]', el).forEach(b => b.onclick = () => go(b.dataset.go)); $$('[data-jump]', el).forEach(b => b.onclick = () => { setPeriod(b.dataset.jump); }); bindMatrix(el); }
function latestPeriod(scn = S.scn) { let best = null; for (const [k, d] of S.docs) { if (d.scenario === scn && d.values && Object.keys(d.values).length && (!best || d.period > best)) best = d.period; } return best; }
function setPeriod(p) { S.period = p; lsSet('period', p); render(); }

/* ---------- Statement rows (shared with export) ---------- */
function statementRows({ statutory = false, hideZeroFor = null } = {}) {
  // returns [{t:'sec'|'acc'|'tot'|'key'|'ratio', label, code?, sec?, val:(sheetLike, div|null)=>n}]
  const rows = [];
  const accVal = c => (s, d) => d ? n0(s.vals[d]?.[c]) : n0(s.totalAcc[c]);
  const line = k => (s, d) => d ? s.divs[d][k] : s.total[k];
  const nz = codes => !hideZeroFor || hideZeroFor.some(s => s && codes.some(c => Math.abs(n0(s.totalAcc[c])) > 0.004 || ALL_DIVS.some(d => Math.abs(n0(s.vals[d]?.[c])) > 0.004)));
  const sec = (k, n) => rows.push({ t: 'sec', label: n, sec: k });
  const accs = k => {
    if (statutory) STAT_GROUPS.filter(g => g.s === k).forEach(g => { const codes = ACCOUNTS.filter(a => a.s === k && a.g === g.g).map(a => a.c); if (nz(codes)) rows.push({ t: 'acc', label: g.g, sec: k, val: (s, d) => codes.reduce((t, c) => t + accVal(c)(s, d), 0) }); });
    else ACCOUNTS.filter(a => a.s === k).forEach(a => { if (nz([a.c])) rows.push({ t: 'acc', label: a.n, code: a.c, sec: k, val: accVal(a.c) }); });
  };
  sec('REV', 'Revenue'); accs('REV'); rows.push({ t: 'tot', label: 'Net sales', val: line('NS') });
  sec('COGS', 'Cost of sales'); accs('COGS'); rows.push({ t: 'tot', label: 'Total COGS', val: line('COGS') });
  rows.push({ t: 'key', label: 'Gross profit', val: line('GP') }); rows.push({ t: 'ratio', label: 'GP % of net sales', pct: true, val: line('GPP') });
  sec('OPEX', 'Operating expenses'); accs('OPEX'); rows.push({ t: 'tot', label: 'Total operating expenses', val: line('OPEX') }); rows.push({ t: 'ratio', label: 'Opex % of net sales', pct: true, val: line('OPP') });
  sec('OTH', 'Other income'); accs('OTH'); rows.push({ t: 'tot', label: 'Total other income', val: line('OTH') });
  rows.push({ t: 'key', label: 'Net income before support allocation', val: line('NIBS') });
  sec('ALLOC', 'Allocations'); accs('ALLOC');
  rows.push({ t: 'key', label: 'Net profit before tax', val: line('NIBT') }); rows.push({ t: 'ratio', label: 'Net margin', pct: true, val: line('NPP') });
  sec('TAX', 'Tax'); accs('TAX');
  rows.push({ t: 'key', label: 'Net business income', val: line('NBI') });
  rows.push({ t: 'key', label: 'EBITDA', val: line('EBITDA') });
  return rows;
}
const withVals = (s, v) => s ? Object.assign({ vals: v || {} }, s) : null;

/* ---------- Statement view ---------- */
function vStatement(el) {
  const ent = S.stmtEnt; const v = values(S.scn, S.period, ent); const t = compareTarget(S.scn, S.period, S.cmp); const vc = values(t.scn, t.period, ent);
  const cur = withVals(v && calcSheet(v), v), cmp = withVals(vc && calcSheet(vc), vc);
  const entOpts = [['FH', 'Food Holding'], ['NRTC', 'NRTC'], ['MIRAK', 'Mirak'], ['ELIM', 'Eliminations']];
  const head = `<div class="card"><div class="card-h"><div class="seg" id="st-ent">${entOpts.map(([k, n]) => `<button data-k="${k}" aria-pressed="${k === ent}">${n}</button>`).join('')}</div>
    <div class="seg" id="st-mode"><button data-k="cur" aria-pressed="${S.stmtMode === 'cur'}">By division</button><button data-k="cmp" aria-pressed="${S.stmtMode === 'cmp'}">vs ${esc(COMPARES.find(c => c.k === S.cmp).n.toLowerCase())}</button></div>
    <div class="seg" id="st-stat"><button data-k="0" aria-pressed="${!S.stmtStat}">Account detail</button><button data-k="1" aria-pressed="${S.stmtStat}">Statutory</button></div>
    <label class="row" style="gap:6px;font-size:12.5px"><input type="checkbox" id="st-hz" ${S.hideZero ? 'checked' : ''}> Hide empty lines</label><span class="spacer"></span><span class="sub">${unitLbl()}</span><button class="btn sm" id="st-x">${icon('exports')}Excel</button></div>`;
  if (!cur) { el.innerHTML = head + `<div class="empty"><strong>No ${esc(ENT[ent]?.n || 'Food Holding')} figures for ${esc(periodLong(S.period))}</strong>Pick another month or enter data first.</div></div>`; bindStmt(el); return; }
  const divs = activeDivs(cur, cmp);
  if (!S.stmtDivs) S.stmtDivs = null;
  const shown = S.stmtMode === 'cmp' ? divs.filter(d => !S.stmtDivs || S.stmtDivs.includes(d)) : divs;
  const rows = statementRows({ statutory: S.stmtStat, hideZeroFor: S.hideZero ? [cur, cmp] : null });
  let thead, body = '';
  const cellv = (r, s, d) => { if (!s) return '–'; const x = r.val(s, d); return r.pct ? pct(x) : fmt(x); };
  const negc = (r, s, d) => { if (!s || r.pct) return ''; const x = r.val(s, d); return x < -0.5 ? 'neg' : ''; };
  if (S.stmtMode === 'cur') {
    thead = `<tr><th class="stick" style="min-width:250px">Account</th>${shown.map(d => `<th class="n">${esc(DIV[d].s)}</th>`).join('')}<th class="n tcol">Total</th></tr>`;
  } else {
    thead = `<tr class="grp"><th class="stick"></th>${shown.map(d => `<th colspan="3" class="bl">${esc(DIV[d].n)}</th>`).join('')}<th colspan="3" class="bl tcol">Total</th></tr>
      <tr><th class="stick" style="min-width:250px">Account</th>${[...shown, null].map(d => `<th class="n bl ${d ? '' : 'tcol'}">${esc(periodLabel(S.period))}</th><th class="n ${d ? '' : 'tcol'}">${esc(cmpLabel(S.cmp).replace(SCN[S.scn].n + ' ', ''))}</th><th class="n ${d ? '' : 'tcol'}">Diff</th>`).join('')}</tr>`;
  }
  let curSec = null;
  rows.forEach(r => {
    if (r.t === 'sec') { curSec = r.sec; const col = S.collapsed[r.sec]; body += `<tr class="sec" data-sec="${r.sec}"><td class="stick" colspan="${S.stmtMode === 'cur' ? shown.length + 2 : shown.length * 3 + 4}">${col ? '▸' : '▾'} ${esc(r.label)}</td></tr>`; return; }
    if (r.t === 'acc' && S.collapsed[r.sec]) return;
    const cls = r.t === 'acc' ? '' : r.t;
    const lab = `<td class="stick">${r.code && r.code.length === 6 ? `<span class="mono faint" style="margin-right:8px">${r.code}</span>` : ''}${esc(r.label)}</td>`;
    if (S.stmtMode === 'cur') body += `<tr class="${cls}">${lab}${shown.map(d => `<td class="n ${negc(r, cur, d)}">${cellv(r, cur, d)}</td>`).join('')}<td class="n tcol ${negc(r, cur, null)}">${cellv(r, cur, null)}</td></tr>`;
    else body += `<tr class="${cls}">${lab}${[...shown, null].map(d => { const a = r.val(cur, d), b = cmp ? r.val(cmp, d) : null; const df = b == null || a == null ? null : a - b; return `<td class="n bl ${d ? '' : 'tcol'}">${cellv(r, cur, d)}</td><td class="n ${d ? '' : 'tcol'}">${cmp ? cellv(r, cmp, d) : '–'}</td><td class="n ${d ? '' : 'tcol'}">${df == null ? '–' : r.pct ? ppt(df) : signed(df)}</td>`; }).join('')}</tr>`;
  });
  el.innerHTML = head + (S.stmtMode === 'cmp' ? `<div class="card-b row" id="st-divs" style="gap:6px"><span class="sub" style="font-size:12px">Divisions:</span>${divs.map(d => `<button class="chip" data-d="${d}" aria-pressed="${!S.stmtDivs || S.stmtDivs.includes(d)}">${esc(DIV[d].s)}</button>`).join('')}</div>` : '') +
    `<div class="tbl-wrap tall"><table class="t"><thead>${thead}</thead><tbody>${body}</tbody></table></div></div>`;
  bindStmt(el);
  $$('tr.sec', el).forEach(tr => tr.onclick = () => { S.collapsed[tr.dataset.sec] = !S.collapsed[tr.dataset.sec]; render(); });
  $$('#st-divs .chip', el).forEach(b => b.onclick = () => { const d = b.dataset.d; let cur = S.stmtDivs || divs.slice(); cur = cur.includes(d) ? cur.filter(x => x !== d) : [...cur, d]; S.stmtDivs = cur.length === divs.length ? null : cur; render(); });
}
function bindStmt(el) {
  $$('#st-ent button', el).forEach(b => b.onclick = () => { S.stmtEnt = b.dataset.k; render(); });
  $$('#st-mode button', el).forEach(b => b.onclick = () => { S.stmtMode = b.dataset.k; render(); });
  $$('#st-stat button', el).forEach(b => b.onclick = () => { S.stmtStat = b.dataset.k === '1'; render(); });
  const hz = $('#st-hz', el); if (hz) hz.onchange = () => { S.hideZero = hz.checked; render(); };
  const x = $('#st-x', el); if (x) x.onclick = () => exportExcel({ only: S.stmtMode === 'cmp' ? ['cmp'] : ['fh', 'nrtc', 'mirak'], entOverride: S.stmtEnt });
}

/* ---------- Variance ---------- */
const VAR_METRICS = [['NS', 'Sales'], ['GP', 'Gross profit'], ['OPEX', 'Opex'], ['NIBT', 'Net profit'], ['EBITDA', 'EBITDA']];
function noteId() { return `${S.scn}_${S.period}_vs_${S.cmp}`; }
function varianceData() {
  const t = compareTarget(S.scn, S.period, S.cmp);
  const g = (ent, which) => which ? sheet(t.scn, t.period, ent) : sheet(S.scn, S.period, ent);
  const fc = g('FH'), fb = g('FH', 1); if (!fc || !fb) return null;
  const nc = g('NRTC'), nb = g('NRTC', 1), mc = g('MIRAK'), mb = g('MIRAK', 1), ec = g('ELIM'), eb = g('ELIM', 1);
  const d = (c, b, div, k) => (c ? (div ? c.divs[div][k] : c.total[k]) : 0) - (b ? (div ? b.divs[div][k] : b.total[k]) : 0);
  const divs = activeDivs(fc, fb);
  const blocks = VAR_METRICS.map(([k, label]) => {
    const fav = METRICS[k].fav;
    const mk = div => {
      const cur = div ? fc.divs[div][k] : fc.total[k], cmp = div ? fb.divs[div][k] : fb.total[k];
      const dT = cur - cmp, dN = d(nc, nb, div, k), dM = d(mc, mb, div, k), dE = d(ec, eb, div, k);
      return { div, name: div ? DIV[div].n : 'Food Holding', cur, cmp, dT, dN, dM, dE, pct: cmp ? dT / Math.abs(cmp) : null, remark: autoRemark(label, div ? DIV[div].n : 'Food Holding', dT, dN, dM, fav) };
    };
    return { k, label, fav, rows: [mk(null), ...divs.map(mk)] };
  });
  const bridge = divs.filter(x => Math.abs(fc.divs[x].GP - fb.divs[x].GP) > 1 || Math.abs(fc.divs[x].NS) > 1 || Math.abs(fb.divs[x].NS) > 1).map(dv => ({ div: dv, ...gpBridge(fc.divs[dv], fb.divs[dv]) }));
  const tb = gpBridge(fc.total, fb.total);
  const splitOK = !!(nc || mc);
  return { blocks, bridge, tb, fc, fb, splitOK, hasElim: !!(ec || eb) };
}
function vVariance(el) {
  const V = varianceData();
  if (!V) { el.innerHTML = `<div class="card"><div class="empty"><strong>Need both sides to compare</strong>${esc(SCN[S.scn].n)} ${esc(periodLabel(S.period))} ${sheet(S.scn, S.period, 'FH') ? 'has data' : 'has no data'}; ${esc(cmpLabel(S.cmp))} ${cmpSheet('FH') ? 'has data' : 'has no data'}. Pick another comparison or enter the missing figures.</div></div>`; return; }
  const notes = (S.notes.get(noteId()) || {}).texts || {};
  const canNote = S.db && S.canWrite && !S.readOnlyHit;
  let html = `<div class="card"><div class="card-h"><h2>Gross profit bridge</h2><span class="sub">${esc(cmpLabel(S.cmp))} → ${esc(SCN[S.scn].n)} ${esc(periodLabel(S.period))} · AED M</span><span class="spacer"></span>
    <button class="btn sm" id="vx-x">${icon('exports')}Excel</button><button class="btn sm" id="vx-p">${icon('exports')}PDF report</button></div>
    <div class="card-b">${waterfall(V.fb.total.GP, V.bridge.filter(b => Math.abs(b.total) >= 1000).map(b => ({ label: DIV[b.div].s, v: b.total })), V.fc.total.GP, { labels: [cmpLabel(S.cmp).replace(SCN[S.scn].n + ' ', ''), periodLabel(S.period)] })}</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th class="stick">Division</th><th class="n">GP % now</th><th class="n">GP % before</th><th class="n">Rate impact</th><th class="n">Revenue impact</th><th class="n">Total Δ GP</th><th>Reading</th></tr></thead><tbody>
    ${[{ div: null, ...V.tb }, ...V.bridge].map(b => `<tr class="${b.div ? '' : 'tot'}"><td class="stick">${esc(b.div ? DIV[b.div].n : 'Food Holding')}</td><td class="n">${pct(b.rc)}</td><td class="n">${pct(b.rb)}</td>
      <td class="n"><span class="delta ${deltaCls(b.rate, 1)}">${signed(b.rate)}</span></td><td class="n"><span class="delta ${deltaCls(b.volume, 1)}">${signed(b.volume)}</span></td><td class="n"><span class="delta ${deltaCls(b.total, 1)}">${signed(b.total)}</span></td>
      <td class="wrap muted" style="font-size:12px">${esc(bridgeText(b))}</td></tr>`).join('')}</tbody></table></div></div>`;
  V.blocks.forEach(B => {
    html += `<div class="card"><div class="card-h"><h2>${esc(B.label)}</h2><span class="sub">${esc(SCN[S.scn].n)} ${esc(periodLabel(S.period))} vs ${esc(cmpLabel(S.cmp))} · ${unitLbl()}</span></div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th class="stick">Division</th><th class="n">${esc(periodLabel(S.period))}</th><th class="n">Compared</th><th class="n">Δ Food Holding</th>${V.splitOK ? '<th class="n">Δ NRTC</th><th class="n">Δ Mirak</th>' : ''}${V.hasElim ? '<th class="n">Δ Elim.</th>' : ''}<th class="n">Δ %</th><th>Auto remark</th><th>Reasons (team commentary)</th></tr></thead><tbody>
    ${B.rows.map(r => { const key = `${B.k}|${r.div || 'FH'}`; return `<tr class="${r.div ? '' : 'tot'}"><td class="stick">${esc(r.name)}</td><td class="n">${fmt(r.cur)}</td><td class="n">${fmt(r.cmp)}</td>
      <td class="n"><span class="delta ${deltaCls(r.dT, B.fav)}">${signed(r.dT)}</span></td>${V.splitOK ? `<td class="n">${signed(r.dN)}</td><td class="n">${signed(r.dM)}</td>` : ''}${V.hasElim ? `<td class="n">${signed(r.dE)}</td>` : ''}
      <td class="n">${r.pct == null ? '–' : (r.pct * 100).toFixed(1) + '%'}</td><td class="wrap muted" style="font-size:12px">${esc(r.remark)}</td>
      <td class="wrap"><textarea class="note" data-key="${esc(key)}" aria-label="Reasons for ${esc(r.name)} ${esc(B.label)}" placeholder="${canNote ? 'Add the business reason…' : 'No commentary'}" ${canNote ? '' : 'readonly'}>${esc(notes[key] || '')}</textarea></td></tr>`; }).join('')}
    </tbody></table></div></div>`;
  });
  el.innerHTML = html;
  $('#vx-x', el).onclick = () => exportExcel({ only: ['variance'] });
  $('#vx-p', el).onclick = () => exportPDF();
  $$('textarea.note', el).forEach(ta => {
    let t; const save = () => saveNote(ta.dataset.key, ta.value);
    ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(save, 900); });
    ta.addEventListener('blur', () => { clearTimeout(t); save(); });
  });
}
function bridgeText(b) {
  const parts = [];
  if (Math.abs(b.rate) >= 5e3) parts.push(`margin ${b.rc > b.rb ? 'up' : 'down'} ${Math.abs((b.rc - b.rb) * 100).toFixed(1)} pts (${signed(b.rate, 'M')}M)`);
  if (Math.abs(b.volume) >= 5e3) parts.push(`revenue ${b.volume >= 0 ? 'adds' : 'costs'} ${fmt(Math.abs(b.volume), 'M')}M at ${pct(b.rb, 0)} margin`);
  return parts.length ? parts.join('; ') : 'No material change';
}
const noteLast = {};
async function saveNote(key, text) {
  if (!S.db || !S.canWrite) return; const id = noteId(); const cur = ((S.notes.get(id) || {}).texts || {})[key] || '';
  if (cur === text || noteLast[id + key] === text) return; noteLast[id + key] = text;
  const ref = S.db.doc('notes/' + id);
  await serialWrite('notes/' + id, async () => {
    try { if (S.notes.has(id)) await ref.update({ texts: { [key]: text }, updatedAt: Date.now(), updatedBy: S.me }); else await ref.set({ texts: { [key]: text }, updatedAt: Date.now(), updatedBy: S.me }); }
    catch (e) { if (e && e.code === 'invalid_argument' && !S.notes.has(id)) { try { await ref.update({ texts: { [key]: text } }); return; } catch {} } writeErr(e); }
  });
}

/* ---------- Trend ---------- */
function vTrend(el) {
  const y = S.period.slice(0, 4); const per = m => `${y}-${String(m).padStart(2, '0')}`;
  const k = S.trendMetric; const isPct = !!METRICS[k].pct;
  const cs = [], bs = []; for (let m = 1; m <= 12; m++) { cs.push(sheet(S.scn, per(m), 'FH')); bs.push(sheet(S.cmp === 'LM' || S.cmp === 'LY' ? 'B' : S.cmp, per(m), 'FH')); }
  const divs = activeDivs(...cs);
  const val = (s, d) => s ? (d ? s.divs[d][k] : s.total[k]) : null;
  const ytd = d => { if (isPct) { let gp = 0, ns = 0; cs.forEach(s => { if (s) { gp += d ? s.divs[d].GP : s.total.GP; ns += d ? s.divs[d].NS : s.total.NS; } }); return ns ? gp / ns : null; } return cs.reduce((t, s) => t + (s ? val(s, d) : 0), 0); };
  const cmpScn = S.cmp === 'LM' || S.cmp === 'LY' ? 'B' : S.cmp;
  el.innerHTML = `<div class="card"><div class="card-h"><h2>${esc(METRICS[k].n)} · ${y}</h2><div class="seg" id="tr-m">${['NS', 'GP', 'GPP', 'OPEX', 'NIBT', 'EBITDA'].map(m => `<button data-k="${m}" aria-pressed="${m === k}">${esc(METRICS[m].n.replace('Net profit before tax', 'NPBT').replace('Operating expenses', 'Opex'))}</button>`).join('')}</div><span class="spacer"></span>
    <div class="legend"><span><i style="background:var(--bar-cur)"></i>${esc(SCN[S.scn].n)}</span><span><i style="background:var(--bar-cmp)"></i>${esc(SCN[cmpScn].n)}</span></div><button class="btn sm" id="tr-x">${icon('exports')}Excel</button></div>
    <div class="card-b">${lineChart(isPct ? [{ cls: 'ln2', vals: bs.map(s => val(s, null)) }, { cls: 'ln', vals: cs.map(s => val(s, null)) }] : [{ cls: 'cur', vals: cs.map(s => val(s, null)), bars: true }, { cls: 'ln2', vals: bs.map(s => val(s, null)) }], { pctAxis: isPct })}</div>
    <div class="tbl-wrap"><table class="t"><thead><tr><th class="stick">Division</th>${MONTHS.map(m => `<th class="n">${m}</th>`).join('')}<th class="n tcol">YTD</th></tr></thead><tbody>
    ${[...divs, null].map(d => `<tr class="${d ? '' : 'tot'}"><td class="stick">${esc(d ? DIV[d].n : 'Food Holding')}</td>${cs.map(s => { const v = val(s, d); return `<td class="n ${!isPct && v < 0 ? 'neg' : ''}">${v == null ? '<span class="faint">·</span>' : isPct ? pct(v) : fmt(v)}</td>`; }).join('')}<td class="n tcol">${isPct ? pct(ytd(d)) : fmt(ytd(d))}</td></tr>`).join('')}
    </tbody></table></div></div>`;
  $$('#tr-m button', el).forEach(b => b.onclick = () => { S.trendMetric = b.dataset.k; render(); });
  $('#tr-x', el).onclick = () => exportExcel({ only: ['trend'] });
}

/* ---------- Activity ---------- */
function vActivity(el) {
  const items = S.activity;
  el.innerHTML = `<div class="card"><div class="card-h"><h2>Recent activity</h2><span class="sub">Saves, imports, submissions and approvals by the team</span></div><div class="card-b">
  ${items.length ? `<ul class="act">${items.map(a => `<li><span class="when">${esc(new Date(a.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span><span><strong>${esc(who(a.by))}</strong> ${esc(a.text)}</span></li>`).join('')}</ul>` : '<div class="empty"><strong>No activity yet</strong>Entries appear here as the team saves, imports, submits and approves figures.</div>'}
  </div></div>
  <div class="card"><div class="card-h"><h2>How this works</h2></div><div class="card-b" style="display:grid;gap:8px;font-size:13px;max-width:780px">
  <p style="margin:0"><strong>One record per entity, scenario and month.</strong> NRTC, Mirak and Eliminations are entered separately; Food Holding is always their sum, so the consolidated P&L, variance and statutory views never need a manual copy.</p>
  <p style="margin:0"><strong>Workflow.</strong> Draft → Submitted → Approved. Approved months are locked; an editor can reopen them.</p>
  <p style="margin:0"><strong>Formulas built in.</strong> Net sales, COGS, GP, opex, other income, support-function allocation, NPBT, net business income and EBITDA are calculated exactly as in the workbook.</p></div></div>`;
}

/* ---------- Data entry ---------- */
const pending = {}; // id -> {div:{code:val}}
let saveTimer = null, saving = false, lastSaved = null;
function entryEditable(id) {
  if (!S.db || !S.canWrite || S.readOnlyHit) return false;
  return statusOf(...id.split('_')) !== 'approved';
}
function vEntry(el) {
  const ent = S.entryEnt, id = docId(S.scn, S.period, ent), doc = S.docs.get(id);
  const E = ENT[ent]; const divs = E.divs; const st = statusOf(S.scn, S.period, ent); const editable = entryEditable(id);
  const vals = currentVals(id);
  const visDivs = ent === 'NRTC' || ent === 'ELIM' || ent === 'FHL' ? divs.filter(d => !['RIP', 'AGR'].includes(d) || Object.keys(vals[d] || {}).length) : divs;
  const appr = S.approvals.get(id);
  el.innerHTML = `
  <div class="card"><div class="card-h">
    <div class="seg" id="en-ent">${ENTITIES.map(e => `<button data-k="${e.k}" aria-pressed="${e.k === ent}">${esc(e.n)}</button>`).join('')}</div>
    <span class="pill ${st}">${STATUS_TXT[st]}</span>
    <span class="savestate" id="savestate">${doc?.updatedAt ? `Last saved ${esc(ago(doc.updatedAt))} by ${esc(who(doc.updatedBy))}` : doc?.source ? `Imported from ${esc(doc.source)}` : 'Not started'}</span>
    <span class="spacer"></span>
    <button class="btn sm" id="en-imp" ${editable ? '' : 'disabled'}>${icon('upload')}Import Excel</button>
    <button class="btn sm" id="en-copy" ${editable ? '' : 'disabled'}>${icon('copy')}Copy from…</button>
    <button class="btn sm" id="en-tools" ${editable ? '' : 'disabled'}>${icon('calc')}Calculate</button>
    ${workflowButtons(id, st)}
  </div>
  <div class="card-b muted" style="font-size:12.5px">${esc(E.note || `${E.n} · ${SCN[S.scn].n} · ${periodLong(S.period)}`)} — type or paste straight from Excel (select a block of cells, copy, click the first cell here, paste). Amounts in AED; costs positive, credits negative, as in the workbook.${st === 'approved' ? ` <strong>Approved${appr?.by ? ' by ' + esc(who(appr.by)) : ''} — locked.</strong>` : ''}</div>
  </div>
  <div class="layout-entry">
    <div class="card"><div class="tbl-wrap tall"><table class="t entry-grid" id="grid"><thead><tr><th class="stick" style="min-width:270px">Account</th>${visDivs.map(d => `<th class="n">${esc(DIV[d].s)}</th>`).join('')}<th class="n tcol">Total</th></tr></thead><tbody>${entryRows(visDivs, vals, editable)}</tbody></table></div></div>
    <div class="side">
      <div class="card"><div class="card-h"><h3>Checks</h3></div><div class="card-b"><ul class="checks" id="checks"></ul></div></div>
      <div class="card"><div class="card-h"><h3>This sheet at a glance</h3></div><div class="card-b" id="glance"></div></div>
    </div>
  </div>`;
  $$('#en-ent button', el).forEach(b => b.onclick = () => { flushSave(); S.entryEnt = b.dataset.k; lsSet('entryEnt', S.entryEnt); render(); });
  $('#en-imp', el).onclick = () => importFlow(id, visDivs);
  $('#en-copy', el).onclick = () => copyFlow(id);
  $('#en-tools', el).onclick = () => calcFlow(id);
  bindWorkflow(el, id);
  bindGrid(el, id, visDivs);
  refreshComputed(id, visDivs);
}
function entryRows(divs, vals, editable) {
  let h = '';
  const inp = (d, c) => { const v = vals[d]?.[c]; return `<td class="n"><input data-d="${d}" data-c="${esc(c)}" inputmode="decimal" value="${esc(fmtRaw(v))}" class="${v < 0 ? 'neg' : ''}" ${editable ? '' : 'readonly'} aria-label="${esc(ACC[c].n)} ${esc(DIV[d].n)}"></td>`; };
  const comp = (k, label, cls) => `<tr class="${cls}" data-line="${k}"><td class="stick">${esc(label)}</td>${divs.map(d => `<td class="n" data-cd="${d}"></td>`).join('')}<td class="n tcol" data-cd="T"></td></tr>`;
  SECTIONS.forEach(sec => {
    h += `<tr class="sec"><td class="stick" colspan="${divs.length + 2}">${esc(sec.n)}</td></tr>`;
    ACCOUNTS.filter(a => a.s === sec.k).forEach(a => { h += `<tr data-acc="${esc(a.c)}"><td class="stick acc"><span class="mono faint" style="display:inline-block;width:52px">${a.c.length === 6 ? a.c : ''}</span>${esc(a.n)}</td>${divs.map(d => inp(d, a.c)).join('')}<td class="n tcol" data-rt="${esc(a.c)}"></td></tr>`; });
    if (sec.total) h += comp(sec.total, sec.totalName, 'tot');
    if (sec.k === 'COGS') h += comp('GP', 'Gross profit', 'key') + comp('GPP', 'GP % of net sales', 'ratio');
    if (sec.k === 'OTH') h += comp('NIBS', 'Net income before support allocation', 'key');
    if (sec.k === 'ALLOC') h += comp('NIBT', 'Net profit before tax', 'key');
    if (sec.k === 'TAX') h += comp('NBI', 'Net business income', 'key') + comp('EBITDA', 'EBITDA', 'key');
  });
  return h;
}
function currentVals(id) {
  const base = JSON.parse(JSON.stringify(S.docs.get(id)?.values || {}));
  Object.entries(pending[id] || {}).forEach(([d, acc]) => { base[d] = base[d] || {}; Object.entries(acc).forEach(([c, v]) => { if (v === 0) delete base[d][c]; else base[d][c] = v; }); });
  return base;
}
function refreshComputed(id, divs) {
  const v = currentVals(id); const s = calcSheet(v);
  $$('#grid tr[data-line]').forEach(tr => { const k = tr.dataset.line; $$('td[data-cd]', tr).forEach(td => { const d = td.dataset.cd; const x = d === 'T' ? s.total[k] : s.divs[d][k]; td.textContent = k === 'GPP' ? pct(x) : fmt(x, 'AED'); td.classList.toggle('neg', k !== 'GPP' && x < -0.5); }); });
  $$('#grid td[data-rt]').forEach(td => { const x = n0(s.totalAcc[td.dataset.rt]); td.textContent = fmt(x, 'AED'); });
  // checks
  const ch = []; const t = compareTarget(S.scn, S.period, 'LM'); const prev = values(t.scn, t.period, S.entryEnt);
  const ic = divs.filter(d => Math.abs(n0(v[d]?.['401120']) - n0(v[d]?.['501103'])) > 1);
  ch.push(ic.length ? ['w', `Internal sales and internal cost differ in ${ic.map(d => DIV[d].s).join(', ')}.`] : ['ok', 'Internal sales match internal cost.']);
  const sfa = divs.reduce((a, d) => a + n0(v[d]?.SFA), 0);
  if (S.entryEnt !== 'ELIM') ch.push(Math.abs(sfa) > 1 ? ['w', `Support allocation does not net to zero (off by ${fmt(sfa, 'AED')}).`] : ['ok', 'Support allocation nets to zero.']);
  const odd = divs.filter(d => s.divs[d].NS > 1e5 && (s.divs[d].GPP < -0.05 || s.divs[d].GPP > 0.6));
  ch.push(odd.length ? ['w', `Unusual GP margin in ${odd.map(d => `${DIV[d].s} (${pct(s.divs[d].GPP)})`).join(', ')}.`] : ['ok', 'GP margins in a normal range.']);
  if (prev) { const ps = calcSheet(prev); const miss = divs.filter(d => Math.abs(ps.divs[d].NS) > 1e4 && Math.abs(s.divs[d].NS) < 1); ch.push(miss.length ? ['x', `No sales yet for ${miss.map(d => DIV[d].s).join(', ')} (had sales last month).`] : ['ok', 'Every division that sold last month has sales.']); }
  const nPend = Object.values(pending[id] || {}).reduce((a, o) => a + Object.keys(o).length, 0);
  if (nPend) ch.push(['w', `${nPend} unsaved change${nPend > 1 ? 's' : ''} — saving automatically.`]);
  const ul = $('#checks'); if (ul) ul.innerHTML = ch.map(([k, t]) => `<li><span class="ic ${k}">${k === 'ok' ? '✓' : k === 'x' ? '!' : '•'}</span><span>${esc(t)}</span></li>`).join('');
  const gl = $('#glance'); if (gl) gl.innerHTML = `<dl class="kv"><dt>Net sales</dt><dd>${fmt(s.total.NS, 'AED')}</dd><dt>Gross profit</dt><dd>${fmt(s.total.GP, 'AED')} · ${pct(s.total.GPP)}</dd><dt>Opex</dt><dd>${fmt(s.total.OPEX, 'AED')}</dd><dt>NPBT</dt><dd>${fmt(s.total.NIBT, 'AED')}</dd><dt>EBITDA</dt><dd>${fmt(s.total.EBITDA, 'AED')}</dd></dl>`;
}
function bindGrid(el, id, divs) {
  const grid = $('#grid', el); if (!grid) return;
  const inputs = () => $$('input', grid);
  grid.addEventListener('focusin', e => { const i = e.target; if (i.tagName !== 'INPUT') return; const v = currentVals(id)[i.dataset.d]?.[i.dataset.c]; i.value = v ? String(v) : ''; setTimeout(() => i.select(), 0); });
  grid.addEventListener('focusout', e => { const i = e.target; if (i.tagName !== 'INPUT') return; commitInput(id, i, divs); const v = currentVals(id)[i.dataset.d]?.[i.dataset.c]; i.value = fmtRaw(v); i.classList.toggle('neg', v < 0); });
  grid.addEventListener('keydown', e => {
    const i = e.target; if (i.tagName !== 'INPUT') return;
    const move = (dr, dc) => { const row = i.closest('tr'); const tds = [...row.children]; const ci = tds.indexOf(i.closest('td')); let r = row; for (;;) { r = dr > 0 ? r.nextElementSibling : r.previousElementSibling; if (!r) return; if (r.dataset.acc) break; } const tgt = r.children[ci + dc]?.querySelector('input') || r.children[ci]?.querySelector('input'); tgt && tgt.focus(); };
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); move(1, 0); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1, 0); }
    else if (e.key === 'Escape') { const v = currentVals(id)[i.dataset.d]?.[i.dataset.c]; i.value = v ? String(v) : ''; i.blur(); }
  });
  grid.addEventListener('paste', e => {
    const i = e.target; if (i.tagName !== 'INPUT' || i.readOnly) return;
    const text = e.clipboardData?.getData('text/plain'); if (!text || !/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    const rows = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(r => r.split('\t'));
    const accRows = $$('tr[data-acc]', grid); const r0 = accRows.indexOf(i.closest('tr')); const c0 = divs.indexOf(i.dataset.d);
    let n = 0, bad = 0;
    rows.forEach((cells, ri) => { const tr = accRows[r0 + ri]; if (!tr) return; cells.forEach((cv, ci) => { const d = divs[c0 + ci]; if (!d) return; const v = parseNum(cv); if (isNaN(v)) { bad++; return; } setPending(id, d, tr.dataset.acc, v); const inp = $(`input[data-d="${d}"]`, tr); if (inp) { inp.value = fmtRaw(v); inp.classList.add('dirty'); inp.classList.toggle('neg', v < 0); } n++; }); });
    toast(`Pasted ${n} cell${n === 1 ? '' : 's'}${bad ? `, skipped ${bad} that were not numbers` : ''}.`);
    refreshComputed(id, divs); scheduleSave(id);
  });
}
function commitInput(id, i, divs) {
  if (i.readOnly) return; const v = parseNum(i.value);
  if (isNaN(v)) { toast(`"${i.value}" is not a number. Use digits, commas and a minus sign or brackets.`, true); return; }
  const old = n0(currentVals(id)[i.dataset.d]?.[i.dataset.c]); if (Math.abs(old - v) < 0.0001) return;
  setPending(id, i.dataset.d, i.dataset.c, v); i.classList.add('dirty'); refreshComputed(id, divs); scheduleSave(id);
}
function setPending(id, d, c, v) { (pending[id] = pending[id] || {}); (pending[id][d] = pending[id][d] || {})[c] = Math.round(v * 100) / 100; }
function scheduleSave(id) { clearTimeout(saveTimer); saveTimer = setTimeout(() => doSave(id), 1200); const ss = $('#savestate'); if (ss) ss.textContent = 'Unsaved changes…'; }
function flushSave() { clearTimeout(saveTimer); Object.keys(pending).forEach(id => doSave(id)); }
const lastLogged = {};
async function doSave(id) {
  const p = pending[id]; if (!p || !Object.keys(p).length || !S.db) return;
  delete pending[id];
  const [scn, period, entity] = id.split('_'); const ref = S.db.doc('pl/' + id);
  const ss = $('#savestate'); if (ss) ss.textContent = 'Saving…';
  await serialWrite('pl/' + id, async () => {
    try {
      const vals = {}; Object.entries(p).forEach(([d, acc]) => { vals[d] = {}; Object.entries(acc).forEach(([c, v]) => vals[d][c] = v); });
      if (S.docs.has(id)) await ref.update({ values: vals, updatedAt: Date.now(), updatedBy: S.me });
      else await ref.set({ scenario: scn, period, entity, values: vals, status: 'draft', updatedAt: Date.now(), updatedBy: S.me, createdBy: S.me });
      lastSaved = Date.now();
      const n = Object.values(p).reduce((a, o) => a + Object.keys(o).length, 0);
      if (!lastLogged[id] || Date.now() - lastLogged[id] > 10 * 60e3) { lastLogged[id] = Date.now(); logActivity('save', `edited ${ENT[entity].n} ${SCN[scn].n} ${periodLabel(period)} (${n} cell${n > 1 ? 's' : ''})`, id); }
      $$('#grid input.dirty').forEach(i => i.classList.remove('dirty'));
      const s2 = $('#savestate'); if (s2) s2.textContent = 'All changes saved';
    } catch (e) {
      // put the edits back so nothing is lost
      Object.entries(p).forEach(([d, acc]) => Object.entries(acc).forEach(([c, v]) => { if (pending[id]?.[d]?.[c] == null) setPending(id, d, c, v); }));
      writeErr(e); const s2 = $('#savestate'); if (s2) s2.textContent = 'Not saved';
    }
  });
}
async function replaceValues(id, vals, how) {
  if (!S.db) return false; const [scn, period, entity] = id.split('_'); const ref = S.db.doc('pl/' + id);
  delete pending[id];
  return serialWrite('pl/' + id, async () => {
    try {
      const prev = S.docs.get(id) || {};
      await ref.set({ scenario: scn, period, entity, values: vals, status: prev.status === 'submitted' ? 'submitted' : 'draft', updatedAt: Date.now(), updatedBy: S.me, createdBy: prev.createdBy || S.me, source: how });
      logActivity('import', `${how} into ${ENT[entity].n} ${SCN[scn].n} ${periodLabel(period)}`, id); return true;
    } catch (e) { writeErr(e); return false; }
  });
}

/* workflow */
function workflowButtons(id, st) {
  if (!S.db || S.readOnlyHit || !S.canWrite) return '';
  if (st === 'approved') return S.isAdmin ? `<button class="btn sm" id="wf-reopen">Reopen</button>` : '';
  let h = '';
  if (st === 'draft') h += `<button class="btn sm primary" id="wf-submit">${icon('check')}Submit for review</button>`;
  if (st === 'submitted') h += `<button class="btn sm ghost" id="wf-draft">Back to draft</button>` + (S.isAdmin ? `<button class="btn sm primary" id="wf-approve">${icon('check')}Approve</button>` : '');
  return h;
}
function bindWorkflow(el, id) {
  const ref = S.db && S.db.doc('pl/' + id); const [scn, per, ent] = id.split('_'); const lbl = `${ENT[ent].n} ${SCN[scn].n} ${periodLabel(per)}`;
  const b = (sel, fn) => { const x = $(sel, el); if (x) x.onclick = fn; };
  b('#wf-submit', async () => { flushSave(); await serialWrite('pl/' + id, () => ref.update({ status: 'submitted', submittedAt: Date.now(), submittedBy: S.me }).then(() => { toast('Submitted for review'); logActivity('submit', `submitted ${lbl} for review`, id); }).catch(writeErr)); });
  b('#wf-draft', async () => { await serialWrite('pl/' + id, () => ref.update({ status: 'draft' }).catch(writeErr)); });
  b('#wf-approve', async () => { try { await S.db.doc('approvals/' + id).set({ state: 'approved', by: S.me, at: Date.now() }); toast('Approved and locked'); logActivity('approve', `approved ${lbl}`, id); } catch (e) { writeErr(e); } });
  b('#wf-reopen', async () => { if (!(await confirmBox('Reopen this sheet?', `${lbl} will go back to draft so it can be edited again.`, 'Reopen'))) return; try { await S.db.doc('approvals/' + id).delete(); await ref.update({ status: 'draft' }); logActivity('reopen', `reopened ${lbl}`, id); } catch (e) { writeErr(e); } });
}

/* copy & calculate */
async function copyFlow(id) {
  const [scn, per, ent] = id.split('_');
  const opts = [['LM', `${SCN[scn].n} ${periodLabel(prevPeriod(per))} (last month)`, scn, prevPeriod(per)], ...SCENARIOS.filter(s => s.k !== scn).map(s => [s.k, `${s.n} ${periodLabel(per)}`, s.k, per]), ['LY', `${SCN[scn].n} ${periodLabel(prevPeriod(per, 12))} (last year)`, scn, prevPeriod(per, 12)]];
  const avail = opts.filter(o => hasEntity(o[2], o[3], ent));
  if (!avail.length) { toast(`There is no other ${ENT[ent].n} sheet to copy from yet.`, true); return; }
  const body = document.createElement('div');
  body.innerHTML = `<p style="margin:0">Replace every value in <strong>${esc(ENT[ent].n)} ${esc(SCN[scn].n)} ${esc(periodLabel(per))}</strong> with a copy of:</p><select class="inp" id="cp-src" style="width:100%">${avail.map((o, i) => `<option value="${i}">${esc(o[1])}</option>`).join('')}</select>
  <label class="row" style="gap:8px;font-size:13px"><input type="checkbox" id="cp-pct"> Scale all values by <input class="inp" id="cp-f" value="100" style="width:70px;height:28px">%</label>`;
  const ok = await modal({ title: 'Copy figures', body, actions: [{ label: 'Cancel', value: false }, { label: 'Copy', value: true, primary: true }] });
  if (!ok) return;
  const o = avail[+$('#cp-src', body).value]; const f = $('#cp-pct', body).checked ? (parseNum($('#cp-f', body).value) || 100) / 100 : 1;
  const src = rawDoc(o[2], o[3], ent).values; const out = {};
  Object.entries(src).forEach(([d, acc]) => { out[d] = {}; Object.entries(acc).forEach(([c, v]) => out[d][c] = Math.round(v * f * 100) / 100); });
  if (await replaceValues(id, out, `Copied from ${o[1]}${f !== 1 ? ` × ${Math.round(f * 100)}%` : ''}`)) toast('Copied');
}
async function calcFlow(id) {
  const [, , ent] = id.split('_'); const E = ENT[ent];
  const body = document.createElement('div');
  body.innerHTML = `<div class="card" style="padding:12px;display:grid;gap:8px"><h3>Support function allocation</h3><p class="muted" style="margin:0;font-size:12.5px">Moves the Support Function's net cost to the divisions you tick, in proportion to their net sales.</p>
   <div class="row" style="gap:6px">${E.divs.filter(d => d !== 'SUP').map(d => `<label class="chip" style="gap:6px"><input type="checkbox" value="${d}" ${['RET', 'HOR', 'NAH', 'RAM'].includes(d) ? 'checked' : ''}>${esc(DIV[d].s)}</label>`).join('')}</div></div>
   <div class="card" style="padding:12px;display:grid;gap:8px"><h3>Corporate tax</h3><label class="row" style="gap:8px;font-size:13px">Rate <input class="inp" id="ct-r" value="${lsGet('ctRate', 15)}" style="width:70px;height:28px">% of net profit before tax, per division</label></div>`;
  const which = await modal({ title: 'Calculate', body, actions: [{ label: 'Cancel', value: null }, { label: 'Allocate support', value: 'sfa' }, { label: 'Calculate tax', value: 'ct', primary: true }] });
  if (!which) return;
  const v = currentVals(id);
  if (which === 'sfa') {
    const targets = $$('input[type=checkbox]:checked', body).map(i => i.value);
    const tmp = JSON.parse(JSON.stringify(v)); ALL_DIVS.forEach(d => { if (tmp[d]) delete tmp[d].SFA; });
    const s = calcSheet(tmp); const pool = s.divs.SUP.NIBS; const nsTot = targets.reduce((a, d) => a + Math.max(0, s.divs[d].NS), 0);
    if (!nsTot) { toast('The ticked divisions have no net sales to allocate against.', true); return; }
    E.divs.forEach(d => setPending(id, d, 'SFA', 0));
    setPending(id, 'SUP', 'SFA', pool); targets.forEach(d => setPending(id, d, 'SFA', -pool * Math.max(0, s.divs[d].NS) / nsTot));
    toast(`Allocated ${fmt(-pool, 'AED')} of support cost`);
  } else {
    const r = parseNum($('#ct-r', body).value) / 100; if (!isFinite(r)) return; lsSet('ctRate', r * 100);
    const s = calcSheet(v); E.divs.forEach(d => { const x = s.divs[d].NIBT; setPending(id, d, 'CT', Math.abs(x) > 0.5 ? x * r : 0); });
    toast(`Corporate tax set at ${(r * 100).toFixed(1)}%`);
  }
  render(); scheduleSave(id);
}

/* import */
const DIV_ALIASES = { 'retail': 'RET', 'horeca': 'HOR', 'nad al hamar': 'NAH', 'nad al hammar': 'NAH', 'nah': 'NAH', 'nah wholesales': 'NAH', 'whole sales (nah)': 'NAH', 'ramba': 'RAM', 'e-commerce': 'ECM', 'ecommerce': 'ECM', 'e-com': 'ECM', 'baniyas supermarket': 'BAN', 'baniyas': 'BAN', 'rent': 'RNT', 'support function': 'SUP', 'support': 'SUP', 'air shipment': 'AIR', 'air ship.': 'AIR', 'market abu dhabi mina-1': 'MAD', 'mina-1': 'MAD', 'banana store': 'BNS', 'banana': 'BNS', 'qsr': 'BNS', 'ripe organic': 'RIP', 'ripe': 'RIP', 'agrinv': 'AGR' };
const NAME_TO_CODE = Object.fromEntries(ACCOUNTS.map(a => [a.n.toLowerCase().replace(/\s+/g, ' ').trim(), a.c]));
NAME_TO_CODE['support function allocation (based on %age of net sales)'] = 'SFA'; NAME_TO_CODE['corporate tax @15%'] = 'CT'; NAME_TO_CODE['zakaat exp'] = 'ZAKAT';
function cellVal(c) { const v = c && c.value; if (v == null) return null; if (typeof v === 'object') { if ('result' in v) return v.result; if (v.richText) return v.richText.map(t => t.text).join(''); if (v instanceof Date) return null; if ('text' in v) return v.text; return null; } return v; }
function parseSheet(ws) {
  const rows = []; ws.eachRow({ includeEmpty: true }, (r, i) => { if (i > 400) return; const a = []; for (let c = 1; c <= Math.min(ws.columnCount || 60, 80); c++) a.push(cellVal(r.getCell(c))); rows.push(a); });
  let hdr = -1, map = {};
  for (let i = 0; i < Math.min(rows.length, 15); i++) { const m = {}; rows[i].forEach((v, ci) => { const k = DIV_ALIASES[String(v ?? '').trim().toLowerCase()]; if (k && m[k] == null) m[k] = ci; }); if (Object.keys(m).length > Object.keys(map).length) { map = m; hdr = i; } }
  if (Object.keys(map).length < 1) return { error: 'No division columns found. The header row must name divisions such as Retail, Horeca, Nad Al Hamar.' };
  let codeCol = -1, nameCol = -1, best = 0;
  for (let ci = 0; ci < 6; ci++) { const n = rows.slice(hdr + 1).filter(r => ACC[String(r[ci] ?? '').trim()]).length; if (n > best) { best = n; codeCol = ci; } }
  for (let ci = 0; ci < 6; ci++) { const n = rows.slice(hdr + 1).filter(r => NAME_TO_CODE[String(r[ci] ?? '').toLowerCase().replace(/\s+/g, ' ').trim()]).length; if (n > 3) { nameCol = ci; break; } }
  const vals = {}, unknown = new Set(); let cells = 0; const seen = new Set();
  rows.slice(hdr + 1).forEach(r => {
    let code = codeCol >= 0 ? String(r[codeCol] ?? '').trim() : '';
    if (!ACC[code] && nameCol >= 0) { const lk = String(r[nameCol] ?? '').toLowerCase().replace(/\s+/g, ' ').trim(); if (NAME_TO_CODE[lk]) code = NAME_TO_CODE[lk]; else if (/^\d{6}$/.test(code)) unknown.add(code); }
    else if (!ACC[code] && /^\d{6}$/.test(code)) unknown.add(code);
    if (!ACC[code] || seen.has(code)) return; seen.add(code);
    Object.entries(map).forEach(([d, ci]) => { const v = r[ci]; const x = typeof v === 'number' ? v : parseNum(v); if (isFinite(x) && Math.abs(x) > 0.004) { (vals[d] = vals[d] || {})[code] = Math.round(x * 100) / 100; cells++; } });
  });
  return { vals, divs: Object.keys(map), accounts: seen.size, cells, unknown: [...unknown], header: hdr + 1 };
}
async function importFlow(id, visDivs) {
  const [scn, per, ent] = id.split('_');
  const body = document.createElement('div');
  body.innerHTML = `<p style="margin:0">Upload the ${esc(ENT[ent].n)} sheet as you prepare it today (account codes down the side, divisions across the top), or the template from Reports & export.</p>
   <label class="drop" id="im-drop" tabindex="0">Drop an .xlsx file here or <strong style="color:var(--accent)">choose a file</strong><input type="file" id="im-file" accept=".xlsx" hidden></label><div id="im-step"></div>`;
  let parsed = null, wb = null;
  const step = $('#im-step', body);
  const showSheet = name => {
    const ws = wb.getWorksheet(name); parsed = parseSheet(ws);
    const sheetSel = `<label class="ctl"><label>Sheet</label><select class="inp" id="im-sheet">${wb.worksheets.map(w => `<option ${w.name === name ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}</select></label>`;
    if (parsed.error) { step.innerHTML = sheetSel + `<div class="banner">${esc(parsed.error)}</div>`; }
    else { const skip = parsed.divs.filter(d => !ENT[ent].divs.includes(d));
      step.innerHTML = sheetSel + `<dl class="kv"><dt>Divisions found</dt><dd>${parsed.divs.map(d => esc(DIV[d].s)).join(', ')}</dd><dt>Accounts matched</dt><dd>${parsed.accounts} of ${ACCOUNTS.length}</dd><dt>Values</dt><dd>${parsed.cells}</dd><dt>Header row</dt><dd>${parsed.header}</dd>
      ${parsed.unknown.length ? `<dt>Not recognised</dt><dd class="muted" style="font-weight:400">${esc(parsed.unknown.slice(0, 12).join(', '))}${parsed.unknown.length > 12 ? '…' : ''} (skipped — detail lines that roll up into another account)</dd>` : ''}
      ${skip.length ? `<dt>Ignored</dt><dd class="muted" style="font-weight:400">${skip.map(d => esc(DIV[d].s)).join(', ')} (not used by ${esc(ENT[ent].n)})</dd>` : ''}</dl>`; skip.forEach(d => delete parsed.vals[d]); }
    const s = $('#im-sheet', step); if (s) s.onchange = () => showSheet(s.value);
  };
  const onFile = async f => {
    if (!f) return; step.innerHTML = '<p class="muted">Reading the workbook…</p>';
    try { await loadScript('excel'); wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer());
      const guess = wb.worksheets.find(w => new RegExp(ent === 'MIRAK' ? 'mirak' : ent === 'NRTC' ? 'nrtc' : 'x^', 'i').test(w.name) && /month/i.test(w.name)) || wb.worksheets[0];
      showSheet(guess.name); } catch (e) { step.innerHTML = `<div class="banner">Could not read that file: ${esc(e.message || e)}. Save it as .xlsx and try again.</div>`; }
  };
  const drop = $('#im-drop', body), fi = $('#im-file', body);
  fi.onchange = () => onFile(fi.files[0]);
  drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); } };
  ['dragover', 'dragenter'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => onFile(e.dataTransfer.files[0]));
  const ok = await modal({ title: `Import into ${ENT[ent].n} · ${SCN[scn].n} ${periodLabel(per)}`, body, actions: [{ label: 'Cancel', value: false }, { label: 'Replace sheet with import', value: true, primary: true, onClick: () => { if (!parsed || parsed.error || !parsed.cells) { toast('Choose a file with recognisable figures first.', true); return false; } } }] });
  if (!ok || !parsed) return;
  if (await replaceValues(id, parsed.vals, `Imported ${parsed.cells} values from Excel`)) toast(`Imported ${parsed.cells} values`);
}

/* ---------- Exports ---------- */
function vExports(el) {
  const has = !!sheet(S.scn, S.period, 'FH'), hasC = !!cmpSheet('FH');
  const opt = (k, t, s, on = true, dis = false) => `<label class="opt"><input type="checkbox" value="${k}" ${on && !dis ? 'checked' : ''} ${dis ? 'disabled' : ''}><span>${esc(t)}<small>${esc(s)}</small></span></label>`;
  el.innerHTML = `<div class="card"><div class="card-h"><h2>Management pack · ${esc(SCN[S.scn].n)} ${esc(periodLong(S.period))}</h2><span class="sub">compared with ${esc(cmpLabel(S.cmp))}</span></div>
  <div class="card-b" style="display:grid;gap:14px">${has ? '' : `<div class="banner">There is no ${esc(SCN[S.scn].n)} data for ${esc(periodLong(S.period))}. Choose a month with data in the bar above.</div>`}
  <div class="opts" id="ex-opts">
    ${opt('summary', 'Summary', 'KPIs with variance and margin')}
    ${opt('fh', 'Food Holding P&L', 'Every account by division')}
    ${opt('nrtc', 'NRTC P&L', 'Entity statement by division')}
    ${opt('mirak', 'Mirak P&L', 'Entity statement by division')}
    ${opt('cmp', 'P&L vs comparison', 'Current | compared | difference per division', true, !hasC)}
    ${opt('variance', 'Variance analysis', 'Sales, GP, opex, NP, EBITDA with remarks and reasons', true, !hasC)}
    ${opt('stat', 'Statutory P&L', 'Grouped by statutory line')}
    ${opt('trend', 'Monthly trend', 'Net sales, GP and NPBT by month')}
    ${opt('data', 'Flat data', 'One row per entity, division and account', false)}
  </div></div></div>
  <div class="fmt">
    <div class="card"><span class="ext">.xlsx</span><h3>Excel workbook</h3><p class="muted" style="margin:0;font-size:12.5px">The sections ticked above, one per tab, formatted and ready to circulate.</p><button class="btn primary" id="ex-x" ${has ? '' : 'disabled'}>Download Excel</button></div>
    <div class="card"><span class="ext">.pdf</span><h3>PDF management report</h3><p class="muted" style="margin:0;font-size:12.5px">Landscape pack: KPIs, division table, GP bridge and variance commentary.</p><button class="btn" id="ex-p" ${has ? '' : 'disabled'}>Download PDF</button></div>
    <div class="card"><span class="ext">.csv</span><h3>Data extract</h3><p class="muted" style="margin:0;font-size:12.5px">Every saved figure for this month (all scenarios and entities) for Power BI or pivots.</p><button class="btn" id="ex-c">Download CSV</button></div>
    <div class="card"><span class="ext">.xlsx</span><h3>Input template</h3><p class="muted" style="margin:0;font-size:12.5px">Blank sheet per entity, laid out for Import Excel. Hand it to anyone preparing figures offline.</p><button class="btn" id="ex-t">Download template</button></div>
  </div>`;
  const sel = () => $$('#ex-opts input:checked', el).map(i => i.value);
  $('#ex-x', el).onclick = () => exportExcel({ only: sel() });
  $('#ex-p', el).onclick = () => exportPDF();
  $('#ex-c', el).onclick = () => exportCSV();
  $('#ex-t', el).onclick = () => exportTemplate();
}
const fname = (k, ext) => `FH_${k}_${SCN[S.scn].n}_${periodLabel(S.period)}.${ext}`.replace(/\s+/g, '_');
function csvEsc(v) { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
async function exportCSV() {
  const lines = [['Scenario', 'Period', 'Entity', 'Division', 'Account code', 'Account', 'Section', 'Statutory line', 'Amount AED', 'Status'].join(',')];
  [...S.docs.values()].filter(d => d.period === S.period).forEach(d => Object.entries(d.values || {}).forEach(([dv, acc]) => Object.entries(acc).forEach(([c, v]) => lines.push([SCN[d.scenario]?.n, d.period, ENT[d.entity]?.n, DIV[dv]?.n, c, ACC[c]?.n, ACC[c]?.s, ACC[c]?.g, v, STATUS_TXT[statusOf(d.scenario, d.period, d.entity)]].map(csvEsc).join(',')))));
  if (lines.length === 1) { toast('Nothing saved for this month yet.', true); return; }
  await saveFile(`FH_data_${periodLabel(S.period)}.csv`, lines.join('\n'));
}

async function exportExcel({ only, entOverride } = {}) {
  toast('Building the workbook…');
  try { await loadScript('excel'); } catch (e) { toast(e.message, true); return; }
  const wb = new ExcelJS.Workbook(); wb.creator = 'Food Holding P&L Hub'; wb.created = new Date();
  const NUM = '#,##0;[Red]-#,##0;"-"', PCT = '0.0%;[Red]-0.0%;"-"';
  const HDR = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D2B4F' } }, TOT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDF0F4' } }, KEY = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE4FA' } }, SEC = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F6F8' } };
  const title = (ws, t, sub, span) => { ws.addRow([t]).font = { bold: true, size: 14, color: { argb: 'FF1D2B4F' } }; ws.addRow([sub]).font = { italic: true, color: { argb: 'FF5A6576' } }; ws.addRow([]); };
  const headRow = (ws, cells) => { const r = ws.addRow(cells); r.eachCell(c => { c.fill = HDR; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; }); r.height = 30; return r; };
  const styleRow = (r, t, from = 2) => { if (t === 'tot' || t === 'key') r.eachCell(c => { c.fill = t === 'key' ? KEY : TOT; c.font = { bold: true }; }); if (t === 'sec') r.eachCell(c => { c.fill = SEC; c.font = { bold: true, color: { argb: 'FF5A6576' } }; }); if (t === 'ratio') r.eachCell((c, i) => { if (i >= from) c.numFmt = PCT; c.font = { italic: true, color: { argb: 'FF5A6576' } }; }); };
  const sub = `${SCN[S.scn].n} ${periodLong(S.period)} · amounts in AED · generated ${new Date().toLocaleString('en-GB')}`;
  const t = compareTarget(S.scn, S.period, S.cmp);
  const stmt = (name, ent, statutory) => {
    const v = values(S.scn, S.period, ent); if (!v) return; const cur = withVals(calcSheet(v), v);
    const divs = activeDivs(cur); const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 2, ySplit: 4 }] });
    title(ws, `${ent === 'FH' ? 'Food Holding Division' : ENT[ent].n} P&L — ${periodLong(S.period)}${statutory ? ' (statutory)' : ''}`, sub);
    headRow(ws, ['Account', 'Account name', ...divs.map(d => DIV[d].n), 'Total']);
    statementRows({ statutory, hideZeroFor: [cur] }).forEach(r => {
      if (r.t === 'sec') { styleRow(ws.addRow(['', r.label]), 'sec'); return; }
      const row = ws.addRow([r.code && r.code.length === 6 ? Number(r.code) : r.code || '', r.label, ...divs.map(d => r.val(cur, d)), r.val(cur, null)]);
      row.eachCell((c, i) => { if (i > 2) c.numFmt = NUM; }); styleRow(row, r.t, 3);
    });
    ws.getColumn(1).width = 10; ws.getColumn(2).width = 42; divs.forEach((_, i) => ws.getColumn(3 + i).width = 15); ws.getColumn(3 + divs.length).width = 17;
  };
  const want = k => !only || only.includes(k);
  if (want('summary')) {
    const cur = sheet(S.scn, S.period, 'FH'), cmp = sheet(t.scn, t.period, 'FH');
    if (cur) { const ws = wb.addWorksheet('Summary'); title(ws, `Food Holding Division — ${periodLong(S.period)}`, `${sub} · compared with ${cmpLabel(S.cmp)}`);
      headRow(ws, ['Measure', SCN[S.scn].n + ' ' + periodLabel(S.period), cmpLabel(S.cmp), 'Difference', 'Difference %']);
      [['NS', 'Net sales'], ['GP', 'Gross profit'], ['GPP', 'GP %'], ['OPEX', 'Operating expenses'], ['OTH', 'Other income'], ['NIBT', 'Net profit before tax'], ['NBI', 'Net business income'], ['EBITDA', 'EBITDA']].forEach(([k, n]) => {
        const a = cur.total[k], b = cmp ? cmp.total[k] : null; const r = ws.addRow([n, a, b, b == null ? null : a - b, b ? (k === 'GPP' ? null : (a - b) / Math.abs(b)) : null]);
        r.eachCell((c, i) => { if (i >= 2 && i <= 4) c.numFmt = k === 'GPP' ? PCT : NUM; if (i === 5) c.numFmt = PCT; }); if (['GP', 'NIBT', 'EBITDA'].includes(k)) styleRow(r, 'key'); });
      ws.addRow([]); headRow(ws, ['Division', 'Net sales', 'GP', 'GP %', 'Opex', 'NPBT', 'EBITDA', 'Δ NPBT vs ' + cmpLabel(S.cmp)]);
      activeDivs(cur, cmp).forEach(d => { const a = cur.divs[d]; const r = ws.addRow([DIV[d].n, a.NS, a.GP, a.GPP, a.OPEX, a.NIBT, a.EBITDA, cmp ? a.NIBT - cmp.divs[d].NIBT : null]); r.eachCell((c, i) => { if (i > 1) c.numFmt = i === 4 ? PCT : NUM; }); });
      const a = cur.total; styleRow(ws.addRow(['Food Holding', a.NS, a.GP, a.GPP, a.OPEX, a.NIBT, a.EBITDA, cmp ? a.NIBT - cmp.total.NIBT : null]), 'tot'); ws.lastRow.eachCell((c, i) => { if (i > 1) c.numFmt = i === 4 ? PCT : NUM; });
      ws.getColumn(1).width = 30; for (let i = 2; i <= 8; i++) ws.getColumn(i).width = 18; }
  }
  if (want('fh')) stmt(entOverride && entOverride !== 'FH' ? `${ENT[entOverride].n} P&L` : 'Food Holding P&L', entOverride || 'FH', false);
  if (want('nrtc') && !entOverride) stmt('NRTC P&L', 'NRTC', false);
  if (want('mirak') && !entOverride) stmt('Mirak P&L', 'MIRAK', false);
  if (want('cmp')) {
    const ent = entOverride || 'FH'; const v = values(S.scn, S.period, ent), vc = values(t.scn, t.period, ent);
    if (v && vc) { const cur = withVals(calcSheet(v), v), cmp = withVals(calcSheet(vc), vc); const divs = activeDivs(cur, cmp);
      const ws = wb.addWorksheet(`P&L vs ${COMPARES.find(c => c.k === S.cmp).n}`.slice(0, 31), { views: [{ state: 'frozen', xSplit: 2, ySplit: 5 }] });
      title(ws, `${ent === 'FH' ? 'Food Holding Division' : ENT[ent].n} P&L of ${periodLabel(S.period)} vs ${cmpLabel(S.cmp)}`, sub);
      const g = ws.addRow(['', '', ...[...divs, null].flatMap(d => [d ? DIV[d].n : 'Total', '', ''])]); g.eachCell(c => { c.fill = HDR; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.alignment = { horizontal: 'center' }; });
      [...divs, null].forEach((_, i) => ws.mergeCells(g.number, 3 + i * 3, g.number, 5 + i * 3));
      headRow(ws, ['Account', 'Account name', ...[...divs, null].flatMap(() => [periodLabel(S.period), cmpLabel(S.cmp), 'Difference'])]);
      statementRows({ hideZeroFor: [cur, cmp] }).forEach(r => { if (r.t === 'sec') { styleRow(ws.addRow(['', r.label]), 'sec'); return; }
        const row = ws.addRow([r.code && r.code.length === 6 ? Number(r.code) : r.code || '', r.label, ...[...divs, null].flatMap(d => { const a = r.val(cur, d), b = r.val(cmp, d); return [a, b, a - b]; })]); row.eachCell((c, i) => { if (i > 2) c.numFmt = NUM; }); styleRow(row, r.t, 3); });
      ws.getColumn(1).width = 10; ws.getColumn(2).width = 40; for (let i = 3; i <= 2 + (divs.length + 1) * 3; i++) ws.getColumn(i).width = 14; }
  }
  if (want('variance')) {
    const V = varianceData();
    if (V) { const ws = wb.addWorksheet('Variance analysis', { views: [{ state: 'frozen', ySplit: 3 }] }); const notes = (S.notes.get(noteId()) || {}).texts || {};
      title(ws, `Food Holding ${periodLabel(S.period)} vs ${cmpLabel(S.cmp)}`, sub);
      V.blocks.forEach(B => { headRow(ws, [`${periodLabel(S.period)} vs ${cmpLabel(S.cmp)} — ${B.label}`, periodLabel(S.period), cmpLabel(S.cmp), 'Δ Food Holding', 'Δ NRTC', 'Δ Mirak', 'Δ %', 'Remarks', 'Reasons']);
        B.rows.forEach(r => { const row = ws.addRow([r.name, r.cur, r.cmp, r.dT, r.dN, r.dM, r.pct, r.remark, notes[`${B.k}|${r.div || 'FH'}`] || '']); row.eachCell((c, i) => { if (i >= 2 && i <= 6) c.numFmt = NUM; if (i === 7) c.numFmt = PCT; if (i >= 8) c.alignment = { wrapText: true, vertical: 'top' }; }); if (!r.div) styleRow(row, 'tot'); });
        ws.addRow([]); });
      headRow(ws, ['GP bridge', 'GP % now', 'GP % before', 'Rate impact', 'Revenue impact', 'Total Δ GP', '', 'Reading']);
      [{ div: null, ...V.tb }, ...V.bridge].forEach(b => { const r = ws.addRow([b.div ? DIV[b.div].n : 'Food Holding', b.rc, b.rb, b.rate, b.volume, b.total, null, bridgeText(b)]); r.eachCell((c, i) => { if (i === 2 || i === 3) c.numFmt = PCT; if (i >= 4 && i <= 6) c.numFmt = NUM; }); if (!b.div) styleRow(r, 'tot'); });
      ws.getColumn(1).width = 30; for (let i = 2; i <= 7; i++) ws.getColumn(i).width = 15; ws.getColumn(8).width = 60; ws.getColumn(9).width = 60; }
  }
  if (want('stat')) stmt('Statutory P&L', 'FH', true);
  if (want('trend')) {
    const ws = wb.addWorksheet('Monthly trend', { views: [{ state: 'frozen', xSplit: 1, ySplit: 3 }] }); const y = S.period.slice(0, 4);
    title(ws, `Food Holding monthly trend ${y} (${SCN[S.scn].n})`, sub);
    const ss = MONTHS.map((_, i) => sheet(S.scn, `${y}-${String(i + 1).padStart(2, '0')}`, 'FH')); const divs = activeDivs(...ss);
    [['NS', 'Net sales'], ['GP', 'Gross profit'], ['GPP', 'GP %'], ['NIBT', 'Net profit before tax'], ['EBITDA', 'EBITDA']].forEach(([k, n]) => {
      headRow(ws, [n, ...MONTHS, 'YTD']);
      [...divs, null].forEach(d => { const vals = ss.map(s => s ? (d ? s.divs[d][k] : s.total[k]) : null); let ytd;
        if (k === 'GPP') { let g = 0, ns = 0; ss.forEach(s => { if (s) { g += d ? s.divs[d].GP : s.total.GP; ns += d ? s.divs[d].NS : s.total.NS; } }); ytd = ns ? g / ns : null; } else ytd = vals.reduce((a, v) => a + (v || 0), 0);
        const r = ws.addRow([d ? DIV[d].n : 'Food Holding', ...vals, ytd]); r.eachCell((c, i) => { if (i > 1) c.numFmt = k === 'GPP' ? PCT : NUM; }); if (!d) styleRow(r, 'tot'); });
      ws.addRow([]); });
    ws.getColumn(1).width = 28; for (let i = 2; i <= 14; i++) ws.getColumn(i).width = 13;
  }
  if (want('data')) {
    const ws = wb.addWorksheet('Data'); headRow(ws, ['Scenario', 'Period', 'Entity', 'Division', 'Account code', 'Account', 'Section', 'Statutory line', 'Amount AED', 'Status']);
    [...S.docs.values()].filter(d => d.period === S.period).forEach(d => Object.entries(d.values || {}).forEach(([dv, acc]) => Object.entries(acc).forEach(([c, v]) => { ws.addRow([SCN[d.scenario]?.n, d.period, ENT[d.entity]?.n, DIV[dv]?.n, c, ACC[c]?.n, ACC[c]?.s, ACC[c]?.g, v, STATUS_TXT[statusOf(d.scenario, d.period, d.entity)]]).getCell(9).numFmt = NUM; })));
    ws.autoFilter = 'A1:J1'; [10, 10, 14, 22, 13, 38, 9, 30, 15, 11].forEach((w, i) => ws.getColumn(i + 1).width = w);
  }
  if (!wb.worksheets.length) { toast('Nothing to export for this selection.', true); return; }
  const buf = await wb.xlsx.writeBuffer();
  await saveFile(fname(only && only.length === 1 ? only[0] : 'PL_pack', 'xlsx'), buf);
}
async function exportTemplate() {
  try { await loadScript('excel'); } catch (e) { toast(e.message, true); return; }
  const wb = new ExcelJS.Workbook();
  ['NRTC', 'MIRAK', 'ELIM'].forEach(ent => {
    const E = ENT[ent]; const ws = wb.addWorksheet(`${E.n} input`.slice(0, 31), { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }] });
    ws.addRow([`${E.n} — monthly P&L input`]).font = { bold: true, size: 13 }; ws.addRow(['Enter AED amounts. Costs positive, credits negative. Do not change column A or the header row.']).font = { italic: true };
    const h = ws.addRow(['Account', 'Account name', ...E.divs.map(d => DIV[d].n)]); h.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D2B4F' } }; });
    SECTIONS.forEach(sec => { const r = ws.addRow(['', sec.n.toUpperCase()]); r.font = { bold: true, color: { argb: 'FF5A6576' } };
      ACCOUNTS.filter(a => a.s === sec.k).forEach(a => { const row = ws.addRow([a.c, a.n]); for (let i = 3; i <= 2 + E.divs.length; i++) row.getCell(i).numFmt = '#,##0.00'; }); });
    ws.getColumn(1).width = 14; ws.getColumn(2).width = 42; E.divs.forEach((_, i) => ws.getColumn(3 + i).width = 15);
  });
  await saveFile('FH_PL_input_template.xlsx', await wb.xlsx.writeBuffer());
}
async function exportPDF() {
  const cur = sheet(S.scn, S.period, 'FH'); if (!cur) { toast('No data for this month.', true); return; }
  toast('Building the PDF…');
  try { await loadScript('jspdf'); await loadScript('autotable'); } catch (e) { toast(e.message, true); return; }
  const { jsPDF } = window.jspdf; const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const P = v => String(v ?? '').replace(/Δ/g, 'Var').replace(/[–—]/g, '-').replace(/→/g, '->').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '');
  const _text = doc.text.bind(doc); doc.text = (t, ...a) => _text(Array.isArray(t) ? t.map(P) : P(t), ...a);
  const _at = doc.autoTable.bind(doc); doc.autoTable = o => _at({ ...o, head: o.head.map(r => r.map(P)), body: o.body.map(r => r.map(P)) });
  const W = doc.internal.pageSize.getWidth(); const cmp = cmpSheet('FH'); const M = v => fmt(v, 'M'); const navy = [29, 43, 79];
  const header = (t) => { doc.setFillColor(...navy); doc.rect(0, 0, W, 54, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(t, 36, 33); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(`${SCN[S.scn].n} ${periodLong(S.period)} vs ${cmpLabel(S.cmp)} · AED millions`, W - 36, 33, { align: 'right' }); doc.setTextColor(20); };
  header('Food Holding Division — Management P&L');
  const k = [['Net sales', 'NS', 1], ['Gross profit', 'GP', 1], ['GP %', 'GPP', 1], ['Opex', 'OPEX', -1], ['NPBT', 'NIBT', 1], ['EBITDA', 'EBITDA', 1]];
  const bw = (W - 72 - 50) / 6; k.forEach(([n, key], i) => { const x = 36 + i * (bw + 10); doc.setDrawColor(210); doc.roundedRect(x, 70, bw, 62, 4, 4); doc.setFontSize(8); doc.setTextColor(90); doc.text(n.toUpperCase(), x + 10, 86); doc.setFontSize(16); doc.setTextColor(20); doc.setFont('helvetica', 'bold'); doc.text(key === 'GPP' ? pct(cur.total[key]) : M(cur.total[key]), x + 10, 108); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); if (cmp) { const d = cur.total[key] - cmp.total[key]; doc.setTextColor(...(deltaCls(key === 'GPP' ? d * 1e6 : d, k[i][2]) === 'bad' ? [190, 58, 43] : [15, 122, 85])); doc.text(`${key === 'GPP' ? ppt(d) : signed(d, 'M')} vs ${key === 'GPP' ? pct(cmp.total[key]) : M(cmp.total[key])}`, x + 10, 124); doc.setTextColor(20); } });
  const divs = activeDivs(cur, cmp);
  doc.autoTable({ startY: 148, head: [['Division', 'Net sales', 'Δ', 'GP', 'GP %', 'Δ pts', 'Opex', 'NPBT', 'Δ NPBT', 'EBITDA']], body: [...divs, null].map(d => { const a = d ? cur.divs[d] : cur.total, b = cmp ? (d ? cmp.divs[d] : cmp.total) : null; return [d ? DIV[d].n : 'Food Holding', M(a.NS), b ? signed(a.NS - b.NS, 'M') : '', M(a.GP), pct(a.GPP), b && a.GPP != null && b.GPP != null ? ((a.GPP - b.GPP) * 100).toFixed(1) : '', M(a.OPEX), M(a.NIBT), b ? signed(a.NIBT - b.NIBT, 'M') : '', M(a.EBITDA)]; }),
    styles: { fontSize: 8.5, cellPadding: 4 }, headStyles: { fillColor: navy }, columnStyles: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => [i, { halign: 'right' }])), didParseCell: h => { if (h.section === 'body' && h.row.index === divs.length) h.cell.styles.fontStyle = 'bold'; }, margin: { left: 36, right: 36 } });
  const V = varianceData();
  if (V) { const notes = (S.notes.get(noteId()) || {}).texts || {};
    doc.addPage(); header('GP bridge & variance commentary');
    doc.autoTable({ startY: 70, head: [['Division', 'GP % now', 'GP % before', 'Rate impact', 'Revenue impact', 'Total Δ GP', 'Reading']], body: [{ div: null, ...V.tb }, ...V.bridge].map(b => [b.div ? DIV[b.div].n : 'Food Holding', pct(b.rc), pct(b.rb), signed(b.rate, 'M'), signed(b.volume, 'M'), signed(b.total, 'M'), bridgeText(b)]), styles: { fontSize: 8.5, cellPadding: 4 }, headStyles: { fillColor: navy }, columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { cellWidth: 260 } }, margin: { left: 36, right: 36 } });
    V.blocks.forEach(B => { doc.autoTable({ startY: doc.lastAutoTable.finalY + 18, head: [[B.label, periodLabel(S.period), 'Compared', 'Δ FH', 'Δ NRTC', 'Δ Mirak', 'Remarks / reasons']], body: B.rows.filter(r => !r.div || Math.abs(r.dT) > 1 || Math.abs(r.cur) > 1).map(r => [r.name, M(r.cur), M(r.cmp), signed(r.dT, 'M'), signed(r.dN, 'M'), signed(r.dM, 'M'), (notes[`${B.k}|${r.div || 'FH'}`] || r.remark)]), styles: { fontSize: 8, cellPadding: 3.5 }, headStyles: { fillColor: [36, 72, 184] }, columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { cellWidth: 330 } }, margin: { left: 36, right: 36 }, didParseCell: h => { if (h.section === 'body' && h.row.index === 0) h.cell.styles.fontStyle = 'bold'; } }); });
  }
  const pages = doc.getNumberOfPages(); for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120); doc.text(`Food Holding P&L Hub · generated ${new Date().toLocaleString('en-GB')} · page ${i} of ${pages}`, 36, doc.internal.pageSize.getHeight() - 18); }
  await saveFile(fname('Management_report', 'pdf'), doc.output('arraybuffer'));
}

/* ---------- boot ---------- */
function bindCtx() {
  $('#sel-period').onchange = e => { flushSave(); setPeriod(e.target.value); };
  $('#sel-scn').onchange = e => { flushSave(); S.scn = e.target.value; if (S.cmp === S.scn) S.cmp = 'LM'; lsSet('scn', S.scn); lsSet('cmp', S.cmp); render(); };
  $('#sel-cmp').onchange = e => { S.cmp = e.target.value; lsSet('cmp', S.cmp); render(); };
  $$('#seg-unit button').forEach(b => b.onclick = () => { S.unit = b.dataset.u; lsSet('unit', S.unit); render(); });
  window.addEventListener('beforeunload', flushSave);
}
let renderQueued = false;
function queueRender() {
  if (renderQueued) return; renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    // don't blow away an input the user is typing in
    const a = document.activeElement;
    if (a && (a.matches('#grid input') || a.matches('textarea.note'))) { if (S.view === 'entry') { refreshGridFromDocs(); } return; }
    render();
  });
}
function refreshGridFromDocs() {
  const id = docId(S.scn, S.period, S.entryEnt); const v = currentVals(id);
  $$('#grid input').forEach(i => { if (i === document.activeElement || i.classList.contains('dirty')) return; const x = v[i.dataset.d]?.[i.dataset.c]; i.value = fmtRaw(x); i.classList.toggle('neg', x < 0); });
  refreshComputed(id, ENT[S.entryEnt].divs);
}
async function resolveNames() {
  if (!S.user) return; const ids = new Set(); S.docs.forEach(d => { d.updatedBy && ids.add(d.updatedBy); }); S.activity.forEach(a => a.by && ids.add(a.by)); S.approvals.forEach(a => a.by && ids.add(a.by));
  const need = [...ids].filter(i => !(i in S.names)); if (!need.length) return;
  try { const ps = await S.user.profiles(need); need.forEach(i => { S.names[i] = (ps && ps[i] && ps[i].name) || ''; }); if (S.me) S.names[S.me] = S.names[S.me] ? S.names[S.me] + ' (you)' : 'You'; queueRender(); } catch {}
}
async function boot() {
  bindCtx();
  if (!S.period) S.period = '2026-10';
  render();
  const claude = window.claude;
  if (!claude || !claude.use) { S.loaded = true; render(); return; }
  const [db, user] = await Promise.all([claude.use('db').catch(() => null), claude.use('user').catch(() => null)]);
  S.db = db; S.user = user;
  if (user) { try { S.me = await user.id(); } catch {} try { const c = await user.can('data.write'); S.canWrite = c !== false; } catch {} try { S.isAdmin = !!(await user.canEdit()); } catch {} }
  if (!db) { S.loaded = true; render(); return; }
  const slow = setTimeout(() => { S.slow = true; queueRender(); }, 10000);
  let firstPl = true;
  db.collection('pl').onSnapshot(snap => {
    S.docs = new Map(snap.docs.filter(d => d.exists).map(d => [d.id, d.data()]));
    if (!snap.metadata.fromCache) { clearTimeout(slow); S.slow = false; }
    if (firstPl) { firstPl = false; S.loaded = true; if (!anyData(S.period)) { const lp = latestPeriod('A'); if (lp) { S.period = lp; } } }
    resolveNames(); queueRender();
  }, e => { clearTimeout(slow); S.loaded = true; toast('Could not load figures: ' + (e.message || e.code), true); render(); });
  db.collection('approvals').onSnapshot(snap => { S.approvals = new Map(snap.docs.map(d => [d.id, d.data()])); queueRender(); }, () => {});
  db.collection('notes').onSnapshot(snap => { S.notes = new Map(snap.docs.map(d => [d.id, d.data()])); if (S.view === 'variance' && document.activeElement?.matches('textarea.note')) return; queueRender(); }, () => {});
  db.collection('activity').orderBy('at', 'desc').limit(60).onSnapshot(snap => { S.activity = snap.docs.map(d => d.data()); resolveNames(); if (S.view === 'activity') queueRender(); }, () => {});
}
boot();
})();
