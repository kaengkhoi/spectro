// หน้าจอทั้งหมด: เก็บสถานะ รับรูป และวาดทั้ง 4 ฟังก์ชัน (สูตรอยู่ใน core.js, การอ่านรูปอยู่ใน photo.js)
import * as C from './core.js?v=1';
import * as P from './photo.js?v=1';
import * as G from './chart.js?v=1';
import * as DB from './store.js?v=1';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in props) { if (k === 'class') e.className = props[k]; else if (k in e && k !== 'list') e[k] = props[k]; else e.setAttribute(k, props[k]); }
  e.append(...kids.filter(k => k !== null && k !== undefined && k !== '')); return e;
}

const fill = (box, ...kids) => box.replaceChildren(...kids.flat().filter(k => k !== null && k !== undefined && k !== false && k !== ''));   // replaceChildren(null) จะขึ้นคำว่า null

/* ---------- สถานะ ---------- */
const DOC_NM = 663, NM0 = 400, NM1 = 700;
const fresh = () => ({ v: 1, step: 1, strip: null, auto: false, marks: [], touched: false, nm: DOC_NM, unit: 'μg/mL', demo: false, truth: null, ref: null, pick2: null, pick3: null });
let S = fresh();            // ทุกอย่างที่ต้องจำ ยกเว้นตัวรูป
let photos = [];            // {id, role: scale|blank|dark|sample, ord, name, file, conc, exif, dw, dh, turns, fit, p: ค่าแสงที่อ่านแล้ว, key}
let scale = null;           // ผลตั้งสเกลจาก S.marks
let picture = null;         // รูปหลอดตะเกียบย่อสำหรับแสดง
let whole = false, view = null;
const keep = new Map();     // ไฟล์ที่เก็บลงเครื่องไม่สำเร็จ ใช้ได้จนกว่าจะปิดหน้า
const ROLE = { scale: 'หลอดตะเกียบ', blank: 'blank', dark: 'ภาพมืด', sample: 'ตัวอย่าง' }, CHAN = { r: 'สีแดง', g: 'สีเขียว', b: 'สีน้ำเงิน' };
const by = role => photos.find(p => p.role === role), samples = () => photos.filter(p => p.role === 'sample').sort((a, b) => a.ord - b.ord);
const nameOf = ph => (ph.role === 'sample' ? ph.name || 'ตัวอย่าง' : ROLE[ph.role]);
const active = () => S.marks.filter(m => m.on && m.t >= 0 && m.t <= 1);
const ready = () => !!(scale?.ok && by('scale')?.p);
const stripKey = () => (S.strip ? [S.ref.id, ...['x0', 'y0', 'x1', 'y1', 'w'].map(k => S.strip[k].toFixed(5))].join() : '');
const rescale = () => { const a = active(); scale = a.length >= 2 ? C.fitScale(a) : null; };

let saveT = 0;
const flush = () => { clearTimeout(saveT); saveT = 0; return DB.putState(S).catch(() => {}); };
const save = () => { clearTimeout(saveT); saveT = setTimeout(flush, 250); };
const saveAs = ph => DB.putPhoto(ph).catch(() => {});
document.addEventListener('visibilitychange', () => { if (document.hidden && saveT) flush(); });

/* ---------- ตัวเลข ---------- */
const minus = s => String(s).replace('-', '−');
const fA = v => minus((Math.abs(v) < 0.0005 ? 0 : v).toFixed(3));
const fPct = v => { const x = v * 100; return minus(x.toFixed(x >= 9.995 ? 1 : 2)); };
const fNum = v => (v === 0 ? '0' : minus(Math.abs(v) >= 1000 ? Math.round(v) : +v.toPrecision(3)));
const fCoef = v => (Math.abs(v) >= 0.01 || v === 0 ? v.toFixed(4) : v.toPrecision(3));
const equation = f => [`y = ${minus(fCoef(f.m))}x ${f.c < 0 ? '−' : '+'} ${fCoef(Math.abs(f.c))}`, f.n >= 3 ? `R² = ${f.r2.toFixed(4)}` : ''];
const camera = ph => { const x = ph.exif; if (!x?.has) return ''; return [x.iso ? `ISO ${x.iso}` : '', x.shutter ? C.secs(x.shutter) : ''].filter(Boolean).join(', '); };
const unit = () => S.unit.trim();

/* ---------- ข้อความแจ้ง ---------- */
const ICON = {
  ok: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="8.5"/><path d="M6.2 10.4l2.6 2.6 5-5.6"/></svg>',
  info: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="8.5"/><path d="M10 9.2v5M10 5.8v.1"/></svg>',
  warn: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2.2 1.6 17h16.8zM10 8v4M10 14.4v.1"/></svg>',
};
ICON.bad = ICON.warn;
function msg(kind, text, action) {
  const box = el('div', { class: `msg ${kind}` }); box.innerHTML = ICON[kind];
  const d = el('div', {}, text); if (action) d.append(el('br'), el('button', { type: 'button', onclick: action[1] }, action[0])); box.append(d); return box;
}
class Told extends Error {}                                   // ข้อผิดพลาดที่มีคำอธิบายให้ผู้ใช้แล้ว
let toastT = 0;
function toast(text, ms = 4000) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms); }
function busy(text, k) { $('#busy').hidden = !text; $('#busyText').textContent = text; $('#busyBar').hidden = k === undefined; $('#busyBar').value = k ?? 0; if (text) $('#toast').hidden = true; return new Promise(r => setTimeout(r)); }
function ask(text, yes) {
  const d = $('#ask'); $('#askT').textContent = text; $('#askYes').textContent = yes; d.returnValue = 'no'; d.showModal();
  return new Promise(r => d.addEventListener('close', () => r(d.returnValue === 'yes'), { once: true }));
}
let queue = Promise.resolve();
/** งานที่แตะรูปทำทีละงาน กันผลสลับกันเมื่อกดเร็ว ๆ */
function task(text, fn) {
  const r = queue.then(async () => {
    await busy(text);
    try { return await fn(); } catch (e) { if (!(e instanceof Told)) console.error(e); toast(e instanceof Told ? e.message : `ทำไม่สำเร็จ (${e.message}) ลองใหม่อีกครั้ง`, 8000); return undefined; } finally { busy(''); }
  });
  queue = r; return r;
}

/* ---------- รับรูป ---------- */
const fileOf = async ph => keep.get(ph.id) || (await DB.getFile(ph.id).catch(() => null));
async function bitmap(ph) { const f = await fileOf(ph); if (!f) throw new Told(`ไม่พบไฟล์รูปของ ${nameOf(ph)} ในเครื่อง ใส่รูปนี้ใหม่อีกครั้ง`); return P.decode(new Blob([f.buf], { type: f.type }), ph.exif); }

async function ingest(blob, role, o = {}) {
  let buf; try { buf = await blob.arrayBuffer(); } catch { throw new Told('อ่านไฟล์ไม่ได้ ลองเลือกรูปนี้ใหม่อีกครั้ง'); }
  const exif = C.readExif(buf), type = blob.type || 'image/jpeg', label = blob.name || 'รูปนี้'; let bmp;
  try { bmp = await P.decode(new Blob([buf], { type }), exif); } catch { throw new Told(`เปิด ${label} ไม่ได้ ใช้ไฟล์ JPEG หรือ PNG ถ้ากล้องบันทึกเป็น HEIC หรือ RAW ให้ตั้งเป็น JPEG แล้วถ่ายใหม่`); }
  const [dw, dh] = P.sizeOf(bmp), ph = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, role, ord: Date.now() + Math.random(), name: o.name || '', file: blob.name || '', conc: o.conc || '', exif, dw, dh, turns: 0, fit: true, p: null, key: '' };
  try {
    if (Math.min(dw, dh) < 200) throw new Told(`${label} เล็กเกินไป (${dw}×${dh}) ใช้ไฟล์ต้นฉบับจากกล้อง`);
    if (role === 'scale') setup(bmp, ph); else measure(bmp, ph);
  } finally { P.release(bmp); }
  const old = role === 'sample' ? null : by(role); if (old) await drop(old);
  photos.push(ph); const f = { buf, type };
  try { await DB.putFile(ph.id, f); await DB.putPhoto(ph); } catch { keep.set(ph.id, f); toast('พื้นที่เก็บในเบราว์เซอร์เต็ม รูปนี้ใช้ได้ แต่จะหายเมื่อปิดหน้านี้', 7000); }
  save(); return ph;
}
async function drop(ph) { photos = photos.filter(p => p !== ph); keep.delete(ph.id); await DB.delPhoto(ph.id).catch(() => {}); }
async function wipe() { clearTimeout(saveT); photos = []; keep.clear(); curveMemo.clear(); S = fresh(); scale = picture = view = null; whole = false; await DB.clearAll().catch(() => {}); }

/** รูปหลอดตะเกียบเป็นรูปอ้างอิง: หาแถบสี หาเส้น ตั้งสเกล */
const DEFAULT_T = { b: 0.18, g: 0.5, r: 0.7, r2: 0.76 };
const makeMarks = m => ['b', 'g', 'r', 'r2'].map(k => ({ k, nm: m[k]?.nm ?? C.LINES[k], t: m[k]?.t ?? DEFAULT_T[k], on: !!m[k], width: m[k]?.width || 0 }));
/** แนวที่เบราว์เซอร์หมุนให้แล้วจริง ๆ (บางตัวไม่หมุนตาม EXIF ตอนเปิดไฟล์) */
const shownTurn = ph => { const x = ph.exif; return x.orient >= 5 && x.w !== x.h && (x.w > x.h) === (ph.dw > ph.dh) ? 1 : x.orient; };
function setup(bmp, ph) {
  const a = P.autoSetup(bmp);
  S.ref = { id: ph.id, w: ph.dw, h: ph.dh, orient: shownTurn(ph), sw: ph.exif.w, sh: ph.exif.h };
  S.auto = !!a.strip; S.strip = a.strip || { x0: 0.08, y0: 0.5, x1: 0.92, y1: 0.5, w: 0.1 }; S.marks = makeMarks(a.marks); S.touched = false; whole = !a.strip;
  picture = P.preview(bmp, 2000); rescale(); measure(bmp, ph);
}
/** อ่านแสงตามแถบเดียวกับรูปอ้างอิง และหมุนรูปให้อยู่แนวเดียวกันเอง */
function measure(bmp, ph) {
  const ref = S.ref, self = ph.id === ref.id, ratio = ref.w / ref.h, dir = scale?.dir ?? 1;
  const fits = q => { const [w, h] = P.turnedSize(bmp, q); return Math.abs(w / h / ratio - 1) < 0.02; };
  // กล้องยึดอยู่กับกล่อง ภาพในเซนเซอร์จึงวางแนวเดียวกันเสมอ แม้มือถือจะบันทึกแนวจอไว้ต่างกัน
  let t = !self && ph.exif.w && ph.exif.w === ref.sw && ph.exif.h === ref.sh ? C.turnsTo(shownTurn(ph), ref.orient) : 0;
  if (!fits(t)) t = [0, 1, 3, 2].find(fits) ?? 0;
  let p = P.extract(bmp, S.strip, t), best = C.orderScore(p) * dir;
  if (!self && best <= 0.02) for (const q of [0, 1, 2, 3]) if (q !== t && fits(q)) { const p2 = P.extract(bmp, S.strip, q), s2 = C.orderScore(p2) * dir; if (s2 > best + 0.02) { best = s2; t = q; p = p2; } }
  Object.assign(ph, { turns: t, fit: fits(t), p, key: stripKey() });
}
/** รูปที่ยังไม่ได้อ่านตามแถบปัจจุบัน (เช่น หลังขยับแถบในขั้นที่ 1) */
const stale = () => photos.filter(p => p.key !== stripKey());
async function refresh() {
  const todo = stale(); let i = 0;
  for (const ph of todo) {
    await busy(`กำลังอ่านรูป ${++i} จาก ${todo.length}`, i / todo.length); let bmp;
    try { bmp = await bitmap(ph); } catch (e) { if (ph.role !== 'scale') await drop(ph); throw e; }
    try { measure(bmp, ph); } finally { P.release(bmp); }
    await saveAs(ph);
  }
}

async function pick(input, role) {
  let files = [...input.files]; input.value = ''; if (!files.length) return;
  if (S.demo) {
    if (!(await ask('ตอนนี้เป็นภาพจำลอง ต้องล้างออกก่อนจึงจะใส่รูปของคุณได้', 'ล้างภาพจำลอง'))) return;
    await wipe(); if (role !== 'scale') { await go(1); return toast('เริ่มจากรูปหลอดตะเกียบก่อน แล้วค่อยใส่รูปอื่น', 6000); }
  }
  await task('กำลังอ่านรูป', async () => {
    if (role !== 'sample') { const ph = await ingest(files[0], role); if (role !== 'scale') S.pick2 = ph.id; return; }
    if (files.length > 1) {                                   // เลือกหลายรูป: เรียงตามเวลาถ่าย ไม่ใช่ลำดับที่แตะ
      const t = await Promise.all(files.map(async f => ({ f, t: C.readExif(await f.slice(0, 200000).arrayBuffer().catch(() => new ArrayBuffer(0))).time })));
      if (t.every(q => q.t)) files = t.sort((a, b) => a.t.localeCompare(b.t)).map(q => q.f);
    }
    const failed = [];
    for (const [i, f] of files.entries()) {
      if (files.length > 1) await busy(`กำลังอ่านรูป ${i + 1} จาก ${files.length}`, (i + 1) / files.length);
      const used = samples().map(p => +(/^ตัวอย่าง (\d+)$/.exec(p.name)?.[1] || 0));
      try { const ph = await ingest(f, 'sample', { name: `ตัวอย่าง ${Math.max(0, ...used) + 1}` }); S.pick2 = S.pick3 = ph.id; } catch (e) { if (!(e instanceof Told)) throw e; failed.push(e.message); }
    }
    if (failed.length) throw new Told(failed.length === 1 ? failed[0] : `เปิดไม่ได้ ${failed.length} รูป: ${failed[0]}`);
  });
  render();
}
async function loadDemo() {
  await task('กำลังโหลดภาพจำลอง', async () => {
    const get = async u => { const r = await fetch(`demo/${u}`).catch(() => null); if (!r?.ok) throw new Told('โหลดภาพจำลองไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'); return r; };
    const d = await (await get('demo.json')).json(), list = [['cfl', 'scale'], ['blank', 'blank'], ['dark', 'dark'], ...d.standards.map(c => [`std-${c}`, 'sample', { name: `สารมาตรฐาน ${c}`, conc: String(c) }]), ['unknown', 'sample', { name: 'สารที่ไม่รู้ค่า' }]];
    const blobs = await Promise.all(list.map(async q => (await get(`${q[0]}.jpg`)).blob()));
    await wipe(); S.demo = true; S.truth = d.unknown; S.unit = d.unit.replace('\u00b5', 'μ');
    for (const [i, [, role, o]] of list.entries()) { await busy(`กำลังอ่านรูป ${i + 1} จาก ${list.length}`, (i + 1) / list.length); const ph = await ingest(blobs[i], role, o); if (role === 'sample') S.pick3 = ph.id; }
    save();
  });
  render();
}

/* ---------- คำนวณจากรูป ---------- */
const val = (ph, nm = S.nm) => (ph?.p && scale ? C.read(ph.p, scale, nm) : null);
function base() {
  const B = val(by('blank')); if (!B) return null; const D = val(by('dark')), ch = C.bestChannel(B, D);
  const i0 = B[ch], d = D ? D[ch] : 0, k = B[`k${ch}`] - d, seen = k < (i0 - d) * 0.3;     // ถ้าแถบสีเต็มความสูงรูป จะไม่มีที่ว่างให้วัดแสงรบกวน
  return { ch, i0, d, sat: B.sat, hasDark: !!D, seen, stray: seen ? Math.max(0, k) : 0, max: C.maxA(i0 - d, seen ? k : 0) };
}
function result(ph, b = base()) {
  const v = val(ph); if (!b || !v) return null; const i = v[b.ch], stray = b.seen ? v[`k${b.ch}`] - b.d : 0;
  return { ...C.absorbance(i, b.i0, b.d), i, sat: v.sat, b, drowned: stray > C.FLOOR / 2 && i - b.d < C.STRAY * stray };
}
const curveMemo = new Map();
function curve(ph) {
  const B = by('blank'), D = by('dark'); if (!B) return [];
  const key = [ph.id, ph.key, B.id, B.key, D?.id, D?.key, scale.c.join()].join('|'), old = curveMemo.get(ph.id); if (old?.key === key) return old.pts;
  const [a, z] = range(), pts = C.absorbanceCurve(ph.p, B.p, D?.p, scale, a, z); curveMemo.set(ph.id, { key, pts }); return pts;
}
/** ช่วงที่แสดงในกราฟ = ช่วงที่รูปมองเห็น */
function range() { const c = C.coverage(scale); return [clamp(Math.ceil(c[0] / 10) * 10, 380, 690), clamp(Math.floor(c[1] / 10) * 10, 410, 760)]; }
/** สิ่งที่ทำให้ค่า A ของรูปนี้เชื่อถือไม่ได้ */
function faults(ph, r) {
  const out = [], bad = t => out.push(['bad', t]), warn = t => out.push(['warn', t]), B = by('blank');
  if (!ph.fit) bad('สัดส่วนรูปไม่เท่ากับรูปหลอดตะเกียบ ตำแหน่งแถบสีจึงไม่ตรงกัน ถ่ายใหม่โดยไม่ซูมและไม่ครอป');
  if (B && ph !== B) { const d = C.exifDiff(ph.exif, B.exif); if (d.length) bad(`ค่ากล้องไม่ตรงกับ blank: ${d.join(', ')} ถ่ายใหม่ด้วยค่าเดียวกัน`); }
  if (r?.why === 'over') bad(`ทึบเกินกว่าที่กล้องวัดได้ที่ ${S.nm} nm เจือจางแล้วถ่ายใหม่`);
  else if (r?.drowned) bad('แสงรบกวนในกล่องใกล้เคียงกับแสงที่ผ่านสาร ค่า A จริงสูงกว่านี้ เจือจางแล้วถ่ายใหม่');
  if (ph.role !== 'blank' && r?.sat > 0.02) bad(`สว่างล้นที่ ${S.nm} nm กล้องบันทึกแสงจริงไม่ได้`);
  if (ph.fit && ph.p?.align < 0.92 && ph.role !== 'dark') (ph.p.align < 0.8 ? bad : warn)('แถบสีเลื่อนจากตำแหน่งในรูปหลอดตะเกียบ มือถือหรือกล่องอาจขยับ');
  if (r && r.A < -0.02) warn('สว่างกว่า blank ตรวจว่าเลือกรูปสลับกันหรือไม่');
  return out;
}

/* ---------- ไม้บรรทัดความยาวคลื่น ---------- */
const pos = nm => ((nm - NM0) / (NM1 - NM0)) * 100;
$('#ticks').append(...[400, 450, 500, 550, 600, 650, 700].map(v => el('span', { style: `left:${pos(v)}%` }, String(v))));
const GRAD = `linear-gradient(90deg, ${Array.from({ length: 31 }, (_, i) => `${G.css(G.nmColor(400 + i * 10))} ${(i / 0.3).toFixed(1)}%`).join()})`;
function drawRuler() {
  const on = ready(), n = $('#needle'); $('#ruler').classList.toggle('set', on); $('#band').style.backgroundImage = on ? GRAD : 'none'; $('#unset').hidden = on; n.hidden = !on; $('#control').hidden = !on || S.step === 1;
  const c = on ? C.coverage(scale) : [NM0, NM1]; $('#shadeL').style.width = `${clamp(pos(c[0]), 0, 100)}%`; $('#shadeR').style.width = `${clamp(100 - pos(c[1]), 0, 100)}%`;
  n.style.left = `${pos(S.nm)}%`; $('#flag').textContent = S.nm; n.setAttribute('aria-valuenow', S.nm); n.setAttribute('aria-valuetext', `${S.nm} นาโนเมตร`);
  if (document.activeElement !== $('#nm')) $('#nm').value = S.nm; $('#nmReset').hidden = S.nm === DOC_NM;
  $('#demoNote').hidden = !S.demo;
  $$('.steps button').forEach(b => { const k = +b.dataset.go; if (k === S.step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); b.classList.toggle('off', k > 1 && !on); });
}
let raf = 0;
const soon = () => { raf ||= requestAnimationFrame(() => { raf = 0; render(); }); };
function setNm(v) { v = clamp(Math.round(v), NM0, NM1); if (!Number.isFinite(v) || v === S.nm) return; S.nm = v; save(); soon(); }

/* ---------- 1 ตั้งสเกล ---------- */
function drawGuide() {
  if ($('#guide').firstChild) return;
  const X = nm => 26 + ((nm - 398) / 302) * 588, bar = (nm, w, c) => `<rect x="${X(nm) - w / 2}" y="24" width="${w}" height="74" fill="${c}"/>`;
  const lab = (nm, t) => `<text x="${X(nm)}" y="126" text-anchor="middle" font-size="19" font-weight="500" fill="#e6f1ea">${t}</text>`;
  $('#guide').innerHTML = `<svg viewBox="0 0 640 140" role="img" aria-label="ตัวอย่างสเปกตรัมหลอดตะเกียบ เห็นเส้นม่วงน้ำเงิน เขียว และส้มแดงแยกกัน" font-family="'Bai Jamjuree',sans-serif"><defs><filter id="soft" x="-5%" width="110%"><feGaussianBlur stdDeviation="2.2 .6"/></filter></defs><rect width="640" height="140" fill="#060b09"/><g filter="url(#soft)">${bar(405, 5, '#1f0f52')}${bar(435.8, 8, '#4038ff')}${bar(488, 20, '#1d7f96')}${bar(544.3, 13, '#4dff2e')}${bar(579, 9, '#7a5a12')}${bar(587, 18, '#b8701a')}${bar(599, 10, '#8a3f12')}${bar(611.6, 13, '#ff2a1c')}${bar(631, 9, '#a01a10')}${bar(651, 6, '#4a0d09')}</g>${lab(435.8, '435.8')}${lab(544.3, '544.3')}${lab(611.6, '611.6 nm')}</svg>`;
}
let opening = null;
/** กลับมาเปิดหน้าใหม่ต้องเปิดรูปหลอดตะเกียบอีกครั้งเพื่อแสดง */
function needPicture() { opening ||= task('กำลังเปิดรูปหลอดตะเกียบ', async () => { const b = await bitmap(by('scale')); picture = P.preview(b, 2000); P.release(b); }).then(() => { opening = null; if (picture) render(); }); }

function render1() {
  const sc = by('scale'); $('#s1empty').hidden = !!sc; $('#s1work').hidden = !sc; $('#btnReset').hidden = !photos.length;
  if (!sc) return drawGuide();
  if (picture) drawViewer(); else needPicture();
  drawProfile(sc.p); drawLines(); $('#s1next').disabled = !ready();
  const out = $('#s1msg'), n = active().length, wide = S.marks.find(m => m.k === 'b' && m.on)?.width || 0; out.replaceChildren();
  if (!S.auto && !S.touched && n < 2) { out.append(msg('bad', 'หาแถบสีในรูปนี้ไม่เจอ ลากจุดทั้งสองปลายให้พาดตามแถบสี จากม่วงไปแดง หรือเลือกรูปที่แถบสีชัดกว่านี้')); $('#s1more').open = false; } else if (n < 2) {
    const peak = Math.max(...sc.p.r, ...sc.p.g, ...sc.p.b);   // 0.02 = สีในรูปราว 39 จาก 255
    out.append(msg('bad', peak < 0.02 ? 'แถบสีมืดเกินไปจนแยกเส้นสีไม่ออก เปิดชัตเตอร์ให้นานขึ้นหรือเพิ่ม ISO แล้วถ่ายหลอดตะเกียบใหม่' : 'เห็นแถบสี แต่ไม่เห็นเส้นสีที่แยกกัน รูปนี้น่าจะเป็นหลอด LED ใช้รูปหลอดตะเกียบหรือหลอดฟลูออเรสเซนต์แทน')); $('#s1more').open = true;
  } else if (!ready()) { out.append(msg('bad', 'ระยะห่างของเส้นอ้างอิงผิดปกติ อาจจับผิดเส้น ลากป้ายตัวเลขบนกราฟให้ตรงเส้นสี หรือปิดเส้นที่ไม่แน่ใจ')); $('#s1more').open = true; } else {
    const c = C.coverage(scale); out.append(msg('ok', `สเกลพร้อมใช้ จับเส้นอ้างอิงได้ ${n} เส้น รูปนี้เห็นช่วง ${Math.round(c[0])}–${Math.round(c[1])} nm`));
    if (n === 2) out.append(msg('warn', 'มีเส้นอ้างอิงแค่ 2 เส้น ฝั่งสีแดงอาจคลาดเคลื่อนได้ราว 10 nm ใช้หลอดตะเกียบที่เห็นเส้นส้มแดงชัดจะแม่นกว่า'));
    if (wide > 8 && n > 2) out.append(msg('warn', `เส้นสีกว้างราว ${Math.round(wide)} nm ค่าดูดกลืนที่วัดได้จะต่ำกว่าจริง ทำช่องรับแสงให้แคบลงหรือโฟกัสใหม่จะดีขึ้น`));
    if (S.nm < c[0] + 2 || S.nm > c[1] - 2) out.append(msg('bad', `รูปนี้เห็นไม่ถึง ${S.nm} nm จึงอ่านค่าตรงนั้นไม่ได้ ลากปลายแถบให้ยาวขึ้น หรือจัดกล้องให้เห็นแถบสีทั้งหมดแล้วถ่ายใหม่`));
  }
  if (inApp) out.append(msg('info', 'หน้านี้เปิดอยู่ในแอปแชท ถ้าจะบันทึกกราฟเป็นไฟล์ ให้เปิดใน Chrome หรือ Safari แทน'));
}

/* กรอบรูป: หมุนทีละ 90° ให้ม่วงอยู่ซ้าย แล้วซูมที่แถบสี */
function fitView() {
  const VW = $('#viewer').clientWidth, W = picture.width, H = picture.height, st = S.strip, a = [st.x0 * W, st.y0 * H], b = [st.x1 * W, st.y1 * H], T = st.w * W;
  let q = 0, s, tx, ty, h;
  if (whole) { s = Math.min(VW / W, 460 / H); h = Math.max(150, H * s); tx = (VW - W * s) / 2; ty = (h - H * s) / 2; } else {
    q = ((-Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 2)) % 4) + 4) % 4;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / L) * T / 2, ny = ((b[0] - a[0]) / L) * T / 2, pts = [a, b].flatMap(p => [[p[0] + nx, p[1] + ny], [p[0] - nx, p[1] - ny]]).map(p => turn(q, p));
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    s = Math.min((VW - 64) / (x1 - x0), 260 / (y1 - y0)); h = clamp((y1 - y0) * s + 96, 170, 356); tx = VW / 2 - ((x0 + x1) / 2) * s; ty = h / 2 - ((y0 + y1) / 2) * s;
  }
  view = { q, s, tx, ty, h, W, H, to: p => { const r = turn(q, p); return [r[0] * s + tx, r[1] * s + ty]; }, back: d => turn((4 - q) % 4, [d[0] / s, d[1] / s]) };
}
const turn = (q, [x, y]) => (q === 1 ? [-y, x] : q === 2 ? [-x, -y] : q === 3 ? [y, -x] : [x, y]);
function drawViewer() {
  fitView(); const box = $('#viewer'), pic = $('#pic'); box.style.height = `${view.h}px`; if (pic.firstChild !== picture) pic.replaceChildren(picture);
  const [a, b] = turn(view.q, [1, 0]), [c, d] = turn(view.q, [0, 1]); pic.style.transform = `matrix(${a * view.s},${b * view.s},${c * view.s},${d * view.s},${view.tx},${view.ty})`;
  $('#btnWhole').textContent = whole ? 'ซูมที่แถบสี' : 'ดูทั้งรูป'; drawOverlay();
}
function drawOverlay() {
  const { W, H, s, to, h } = view, st = S.strip, a = to([st.x0 * W, st.y0 * H]), b = to([st.x1 * W, st.y1 * H]), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], T = (st.w * W * s) / 2;
  const at = (p, k) => [p[0] + n[0] * k, p[1] + n[1] * k], j = p => p.map(v => v.toFixed(1)).join(), box = [at(a, -T), at(b, -T), at(b, T), at(a, T)].map(j).join(' ');
  let g = `<polygon points="${box}" fill="none" stroke="#000" stroke-opacity=".7" stroke-width="4"/><polygon points="${box}" fill="none" stroke="#fff" stroke-width="1.5"/>`;
  for (const m of active()) {
    const c = [a[0] + (b[0] - a[0]) * m.t, a[1] + (b[1] - a[1]) * m.t], side = m.k === 'r2' ? 1 : -1, p = at(c, side * T), q = at(c, side * (T + 9)), l = at(c, side * (T + 20));
    g += `<path d="M${j(p)}L${j(q)}" stroke="#fff" stroke-width="2"/>`; if (!whole && L > 200) g += `<text x="${l[0].toFixed(1)}" y="${(clamp(l[1], 10, h - 8) + 5).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="500" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${m.nm}</text>`;
  }
  const ov = $('#ov'); ov.setAttribute('viewBox', `0 0 ${$('#viewer').clientWidth} ${h}`); ov.innerHTML = g;
  const mid = at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], T);
  for (const [k, p] of [['a', a], ['b', b], ['w', mid]]) { const e = $(`.grip[data-h=${k}]`); e.style.left = `${p[0]}px`; e.style.top = `${p[1]}px`; }
  view.n = n; view.L = L;
}
/** ขยับแถบ: เส้นอ้างอิงต้องอยู่ที่เดิมในรูป จึงคำนวณตำแหน่งบนแถบใหม่ */
function moveGrip(k, dx, dy, from) {
  const { W, H, s, back } = view, st = { ...from.strip }, d = back([dx, dy]);
  if (k === 'w') st.w = clamp(from.strip.w + (2 * (dx * from.n[0] + dy * from.n[1])) / s / W, 6 / W, 0.6); else { const i = k === 'a' ? 0 : 1; st[`x${i}`] = clamp(from.strip[`x${i}`] + d[0] / W, 0.002, 0.998); st[`y${i}`] = clamp(from.strip[`y${i}`] + d[1] / H, 0.002, 0.998); }
  const ex = (st.x1 - st.x0) * W, ey = (st.y1 - st.y0) * H, LL = ex * ex + ey * ey; if (LL * s * s < 1600) return;
  const o = from.strip, ox = (o.x1 - o.x0) * W, oy = (o.y1 - o.y0) * H;
  S.marks = from.marks.map(m => ({ ...m, t: (((o.x0 - st.x0) * W + ox * m.t) * ex + ((o.y0 - st.y0) * H + oy * m.t) * ey) / LL }));
  S.strip = st; rescale(); drawOverlay(); live();
}
let liveT = 0;
const live = () => { liveT ||= setTimeout(() => { liveT = 0; if (picture && S.strip) drawProfile(P.extract(picture, S.strip)); }, 60); };
async function commitStrip() {
  clearTimeout(liveT); liveT = 0;
  await task('กำลังอ่านรูป', async () => {
    const sc = by('scale'), b = await bitmap(sc); try { measure(b, sc); } finally { P.release(b); }
    if (!S.touched) { const f = C.findMarks(sc.p), l = Object.values(f).filter(Boolean), s2 = l.length >= 2 ? C.fitScale(l) : null; if (s2?.ok && l.length >= active().length) S.marks = makeMarks(f); }
    S.auto = true; rescale(); await saveAs(sc); save();
  });
  render();
}
for (const g of $$('.grip')) {
  const k = g.dataset.h; let from = null, moved = false; const start = () => ({ strip: { ...S.strip }, marks: S.marks.map(m => ({ ...m })), n: view.n });
  g.onpointerdown = e => { if (!view) return; g.setPointerCapture(e.pointerId); from = { ...start(), x: e.clientX, y: e.clientY }; moved = false; };
  g.onpointermove = e => { if (!from) return; const dx = e.clientX - from.x, dy = e.clientY - from.y; if (!moved && Math.hypot(dx, dy) < 3) return; moved = true; moveGrip(k, dx, dy, from); };
  g.onpointerup = g.onpointercancel = () => { if (!from) return; from = null; if (moved) commitStrip(); };
  g.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || !view) return; e.preventDefault(); const q = e.shiftKey ? 10 : 2; moveGrip(k, d[0] * q, d[1] * q, start()); clearTimeout(g.t); g.t = setTimeout(commitStrip, 500); };
}

let shown = null;                                             // เส้นความสว่างที่กำลังแสดงในกราฟ 1
function drawProfile(p) {
  if (!p) return; shown = p; const fig = $('#c1'), plot = $('#c1 .plot'), w = plot.clientWidth || 340, on = scale?.ok, had = document.activeElement?.closest?.('#c1 .mark')?.dataset.k;
  const xt = on ? [400, 450, 500, 550, 600, 650, 700].map(v => [C.tAt(scale, v), v]).filter(q => q[0] >= 0 && q[0] <= 1) : [], g = G.profile(w, w < 480 ? 258 : 300, { p, marks: active(), xt }); plot.innerHTML = g.svg; fig.f = g.f;
  if (had) $(`#c1 .mark[data-k=${had}]`)?.focus();
  G.hover(fig, x => { const t = (x - g.f.m.l) / g.f.iw; if (t < 0 || t > 1) return null; const i = Math.round(t * (p.n - 1)); return { x, y: g.f.Y(p.v8[i]), line: true, rows: [on ? [`${C.nmAt(scale, t).toFixed(1)} nm`, ''] : [`${Math.round(t * 100)}%`, 'ของแถบ'], [Math.round(p.v8[i]), 'จาก 255']] }; });
}
function bindMarks() {
  const fig = $('#c1'), plot = $('#c1 .plot'); let cur = null, off = 0;
  const tOf = e => (e.clientX - plot.getBoundingClientRect().left - fig.f.m.l) / fig.f.iw;
  plot.addEventListener('pointerdown', e => {
    const g = e.target.closest('.mark'); if (!g) return; const t = tOf(e), y = e.clientY - plot.getBoundingClientRect().top;
    cur = y < 58 ? active().find(m => m.k === g.dataset.k) : active().reduce((a, m) => (Math.abs(m.t - t) < Math.abs(a.t - t) ? m : a)); off = cur.t - t; fig.dataset.drag = '1'; plot.setPointerCapture(e.pointerId);
  });
  plot.addEventListener('pointermove', e => { if (!cur) return; cur.t = clamp(tOf(e) + off, 0, 1); S.touched = true; rescale(); drawProfile(shown); drawOverlay(); });
  const end = () => { if (!cur) return; if (S.touched) cur.t = C.snap(shown, cur.t); cur = null; delete fig.dataset.drag; rescale(); save(); render(); };
  plot.addEventListener('pointerup', end); plot.addEventListener('pointercancel', end);
  plot.addEventListener('touchstart', e => { if (e.target.closest('.mark')) e.preventDefault(); }, { passive: false });
  plot.addEventListener('keydown', e => { const g = e.target.closest('.mark'), d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!g || !d) return; e.preventDefault(); const m = S.marks.find(q => q.k === g.dataset.k); m.t = clamp(m.t + (d * (e.shiftKey ? 10 : 1)) / (shown.n - 1), 0, 1); S.touched = true; rescale(); save(); render(); });
}
const LINE_TEXT = { b: ['ม่วงน้ำเงิน', () => 'ไอปรอท'], g: ['เขียว', m => (m.nm === C.GREEN_PAIR ? 'เส้น 542 กับ 546.1 ที่เบลอรวมกัน' : 'ไอปรอท')], r: ['ส้มแดง', () => 'สารเรืองแสงในหลอด'], r2: ['แดง', () => 'เส้นรอง ช่วยให้ฝั่งแดงแม่นขึ้น'] };
function drawLines() {
  if ($('#lines').contains(document.activeElement) && document.activeElement.inputMode) return;
  $('#lines').replaceChildren(...S.marks.map(m => {
    const [name, note] = LINE_TEXT[m.k], sw = el('i', { class: 'sw', style: `background:${G.css(G.nmColor(clamp(m.nm, 400, 700)))}` });
    const on = el('input', { type: 'checkbox', id: `on-${m.k}`, checked: m.on && m.t >= 0 && m.t <= 1, onchange: e => { m.on = e.target.checked; S.touched = true; if (m.on) { const g = scale?.ok ? C.tAt(scale, m.nm) : m.t; m.t = C.snap(shown, g > 0 && g < 1 ? g : DEFAULT_T[m.k]); } rescale(); save(); render(); } });
    const nm = el('input', { inputmode: 'decimal', autocomplete: 'off', value: String(m.nm), 'aria-label': `ความยาวคลื่นของเส้น${name}`, onchange: e => { const v = C.parseNum(e.target.value); if (v >= 350 && v <= 800) { m.nm = v; S.touched = true; rescale(); save(); } e.target.blur(); render(); } });
    return el('li', {}, on, el('label', { for: `on-${m.k}` }, sw, name, el('small', {}, m.on ? note(m) : 'ไม่ได้ใช้')), nm, 'nm');
  }));
}

/* ---------- 2 ดูสเปกตรัม ---------- */
function thumb(p, n = 160) {
  const c = el('canvas', { class: 'bandimg', width: n, height: 1, 'aria-hidden': 'true' }); if (!p) return c; const x = c.getContext('2d'), d = x.createImageData(n, 1);
  for (let i = 0; i < n; i++) { const j = Math.round((i / (n - 1)) * (p.n - 1)) * 3; d.data.set([p.rgb[j], p.rgb[j + 1], p.rgb[j + 2], 255], i * 4); } x.putImageData(d, 0, 0); return c;
}
function filePick(text, role, cls = 'btn') { const i = el('input', { type: 'file', accept: 'image/*', multiple: role === 'sample', onchange: e => pick(e.target, role) }); return el('label', { class: cls }, i, text); }
function render2() {
  const list = [by('scale'), by('blank'), by('dark'), ...samples()].filter(Boolean), cur = list.find(p => p.id === S.pick2) || by('blank') || list[0]; S.pick2 = cur.id;
  const shelf = $('#shelf'), at = shelf.scrollLeft;
  shelf.replaceChildren(...list.map(ph => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(ph === cur), onclick: () => { S.pick2 = ph.id; save(); render(); } }, thumb(ph.p), el('span', {}, nameOf(ph)))), filePick('เพิ่มรูป', 'sample', 'chip add')); shelf.scrollLeft = at;
  const v = val(cur), ch = v ? base()?.ch || C.bestChannel(v) : 'r', name = nameOf(cur), out = $('#s2msg'), [a, z] = range(); out.replaceChildren();
  $('#s2val').textContent = v ? `${fPct(v[ch])}%` : 'ไม่มีค่า'; $('#s2lab').textContent = `ความเข้มแสง I ที่ ${S.nm} nm ของ ${name}`;
  $('#s2sub').textContent = v ? `อ่านจากช่อง${CHAN[ch]} เฉลี่ยช่วง ${S.nm - C.HALF_NM}–${S.nm + C.HALF_NM} nm สีในรูปมีค่า ${Math.round(v[`${ch}8`])} จาก 255${camera(cur) ? ` ถ่ายด้วย ${camera(cur)}` : ''}` : '';
  if (!v) out.append(msg('bad', `รูปหลอดตะเกียบเห็นช่วง ${a}–${z} nm จึงอ่านที่ ${S.nm} nm ไม่ได้`));
  if (v?.sat > 0.02) out.append(msg('bad', `สว่างล้นที่ ${S.nm} nm กล้องบันทึกแสงจริงไม่ได้ ลดเวลาชัตเตอร์หรือ ISO แล้วถ่ายใหม่ทั้งชุด`));
  else if (cur.role !== 'scale') { const hot = []; for (let nm = a; nm <= z; nm += 5) if (C.read(cur.p, scale, nm)?.sat > 0.05) hot.push(nm); if (hot.length) out.append(msg('warn', `แถวช่วง ${hot[0]}–${hot[hot.length - 1]} nm สว่างล้น แต่จุดที่กำลังอ่านยังใช้ได้`)); }
  if (v && cur.role === 'blank' && v[ch] < 0.01) out.append(msg('warn', `แสงที่ ${S.nm} nm น้อยมาก ใช้หลอดที่มีแสงแดงมากกว่านี้หรือเพิ่มเวลาชัตเตอร์`));
  if (cur.role !== 'scale') for (const [k, t] of faults(cur, null)) out.append(msg(k, t));
  const pts = [], colors = []; for (let nm = a; nm <= z; nm++) { const q = C.read(cur.p, scale, nm, 0.75); pts.push([nm, q ? Math.max(q.r, q.g, q.b) * 100 : NaN]); if (q && (nm - a) % 5 === 0) colors.push([nm, [q.r8, q.g8, q.b8]]); }
  const plot = $('#c2 .plot'), w = plot.clientWidth || 340, g = G.spectrum(w, w < 480 ? 290 : 350, { pts, colors, range: [a, z], nm: S.nm, value: v ? Math.max(v.r, v.g, v.b) * 100 : NaN, name }); plot.innerHTML = g.svg;
  G.hover($('#c2'), x => { const nm = Math.round(a + ((x - g.f.m.l) / g.f.iw) * (z - a)), q = pts.find(p => p[0] === nm); return q && Number.isFinite(q[1]) ? { x: g.f.X(nm), y: g.f.Y(q[1]), line: true, rows: [[`${nm} nm`, ''], [`${fPct(q[1] / 100)}%`, 'ความเข้มแสง']] } : null; });
  $('#s2tools').replaceChildren(...(cur.role === 'scale' ? [] : [el('label', {}, 'ใช้รูปนี้เป็น ', el('select', { onchange: e => setRole(cur, e.target.value) }, ...['sample', 'blank', 'dark'].map(r => el('option', { value: r, selected: r === cur.role }, ROLE[r]))))]),
    el('button', { type: 'button', class: 'link', onclick: () => spectrumCsv(cur, a, z) }, 'บันทึกค่าตลอดแถบสี (CSV)'), ...(cur.role === 'scale' ? [] : [el('button', { type: 'button', class: 'link danger', onclick: () => remove(cur) }, 'ลบรูปนี้')]));
}
async function setRole(ph, role) {
  const old = role === 'sample' ? null : by(role); if (old && old !== ph) { old.role = 'sample'; old.name = `${ROLE[role]} รูปเดิม`; await saveAs(old); }
  if (role === 'sample' && !ph.name) ph.name = `ตัวอย่าง ${samples().length + 1}`; ph.role = role; await saveAs(ph); render();
}
async function remove(ph) { if (!(await ask(`ลบ ${nameOf(ph)} ออกจากแอปไหม รูปในคลังภาพไม่ถูกลบ`, 'ลบ'))) return; await drop(ph); render(); }

/* ---------- 3 ค่าดูดกลืน ---------- */
function rename(ph, li) {
  const done = () => { const v = box.value.trim(); if (v) ph.name = v; saveAs(ph); render(); }, box = el('input', { class: 'nameEdit', value: ph.name, 'aria-label': 'ชื่อตัวอย่าง', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done', onblur: done, onkeydown: e => { if (e.key === 'Enter') box.blur(); } });
  li.querySelector('.name').replaceWith(box); box.focus(); box.select();
}
function slot(id, role, title, hint) {
  const ph = by(role), box = $(id); box.classList.toggle('empty', !ph); const v = val(ph), b = base();
  if (!ph) return fill(box, el('h3', {}, title), el('p', {}, hint), filePick('เลือกรูป', role));
  const ch = b?.ch || 'r', cam = camera(ph); fill(box, el('h3', {}, title), thumb(ph.p), el('p', { class: 'val' }, ...(!v ? ['ไม่มีค่า'] : role === 'blank' ? ['I', el('sub', {}, '0'), ` = ${fPct(v[ch])}%`] : [`แสงค้าง ${fPct(v[ch])}%`])), role === 'blank' && b?.max > 0 ? el('p', {}, `วัด A ได้แม่นถึงราว ${b.max.toFixed(1)}`) : null, cam ? el('p', {}, cam) : null, el('div', { class: 'tools' }, filePick('เปลี่ยน', role, 'link'), el('button', { type: 'button', class: 'link danger', onclick: () => remove(ph) }, 'ลบ')));
}
function setNotes(b, list) {
  const out = [], B = by('blank'), D = by('dark'), c = C.coverage(scale);
  if (S.nm < c[0] + 2 || S.nm > c[1] - 2) return [msg('bad', `รูปหลอดตะเกียบเห็นช่วง ${Math.round(c[0])}–${Math.round(c[1])} nm จึงอ่านที่ ${S.nm} nm ไม่ได้ เลื่อนเข็มกลับ หรือขยายแถบในขั้นที่ 1`)];
  if (!B) return list.length ? [msg('info', 'ใส่รูป blank ก่อน ค่า A ทุกค่าคิดเทียบกับรูปนี้')] : [];
  if (b.sat > 0.02) out.push(msg('bad', `blank สว่างล้นที่ ${S.nm} nm ค่า A จะต่ำกว่าจริง ลดเวลาชัตเตอร์หรือ ISO แล้วถ่ายใหม่ทั้งชุด`));
  else if (C.maxA(b.i0 - b.d, 0) < 1) out.push(msg('warn', `แสงของ blank ที่ ${S.nm} nm น้อย จึงวัดค่า A ได้ไม่เกิน ${Math.max(0, b.max).toFixed(1)} ใช้หลอดที่มีแสงแดงมากกว่านี้หรือเพิ่มเวลาชัตเตอร์`));
  else if (b.max < 0.7) out.push(msg('warn', `แสงรบกวนรอบแถบสีมี ${Math.round((b.stray / (b.i0 - b.d)) * 100)}% ของ blank จึงวัดค่า A ได้แม่นไม่เกิน ${Math.max(0, b.max).toFixed(1)} กันแสงในกล่องให้มิดขึ้นหรือทาด้านในเป็นสีดำด้าน`));
  for (const [k, t] of faults(B, null)) out.push(msg(k, `blank: ${t}`));
  if (!D && list.length) out.push(msg('info', 'ยังไม่มีภาพมืด ค่า A ของสารเข้มจะต่ำกว่าจริงเล็กน้อย'));
  if (D) { if (b.d > Math.max(0.01, b.i0 * 0.1)) out.push(msg('warn', `ภาพมืดยังมีแสง ${Math.round((b.d / b.i0) * 100)}% ของ blank ตรวจว่าปิดหลอดแล้วและกล่องไม่มีแสงรั่ว`)); for (const [k, t] of faults(D, null)) out.push(msg(k, `ภาพมืด: ${t}`)); }
  const all = [B, D, ...list].filter(Boolean), no = all.filter(p => !p.exif?.has).length, wb = all.filter(p => p.exif?.has && p.exif.wbAuto).length;
  if (no) out.push(msg('info', `มี ${no} รูปที่ไม่มีข้อมูลค่ากล้องติดมา จึงตรวจให้ไม่ได้ว่าถ่ายด้วยค่าเดียวกัน`));
  if (wb) out.push(msg('info', `มี ${wb} รูปที่บันทึกว่าใช้ White Balance อัตโนมัติ ถ้าแอปกล้องล็อกได้ ให้ล็อกก่อนถ่าย`));
  return out;
}
function render3() {
  slot('#slotBlank', 'blank', 'blank', 'ตัวทำละลายเปล่า เปิดหลอดไฟ'); slot('#slotDark', 'dark', 'ภาพมืด', 'ปิดหลอดไฟ ใช้ค่ากล้องเดิม');
  const list = samples(), b = base(), cur = list.find(p => p.id === S.pick3) || list[0]; $('#s3msg').replaceChildren(...setNotes(b, list));
  $('#samples').hidden = !list.length; $('#samples').replaceChildren(...list.map(ph => {
    const r = result(ph, b), sel = ph === cur, shot = ph.exif?.time ? `ถ่าย ${ph.exif.time.slice(11, 16)}` : '', sub = [shot, ph.file].filter(Boolean).join(', ');
    const a = !r ? '–' : r.why === 'over' ? `> ${r.limit.toFixed(1)}` : Number.isFinite(r.A) ? fA(r.A) : '–';
    const li = el('li', { class: sel ? 'sel' : '' }, el('button', { type: 'button', class: 'pickrow', 'aria-label': `ดู ${nameOf(ph)}`, 'aria-pressed': String(sel), onclick: () => { S.pick3 = ph.id; save(); render(); } }), thumb(ph.p, 90),
      el('div', {}, el('span', { class: 'name' }, nameOf(ph)), sub ? el('small', {}, sub) : null),
      el('div', { class: 'a' }, a, el('small', {}, b ? 'ค่า A' : 'รอ blank')));
    for (const [k, t] of faults(ph, r)) { const n = el('div', { class: `note ${k}` }); n.innerHTML = ICON.warn; n.append(el('span', {}, t)); li.append(n); }
    if (sel) li.append(el('div', { class: 'tools' }, el('button', { type: 'button', class: 'link', onclick: () => rename(ph, li) }, 'เปลี่ยนชื่อ'), el('button', { type: 'button', class: 'link danger rm', onclick: () => remove(ph) }, 'ลบตัวอย่างนี้'))); return li;
  }));
  const can = b && cur && result(cur, b); $('#c3').hidden = !can; $('#work').hidden = !can; $('#s3peak').replaceChildren(); $('#s3next').hidden = !(b && list.length);
  if (!can) return;
  const r = can, [lo, hi] = range(), curves = list.map(ph => ({ id: ph.id, name: nameOf(ph), pts: curve(ph) })), main = curves.find(c => c.id === cur.id), plot = $('#c3 .plot'), w = plot.clientWidth || 340;
  const g = G.absorb(w, w < 480 ? 290 : 340, { curves, sel: cur.id, nm: S.nm, value: r.A, range: [lo, hi] }); plot.innerHTML = g.svg;
  G.hover($('#c3'), x => { const nm = Math.round(lo + ((x - g.f.m.l) / g.f.iw) * (hi - lo)), q = main.pts.find(p => p[0] === nm); return q && Number.isFinite(q[1]) ? { x: g.f.X(nm), y: g.f.Y(clamp(q[1], 0, 3)), line: true, rows: [[`${nm} nm`, ''], [`A ${fA(q[1])}`, main.name]] } : null; });
  // ความยาวคลื่นที่สารชุดนี้ดูดกลืนมากที่สุดจริง ๆ (ขึ้นกับตัวทำละลาย) อ่านจากตัวอย่างที่เข้มและเห็นยอดชัด
  const best = list.map(ph => ({ r: result(ph, b), pk: C.peakIn(curve(ph), 640, 690) })).filter(q => q.pk && q.r && !q.r.why).sort((p, q) => q.r.A - p.r.A)[0];
  if (best && Math.abs(best.pk - S.nm) >= 2) $('#s3peak').append(msg('info', `รูปชุดนี้ดูดกลืนแสงแดงมากที่สุดที่ ${best.pk} nm ตัวทำละลายแต่ละชนิดทำให้ยอดเลื่อนได้เล็กน้อย`, [`อ่านที่ ${best.pk} nm`, () => setNm(best.pk)]));
  const sub = (a, z) => [a, el('sub', {}, z)], D = b.hasDark;
  const row = (...k) => el('p', { class: 'eq' }, ...k), log = () => sub('log', '10');
  $('#work').replaceChildren(el('h3', {}, `วิธีคิดของ ${nameOf(cur)} ที่ ${S.nm} nm`), row('A = ', ...log(), D ? '((' : '(', ...sub('I', '0'), D ? ' − มืด) / (I − มืด))' : ' / I)'),
    row(el('i', {}, 'A'), ' = ', ...log(), D ? `((${fPct(b.i0)} − ${fPct(b.d)}) / (${fPct(r.i)} − ${fPct(b.d)}))` : `(${fPct(b.i0)} / ${fPct(r.i)})`), row(el('i', {}, 'A'), Number.isFinite(r.A) ? ` = ${fA(r.A)}` : ' คำนวณไม่ได้ เพราะแสงที่ผ่านมาน้อยเกินกว่าที่กล้องวัดได้'));
}

/* ---------- 4 กราฟมาตรฐาน ---------- */
function calib() {
  const b = base(), rows = samples().map(ph => ({ ph, r: result(ph, b), c: C.parseNum(ph.conc) })), good = q => q.r && Number.isFinite(q.r.A), std = rows.filter(q => q.c !== null && Number.isFinite(q.c) && good(q)), fit = C.fitLine(std.map(q => q.c), std.map(q => q.r.A)), unk = rows.filter(q => q.c === null && good(q));
  if (fit?.m > 0) for (const u of unk) u.x = (u.r.A - fit.c) / fit.m; return { b, rows, std, fit, unk };
}
function render4() {
  const has = !!base() && samples().length > 0; $('#s4work').hidden = $('#s4lead').hidden = !has; $('#s4empty').hidden = has; if (!has) return;
  if (document.activeElement !== $('#unit')) $('#unit').value = S.unit;
  if (!$('#rows').contains(document.activeElement)) $('#rows').replaceChildren(...samples().map(ph => el('tr', { 'data-id': ph.id }, el('td', {}, el('div', { class: 'who' }, el('i', { class: 'key' }), el('span', {}, nameOf(ph)))),
    el('td', {}, el('input', { inputmode: 'decimal', autocomplete: 'off', placeholder: 'หาค่าให้', value: ph.conc, 'aria-label': `ความเข้มข้นของ ${nameOf(ph)}`, enterkeyhint: 'next', oninput: e => { ph.conc = e.target.value; drawFit(); clearTimeout(ph.t); const id = ph.id; saveLater.set(id, ph); lazySave(); }, onkeydown: e => { if (e.key === 'Enter') { const all = $$('#rows input'), n = all[all.indexOf(e.target) + 1]; if (n) n.focus(); else e.target.blur(); } } })), el('td', {}))));
  drawFit();
}
const saveLater = new Map(); let lazyT = 0;
const lazySave = () => { clearTimeout(lazyT); lazyT = setTimeout(() => { for (const ph of saveLater.values()) saveAs(ph); saveLater.clear(); }, 300); };
document.addEventListener('visibilitychange', () => { if (document.hidden) for (const ph of saveLater.values()) saveAs(ph); });
function drawFit() {
  const k = calib(), { rows, std, fit, unk } = k, u = unit(), notes = [], levels = new Set(std.map(q => q.c)).size, ok = fit && fit.m > 0;
  for (const q of rows) {
    const tr = $(`#rows tr[data-id="${q.ph.id}"]`); if (!tr) continue; const bad = Number.isNaN(q.c), fine = q.r && Number.isFinite(q.r.A);
    tr.querySelector('.key').className = `key${!fine || bad ? ' x' : q.c === null ? ' u' : ''}`; tr.querySelector('input').setAttribute('aria-invalid', String(bad)); tr.lastChild.textContent = fine ? fA(q.r.A) : '–';
  }
  if (rows.some(q => Number.isNaN(q.c))) notes.push(msg('bad', 'ความเข้มข้นต้องเป็นตัวเลข เช่น 2.5'));
  if (levels < 2) notes.push(msg('info', levels ? 'พิมพ์ความเข้มข้นอีกอย่างน้อย 1 ระดับที่ไม่ซ้ำกัน จึงจะลากเส้นได้' : 'พิมพ์ความเข้มข้นของตัวอย่างที่รู้ค่าอย่างน้อย 2 ระดับ'));
  else if (!ok) notes.push(msg('bad', 'ยิ่งเข้มข้นค่า A กลับยิ่งลดลง ตรวจว่าพิมพ์ความเข้มข้นตรงกับรูปหรือไม่'));
  else {
    if (levels < 5) notes.push(msg('info', `ตอนนี้มี ${levels} ระดับ ${levels === 2 ? 'เส้นผ่านทั้งสองจุดเสมอจึงยังบอกความแม่นไม่ได้ ' : ''}ควรมีอย่างน้อย 5 ระดับ`));
    if (levels >= 3 && fit.r2 < 0.98) { const w = std.reduce((a, q) => (Math.abs(q.r.A - fit.m * q.c - fit.c) > Math.abs(a.r.A - fit.m * a.c - fit.c) ? q : a)); notes.push(msg('warn', `จุดไม่ค่อยเรียงเป็นเส้นตรง จุดที่ห่างเส้นมากที่สุดคือ ${nameOf(w.ph)} ลองตรวจความเข้มข้นหรือถ่ายรูปนี้ใหม่`)); }
  }
  const sick = rows.filter(q => faults(q.ph, q.r).some(f => f[0] === 'bad')); if (sick.length) notes.push(msg('warn', `${sick.length === 1 ? nameOf(sick[0].ph) : `มี ${sick.length} รูปที่`} มีปัญหาในขั้นที่ 3 ควรแก้ก่อนใช้ผล`, ['ไปดูขั้นที่ 3', () => { S.pick3 = sick[0].ph.id; go(3); }]));
  $('#s4msg').replaceChildren(...notes);
  const found = ok ? unk : [], range2 = ok ? `${fNum(fit.min)}–${fNum(fit.max)}` : '';
  const where = q => (q.x < 0 ? `ค่า A ต่ำกว่าเส้นมาตรฐาน ความเข้มข้นน้อยเกินกว่าจะวัดได้` : q.x < fit.min * 0.999 || q.x > fit.max * 1.001 ? `อยู่นอกช่วงสารมาตรฐาน ${range2} ค่านี้ได้จากการต่อเส้นออกไป จึงเชื่อถือได้น้อยกว่า` : `อยู่ในช่วงสารมาตรฐาน ${range2}${u ? ` ${u}` : ''}`);
  $('#answers').replaceChildren(...found.map(q => el('div', { class: 'answer' }, el('p', { class: 'reading' }, el('output', {}, q.x < 0 ? `< ${fNum(fit.min)}` : fNum(q.x)), el('span', {}, `${u ? `${u} ` : ''}คือความเข้มข้นของ ${nameOf(q.ph)}`)), el('p', { class: 'fine' }, where(q)), S.demo && S.truth ? el('p', { class: 'fine' }, `ภาพจำลองรูปนี้สร้างจากความเข้มข้น ${S.truth} ${u}`) : null)));
  const show = std.length > 0; $('#c4').hidden = $('#s4acts').hidden = !show; if (!show) return;
  const plot = $('#c4 .plot'), w = plot.clientWidth || 340, g = graph(w, w < 480 ? 330 : 400, k); plot.innerHTML = g.svg;
  const pts = [...std.map(q => ({ x: q.c, y: q.r.A, n: nameOf(q.ph) })), ...found.filter(q => q.x >= 0).map(q => ({ x: q.x, y: q.r.A, n: nameOf(q.ph) }))];
  G.hover($('#c4'), (x, y) => { const q = pts.map(p => ({ ...p, d: Math.hypot(g.f.X(p.x) - x, g.f.Y(p.y) - y) })).sort((a, b) => a.d - b.d)[0]; return q && q.d < 34 ? { x: g.f.X(q.x), y: g.f.Y(q.y), rows: [[q.n, ''], [fNum(q.x), u], ['A', fA(q.y)]] } : null; });
}
const graph = (w, h, { std, fit, unk }, note = S.demo ? 'ภาพจำลอง' : '') => { const ok = fit && fit.m > 0; return G.calibration(w, h, { std: std.map(q => ({ x: q.c, y: q.r.A })), unk: ok ? unk.filter(q => q.x >= 0).map(q => ({ x: q.x, y: q.r.A })) : [], fit: fit || null, unit: unit(), eq: fit ? equation(fit) : null, note }); };

/* ---------- บันทึกไฟล์ ---------- */
const UA = navigator.userAgent, inApp = /\bLine\/|FBAN|FBAV|Instagram/i.test(UA), ios = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const stamp = () => { const d = new Date(), z = v => String(v).padStart(2, '0'); return `spectro-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`; };
async function saveFile(blob, name) {
  if (ios) { const f = new File([blob], name, { type: blob.type }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } } }
  const url = URL.createObjectURL(blob), a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); toast(`บันทึก ${name} แล้ว`);
}
const cell = v => { let s = String(v ?? ''); if (/^[=+@\t]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };   // ' กันไม่ให้ Excel ตีชื่อเป็นสูตร
const csv = rows => new Blob(['\ufeff', rows.map(r => r.map(cell).join(',')).join('\r\n'), '\r\n'], { type: 'text/csv;charset=utf-8' });
const DEMO_LINE = ['หมายเหตุ', 'ภาพจำลอง ไม่ใช่ผลวัดจริง'];
function spectrumCsv(ph, a, z) {
  const rows = [['รูป', nameOf(ph)], ...(S.demo ? [DEMO_LINE] : []), ['ความยาวคลื่น (nm)', 'ความเข้มแสงสูงสุด (%)', 'แดง (%)', 'เขียว (%)', 'น้ำเงิน (%)']];
  for (let nm = a; nm <= z; nm++) { const q = C.read(ph.p, scale, nm, 0.75); if (q) rows.push([nm, ...[Math.max(q.r, q.g, q.b), q.r, q.g, q.b].map(v => (v * 100).toFixed(3))]); } saveFile(csv(rows), `${stamp()}-spectrum.csv`);
}
function tableCsv() {
  const { b, rows, fit, unk } = calib(), u = unit(), ok = fit && fit.m > 0, p = v => (v * 100).toFixed(3), out = [['ตัวอย่าง', 'ชนิด', `ความเข้มข้น${u ? ` (${u})` : ''}`, `A ที่ ${S.nm} nm`, 'I (%)', 'I0 (%)', 'ภาพมืด (%)', 'สิ่งที่ควรแก้']];
  for (const q of rows) { const known = q.c !== null, x = known ? (Number.isNaN(q.c) ? '' : q.c) : ok && unk.includes(q) ? +q.x.toPrecision(4) : ''; out.push([nameOf(q.ph), known ? 'รู้ความเข้มข้น' : 'หาค่าจากเส้น', x, q.r && Number.isFinite(q.r.A) ? q.r.A.toFixed(4) : '', q.r ? p(q.r.i) : '', p(b.i0), b.hasDark ? p(b.d) : '', faults(q.ph, q.r).map(f => f[1]).join(' / ')]); }
  out.push([]); if (fit) { const e = equation(fit); out.push(['สมการ', e[0].replace(/−/g, '-')]); if (fit.n >= 3) out.push(['R²', fit.r2.toFixed(4)]); } out.push(['ความยาวคลื่นที่อ่าน (nm)', S.nm]); if (S.demo) out.push(DEMO_LINE); saveFile(csv(out), `${stamp()}-table.csv`);
}
let fontCss = null;
/** รูปที่บันทึกต้องฝังฟอนต์ไว้ในตัว ไม่งั้นตัวหนังสือจะเปลี่ยนเป็นฟอนต์อื่น */
async function fonts() {
  const one = async w => { const b = new Uint8Array(await (await fetch(`fonts/baijamjuree-${w}.woff`)).arrayBuffer()); let s = ''; for (const c of b) s += String.fromCharCode(c); return `@font-face{font-family:'Bai Jamjuree';font-weight:${w};src:url(data:font/woff;base64,${btoa(s)}) format('woff')}`; };
  fontCss ??= `<style>${(await Promise.all([400, 500, 600].map(one))).join('')}</style>`; return fontCss;
}
async function graphPng() {
  const W = 760, H = 500, K = 2.5, { svg } = graph(W, H, calib(), S.demo ? 'ภาพจำลอง ไม่ใช่ผลวัดจริง' : ''), css = await fonts().catch(() => ''), url = URL.createObjectURL(new Blob([svg.replace(/(<svg[^>]*>)/, `$1${css}<rect width="${W}" height="${H}" fill="#fff"/>`)], { type: 'image/svg+xml' }));
  try {
    const im = new Image(); im.src = url; await im.decode(); const c = el('canvas', { width: W * K, height: H * K }), x = c.getContext('2d'); x.drawImage(im, 0, 0, W * K, H * K);
    if (ios) { await new Promise(r => setTimeout(r, 150)); x.drawImage(im, 0, 0, W * K, H * K); }   // Safari วาดรอบแรกก่อนฟอนต์พร้อม
    return await new Promise((ok, bad) => c.toBlob(b => (b ? ok(b) : bad(new Error('toBlob'))), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- เปลี่ยนหน้า / วาดใหม่ ---------- */
function render() {
  drawRuler(); const n = S.step, locked = n > 1 && !ready(); document.body.dataset.step = n; $('#lock').hidden = !locked; for (const s of $$('section[data-s]')) s.hidden = locked || +s.dataset.s !== n;
  if (!locked) [render1, render2, render3, render4][n - 1]();
}
async function go(n, push = true) {
  S.step = clamp(n | 0, 1, 4); save(); if (push && location.hash !== `#${S.step}`) history.pushState(null, '', `#${S.step}`);
  if (S.step > 1 && ready() && stale().length) await task('กำลังอ่านรูป', refresh);
  render(); if (push) scrollTo(0, 0);
}
addEventListener('popstate', () => go(+location.hash.slice(1) || 1, false));
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b && !b.disabled) go(+b.dataset.go); });
document.addEventListener('pointerdown', e => { for (const f of $$('.chart')) if (!f.contains(e.target)) { f.querySelector('.tip').hidden = true; f.querySelector('.hair').hidden = true; } });

const reset = async text => { if (await ask(text, 'ลบทั้งหมด')) { await wipe(); await go(1); } };
$('#fScale').onchange = $('#fScale2').onchange = e => pick(e.target, 'scale'); $('#fSample').onchange = e => pick(e.target, 'sample');
$('#btnDemo').onclick = loadDemo; $('#demoClear').onclick = async () => { await wipe(); await go(1); };
$('#btnReset').onclick = () => reset('ลบรูปและค่าทั้งหมดในแอปนี้ไหม รูปในคลังภาพไม่ถูกลบ');
$('#btnWhole').onclick = () => { whole = !whole; drawViewer(); };
$('#btnAuto').onclick = async () => { await task('กำลังหาแถบสี', async () => { const sc = by('scale'), b = await bitmap(sc); try { setup(b, sc); } finally { P.release(b); } await saveAs(sc); save(); }); render(); };
$('#btnHelp').onclick = () => { $('#help').showModal(); $('#help').scrollTop = 0; };
$('#savePng').onclick = () => task('กำลังสร้างรูปกราฟ', async () => { await saveFile(await graphPng(), `${stamp()}-graph.png`); }); $('#saveCsv').onclick = tableCsv;
$('#unit').oninput = e => { S.unit = e.target.value; save(); drawFit(); };
$('#nmReset').onclick = () => setNm(DOC_NM);
$('#nm').onfocus = e => e.target.select(); $('#nm').onchange = e => { const v = C.parseNum(e.target.value); if (v) setNm(v); e.target.blur(); drawRuler(); }; $('#nm').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
for (const [id, d] of [['#nmDown', -1], ['#nmUp', 1]]) {      // กดค้างเพื่อเลื่อนต่อเนื่อง
  const b = $(id); let t = 0; const more = () => { setNm(S.nm + d); t = setTimeout(more, 70); }; b.onclick = () => setNm(S.nm + d); b.onpointerdown = () => { clearTimeout(t); t = setTimeout(more, 450); }; b.onpointerup = b.onpointerleave = b.onpointercancel = () => clearTimeout(t);
}
{ // ลากเข็มได้ทันที ส่วนแตะที่แถบต้องแตะจริงหรือลากแนวนอน กันเข็มเลื่อนเองตอนเลื่อนหน้าจอ
  const tr = $('#track'); let on = false, armed = false, x0 = 0; const at = e => { const b = $('#band').getBoundingClientRect(); setNm(NM0 + ((e.clientX - b.left) / b.width) * (NM1 - NM0)); };
  tr.onpointerdown = e => { if (!ready()) return; on = true; armed = !!e.target.closest('#needle'); x0 = e.clientX; tr.setPointerCapture(e.pointerId); };
  tr.onpointermove = e => { if (!on) return; if (!armed && Math.abs(e.clientX - x0) < 6) return; armed = true; at(e); };
  tr.onpointerup = e => { if (on && !armed) at(e); on = false; }; tr.onpointercancel = () => { on = false; };
  $('#needle').onkeydown = e => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key]; if (d) { e.preventDefault(); setNm(S.nm + d); } };
}
bindMarks();
let lastW = innerWidth; addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; soon(); } });

/* ---------- เริ่ม ---------- */
(async () => {
  try {
    const st = await DB.getState(); if (st?.v === 1) { S = { ...fresh(), ...st }; photos = await DB.allPhotos(); }
    if (!by('scale') || !S.strip) { if (photos.length) await wipe(); else S = fresh(); }
  } catch (e) { console.error(e); await wipe(); }
  rescale(); const h = +location.hash.slice(1); await go(h >= 1 && h <= 4 ? h : S.step, false); history.replaceState(null, '', `#${S.step}`);
  document.fonts?.ready.then(() => render());
  if (!(await DB.persistent())) toast('เบราว์เซอร์นี้ไม่ยอมให้เก็บรูป ถ้าปิดหน้านี้ต้องใส่รูปใหม่', 7000);
  document.body.dataset.ready = '1';
})();
