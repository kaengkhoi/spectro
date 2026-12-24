// ส่วนคำนวณล้วน ๆ (ไม่แตะหน้าจอ) — ทดสอบใน Node ได้ด้วย: node --test tests/core.test.mjs
// ตำแหน่งบนแถบสีเรียกว่า t: 0 = ต้นแถบ (ฝั่งม่วง), 1 = ปลายแถบ (ฝั่งแดง)

/* ---------- แสง: ไฟล์ JPEG เก็บค่าแบบโค้ง ต้องแปลงกลับเป็นปริมาณแสงจริงก่อนหาร I/I0 ---------- */
export const LIN = Float64Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});
export const SAT = 252;           // ค่าพิกเซลตั้งแต่นี้ถือว่าสว่างล้น
export const FLOOR = 0.0008;      // แสงที่เหลือน้อยกว่านี้ (ราว 2-3 จาก 255) ไฟล์ JPEG บอกค่าไม่ได้แล้ว
export const HALF_NM = 2;         // อ่านค่าเฉลี่ยช่วง ±2 nm รอบความยาวคลื่นที่เลือก
export const CH = ['r', 'g', 'b'];

/** รวมแถบภาพ (คอลัมน์ = แนวความยาวคลื่น) เป็นค่าเฉลี่ยต่อคอลัมน์ */
export function profileFromRGBA(data, w, h, y0 = 0, y1 = h) {
  const p = { n: w, r: new Float32Array(w), g: new Float32Array(w), b: new Float32Array(w), v8: new Float32Array(w), sat: new Float32Array(w), rgb: new Uint8Array(w * 3) };
  const R = new Float64Array(w), G = new Float64Array(w), B = new Float64Array(w), r8 = new Float64Array(w), g8 = new Float64Array(w), b8 = new Float64Array(w), S = new Float64Array(w);
  for (let y = y0; y < y1; y++) {
    let i = y * w * 4;
    for (let x = 0; x < w; x++, i += 4) {
      const a = data[i], b = data[i + 1], c = data[i + 2];
      R[x] += LIN[a]; G[x] += LIN[b]; B[x] += LIN[c];
      r8[x] += a; g8[x] += b; b8[x] += c;
      if (a >= SAT || b >= SAT || c >= SAT) S[x]++;
    }
  }
  const k = 1 / Math.max(1, y1 - y0);
  p.r8 = new Float32Array(w); p.g8 = new Float32Array(w); p.b8 = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    p.r[x] = R[x] * k; p.g[x] = G[x] * k; p.b[x] = B[x] * k;
    p.r8[x] = r8[x] * k; p.g8[x] = g8[x] * k; p.b8[x] = b8[x] * k;
    p.v8[x] = Math.max(p.r8[x], p.g8[x], p.b8[x]); p.sat[x] = S[x] * k;
    p.rgb[x * 3] = p.r8[x]; p.rgb[x * 3 + 1] = p.g8[x]; p.rgb[x * 3 + 2] = p.b8[x];
  }
  return p;
}

/** แสงรบกวนรอบแถบสี (ช่อง kr, kg, kb): แบ่งพื้นที่เหนือและใต้แถบเป็นบล็อก แล้วใช้บล็อกที่มืดที่สุดของแต่ละตำแหน่ง; นอกขอบรูป = ไม่รู้ค่า */
export function surround(p, data, w, h, zone) {
  const N = 3, rows = Math.max(1, Math.floor(zone / N)), best = [0, 1, 2].map(() => new Float64Array(w).fill(Infinity));
  for (let k = 0; k < N * 2; k++) {
    const y0 = k < N ? k * rows : h - (k - N + 1) * rows, sum = [0, 1, 2].map(() => new Float64Array(w)), hole = new Uint8Array(w);
    for (let y = y0; y < y0 + rows; y++) for (let x = 0, i = y * w * 4; x < w; x++, i += 4) { if (data[i + 3] < 250) hole[x] = 1; for (let c = 0; c < 3; c++) sum[c][x] += LIN[data[i + c]]; }
    for (let c = 0; c < 3; c++) { const s = smooth(sum[c], 4); for (let x = 0; x < w; x++) if (!hole[x]) best[c][x] = Math.min(best[c][x], s[x] / rows); }
  }
  ['kr', 'kg', 'kb'].forEach((n, c) => { p[n] = Float32Array.from(best[c], v => (Number.isFinite(v) ? v : NaN)); });
  return p;
}

export function smooth(a, sigma) {
  if (sigma < 0.3) return Float64Array.from(a);
  const r = Math.ceil(sigma * 3), k = [], n = a.length, out = new Float64Array(n);
  for (let i = -r; i <= r; i++) k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  for (let x = 0; x < n; x++) {
    let s = 0, w = 0;
    for (let i = -r; i <= r; i++) { const j = x + i; if (j >= 0 && j < n) { s += a[j] * k[i + r]; w += k[i + r]; } }
    out[x] = s / w;
  }
  return out;
}

/* ---------- สเกลความยาวคลื่น ---------- */
/** marks: [{t, nm}] อย่างน้อย 2 จุด; 3 จุดขึ้นไปใช้เส้นโค้งกำลังสอง เพราะเกรตติงกระจายแสงไม่เท่ากันตลอดแถบ */
export function fitScale(marks) {
  const m = [...marks].sort((a, b) => a.t - b.t);
  if (m.length < 2 || m.some((q, i) => i && q.t - m[i - 1].t < 1e-6)) return null;
  const line = fitLine(m.map(q => q.t), m.map(q => q.nm));
  if (Math.abs(line.m) < 1) return null;
  let c = [line.c, line.m, 0], ok = m.every((q, i) => !i || Math.sign(q.nm - m[i - 1].nm) === Math.sign(line.m)), ratio = null, worst = 0;
  if (ok && m.length >= 3) {
    const f = m[0], l = m[m.length - 1], half = (f.nm + l.nm) / 2, mid = m.slice(1, -1).reduce((a, q) => (Math.abs(q.nm - half) < Math.abs(a.nm - half) ? q : a));
    const a = (mid.nm - f.nm) / (mid.t - f.t), z = (l.nm - mid.nm) / (l.t - mid.t);
    ratio = line.m > 0 ? z / a : a / z;                    // แถบกลับด้าน (แดงอยู่ต้นแถบ) สลับสัดส่วนให้เทียบกันได้
    ok = ratio > 0.72 && ratio < 1.14;                     // ช่วงที่เป็นไปได้จริงของเกรตติง 300–1350 เส้น/มม.
    if (ok) { c = polyfit2(m); worst = Math.max(...m.map(q => Math.abs(c[0] + c[1] * q.t + c[2] * q.t * q.t - q.nm))); ok = worst < 4; }
  }
  return { c, ok, ratio, worst, n: m.length, dir: line.m > 0 ? 1 : -1 };
}
function polyfit2(m) {
  // กำลังสองน้อยสุด (ผ่านพอดีเมื่อมี 3 จุด) แก้ระบบ 3x3
  const S = [0, 0, 0, 0, 0], T = [0, 0, 0];
  for (const { t, nm } of m) { let p = 1; for (let i = 0; i < 5; i++) { S[i] += p; if (i < 3) T[i] += p * nm; p *= t; } }
  const A = [[S[0], S[1], S[2], T[0]], [S[1], S[2], S[3], T[1]], [S[2], S[3], S[4], T[2]]];
  for (let i = 0; i < 3; i++) {
    let p = i; for (let j = i + 1; j < 3; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    [A[i], A[p]] = [A[p], A[i]];
    for (let j = 0; j < 3; j++) if (j !== i) { const f = A[j][i] / A[i][i]; for (let k = i; k < 4; k++) A[j][k] -= f * A[i][k]; }
  }
  return [A[0][3] / A[0][0], A[1][3] / A[1][1], A[2][3] / A[2][2]];
}
export const nmAt = (s, t) => s.c[0] + s.c[1] * t + s.c[2] * t * t;
export function tAt(s, nm) {
  const [c0, c1, c2] = s.c;
  if (Math.abs(c2) < 1e-6) return (nm - c0) / c1;
  const D = c1 * c1 - 4 * c2 * (c0 - nm);
  if (D < 0) return NaN;
  const q = Math.sqrt(D), a = (-c1 + q) / (2 * c2), b = (-c1 - q) / (2 * c2);
  return Math.abs(a - 0.5) < Math.abs(b - 0.5) ? a : b;
}
/** ช่วงความยาวคลื่นที่รูปมองเห็นจริง */
export function coverage(s) { const a = nmAt(s, 0), b = nmAt(s, 1); return [Math.min(a, b), Math.max(a, b)]; }

/* เส้นที่รู้ค่าของหลอดตะเกียบ: ปรอท 435.8, เทอร์เบียม 542 + ปรอท 546.1 (มักเบลอรวมเป็นเส้นเดียวที่ราว 544.3), ยูโรเพียม 611.6 และ 631.1 */
export const LINES = { b: 435.8, g: 546.1, r: 611.6, r2: 631.1 };
export const GREEN_PAIR = 544.3;
/** หาเส้นอ้างอิงจากสี → {b,g,r,r2} แต่ละตัวเป็น {t, nm, fwhm(nm)} หรือ null */
export function findMarks(p) {
  const n = p.n, tot = Float64Array.from({ length: n }, (_, i) => p.r[i] + p.g[i] + p.b[i]);
  const wide = Math.max(1, n * 0.006), fine = smooth(tot, Math.max(0.6, n * 0.0012)), make = f => smooth(Float64Array.from({ length: n }, (_, i) => Math.max(0, f(i))), wide);
  const score = { b: make(i => p.b[i] - 1.2 * p.g[i] - 0.3 * p.r[i]), g: make(i => p.g[i] - 0.5 * p.r[i] - 0.5 * p.b[i]), r: make(i => p.r[i] - 1.1 * p.g[i] - p.b[i]) };
  const m = { b: null, g: null, r: null, r2: null };
  for (const k of ['b', 'g', 'r']) {
    let best = 0; for (let i = 1; i < n; i++) if (score[k][i] > score[k][best]) best = i;
    if (score[k][best] > 0.0015) m[k] = refinePeak(fine, best, Math.round(n * 0.014));
  }
  // เส้นจริงต้องแคบ และแคบใกล้เคียงกัน ถ้ากว้างผิดปกติแปลว่าหลอดนี้ไม่มีเส้นนั้น (หรือเป็นแสงขาว)
  const found = Object.values(m).filter(Boolean), min = Math.min(...found.map(q => q.fwhm)), ts = found.map(q => q.t), reach = Math.max(...ts) - Math.min(...ts);
  for (const k of ['b', 'g', 'r']) if (m[k] && (m[k].fwhm > Math.max(min * 2.6, 0.02) || m[k].fwhm > reach * 0.12)) m[k] = null;
  // เหลือเส้นเดียวทำสเกลไม่ได้อยู่แล้ว และมักเป็นยอดสีน้ำเงินของหลอด LED ไม่ใช่เส้นปรอท
  if (['b', 'g', 'r'].filter(k => m[k]).length < 2) return { b: null, g: null, r: null, r2: null };
  for (const k of ['b', 'g', 'r']) if (m[k]) m[k].nm = LINES[k];
  const list = () => Object.values(m).filter(Boolean);
  if (m.g) m.g.nm = GREEN_PAIR;
  let s = fitScale(list()); if (!s) return m;
  const widthNm = q => Math.abs(nmAt(s, q.t + q.fwhm / 2) - nmAt(s, q.t - q.fwhm / 2));
  if (m.g && widthNm(m.g) < 4.2) { m.g.nm = LINES.g; s = fitScale(list()) || s; }          // แยกคู่เส้นเขียวออก: เส้นที่สูงสุดคือปรอท 546.1
  if (s.ok && m.r) {
    // เส้นแดงเสริม 631.1 อยู่ใกล้ 663 กว่า ช่วยให้สเกลฝั่งแดงแม่นขึ้น
    const at = nm => Math.round(tAt(s, nm) * (n - 1)), [a, z] = [at(623), at(639)].sort((x, y) => x - y), red = smooth(p.r, Math.max(0.6, n * 0.0012));
    if (a > 0 && z < n - 1) {
      let k = a; for (let i = a; i <= z; i++) if (red[i] > red[k]) k = i;
      const main = Math.round(m.r.t * (n - 1)), low = (i, j) => { let v = Infinity; for (let q = Math.min(i, j); q <= Math.max(i, j); q++) v = Math.min(v, red[q]); return v; };
      const end = at(645), side = Math.max(low(main, k), low(k, Math.max(0, Math.min(n - 1, end))));
      if (k > a && k < z && red[k] - side > 0.03 * red[main]) {
        const q = refinePeak(red, k, Math.max(1, Math.round((z - a) * 0.12))), t2 = { ...q, nm: LINES.r2 }, s2 = fitScale([...list(), t2]);
        if (s2?.ok && s2.worst < 1.5) { m.r2 = t2; s = s2; }
      }
    }
  }
  for (const q of list()) q.width = widthNm(q);
  return m;
}
/** เลื่อนไปยอดที่ใกล้ที่สุดแล้วหาจุดกึ่งกลางของยอด (ละเอียดกว่า 1 พิกเซล) → {t, fwhm} */
export function refinePeak(a, at, reach) {
  const n = a.length; let i = Math.max(0, Math.min(n - 1, Math.round(at)));
  const lo = Math.max(0, i - reach), hi = Math.min(n - 1, i + reach);
  for (let j = lo; j <= hi; j++) if (a[j] > a[i]) i = j;
  let base = Infinity; for (let j = Math.max(0, i - reach * 2); j <= Math.min(n - 1, i + reach * 2); j++) base = Math.min(base, a[j]);
  const cut = base + (a[i] - base) * 0.5; let l = i, r = i;
  while (l > 0 && a[l - 1] > cut) l--; while (r < n - 1 && a[r + 1] > cut) r++;
  let s = 0, w = 0; for (let j = l; j <= r; j++) { const q = a[j] - cut; s += q * j; w += q; }
  const c = w > 0 ? s / w : i;
  return { t: c / (n - 1), fwhm: (r - l + 1) / (n - 1) };
}
export function snap(p, t) {
  const tot = Float64Array.from({ length: p.n }, (_, i) => p.r[i] + p.g[i] + p.b[i]);
  const a = smooth(tot, Math.max(0.6, p.n * 0.0012)), at = t * (p.n - 1), q = refinePeak(a, at, Math.round(p.n * 0.012));
  const i = Math.round(q.t * (p.n - 1)), j = Math.round(at);
  return a[i] > a[Math.max(0, Math.min(p.n - 1, j))] * 1.02 || Math.abs(i - j) <= 2 ? q.t : t;
}

/* ---------- อ่านค่าแสง ---------- */
const READ = ['r', 'g', 'b', 'r8', 'g8', 'b8', 'kr', 'kg', 'kb'];
export function read(p, s, nm, half = HALF_NM) {
  const a = tAt(s, nm - half) * (p.n - 1), b = tAt(s, nm + half) * (p.n - 1);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  let lo = Math.ceil(Math.min(a, b)), hi = Math.floor(Math.max(a, b)); if (hi < lo) lo = hi = Math.round((a + b) / 2);
  if (lo < 0 || hi > p.n - 1) return null;                  // อยู่นอกภาพ
  const o = { sat: 0 }, k = 1 / (hi - lo + 1); for (const c of READ) o[c] = 0;
  for (let i = lo; i <= hi; i++) { for (const c of READ) o[c] += p[c][i] * k; o.sat = Math.max(o.sat, p.sat[i]); }
  return o;
}
/** ช่องสีที่รับแสงช่วงนั้นได้แรงที่สุด (ที่ 663 nm คือสีแดง) */
export const bestChannel = (v, d) => CH.reduce((a, c) => (v[c] - (d ? d[c] : 0) > v[a] - (d ? d[a] : 0) ? c : a), 'r');

/** ค่าดูดกลืนแสง A = log10((I0 - มืด)/(I - มืด)) */
export function absorbance(I, I0, D = 0) {
  const top = I0 - D, low = I - D, limit = Math.log10(top / FLOOR);
  if (!(top > FLOOR)) return { A: NaN, limit: 0, why: 'dim' };
  if (low <= FLOOR) return { A: NaN, limit, why: 'over' };
  return { A: Math.log10(top / low), limit, why: null };
}

/** ค่า A สูงสุดที่ยังเชื่อถือได้ในกล่องนี้: แสงที่ผ่านสารต้องมากกว่าแสงรบกวนอย่างน้อย 3 เท่า และไม่ต่ำกว่าที่ไฟล์รูปบอกค่าได้ */
export const STRAY = 3;
export const maxA = (top, stray) => Math.log10(Math.max(top, 1e-9) / Math.max(FLOOR, STRAY * (stray || 0)));

/** เส้นค่าดูดกลืนตลอดแถบสี ให้น้ำหนักช่องสีที่ blank สว่างที่สุดในแต่ละช่วง จึงตรงกับค่าที่อ่านในตาราง */
export function absorbanceCurve(S, B, D, s, from = 400, to = 700) {
  const out = [];
  for (let nm = from; nm <= to; nm++) {
    const i0 = read(B, s, nm, 1.5), i = read(S, s, nm, 1.5), d = D ? read(D, s, nm, 1.5) : null;
    if (!i0 || !i) { out.push([nm, NaN]); continue; }
    let T = 0, W = 0, top = 0;
    for (const c of CH) { const z = d ? d[c] : 0, t = i0[c] - z; if (t <= 0) continue; const w = t ** 4; T += w * ((i[c] - z) / t); W += w; top = Math.max(top, t); }
    T /= W || 1;
    out.push([nm, top < 0.004 || i0.sat > 0.02 || T * top < FLOOR ? NaN : -Math.log10(T)]);
  }
  return out;
}
/** จุดสูงสุดของเส้นค่าดูดกลืนในช่วงที่กำหนด (ต้องเป็นยอดจริง ไม่ใช่ขอบช่วง) */
export function peakIn(curve, lo, hi) {
  const v = curve.map(q => (Number.isFinite(q[1]) ? q[1] : -1)), y = smooth(v, 2); let k = -1;
  curve.forEach((q, i) => { if (q[0] >= lo && q[0] <= hi && Number.isFinite(q[1]) && (k < 0 || y[i] > y[k])) k = i; });
  if (k < 0 || curve[k][0] <= lo + 1 || curve[k][0] >= hi - 1 || y[k] < 0.05) return null;
  return curve[k][0];
}

/* ---------- กราฟมาตรฐาน ---------- */
export function fitLine(xs, ys) {
  const n = xs.length; if (n < 2) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n; let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  if (!(sxx > 0)) return null;
  const m = sxy / sxx; return { m, c: my - m * mx, r2: syy > 0 ? (sxy * sxy) / (sxx * syy) : 1, n, min: Math.min(...xs), max: Math.max(...xs) };
}
/** รับเลขที่พิมพ์แบบมีจุลภาคหรือเลขไทยได้; ว่าง = ไม่รู้ค่า (null), พิมพ์ผิด = NaN */
export function parseNum(s) {
  const v = String(s ?? '').trim().replace(/[๐-๙]/g, d => d.charCodeAt(0) - 0x0e50).replace(',', '.');
  if (!v) return null; return /^\d*\.?\d+$|^\d+\.$/.test(v) ? parseFloat(v) : NaN;
}

/** สีเรียงจากม่วงไปแดงตามแถบหรือไม่: บวก = ถูกทิศ, ลบ = กลับหัว, 0 = มืดเกินกว่าจะบอกได้ */
export function orderScore(p) {
  let s = 0, w = 0; for (let i = 0; i < p.n; i++) { s += (i / (p.n - 1) - 0.5) * (p.r[i] - p.b[i]); w += p.r[i] + p.b[i]; }
  return w / p.n < 0.008 ? 0 : s / w;
}

/* ---------- หาแถบสีในรูปเอง ---------- */
const HUE = [[0, 640], [14, 618], [30, 602], [60, 580], [90, 556], [120, 534], [160, 505], [185, 490], [215, 470], [240, 450], [265, 432], [290, 415]];
export function hueToNm(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return NaN;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360;
  if (h > 335) return 645; if (h > 290) return NaN;
  for (let i = 1; i < HUE.length; i++) if (h <= HUE[i][0]) { const [a, x] = HUE[i - 1], [c, y] = HUE[i]; return x + ((h - a) / (c - a)) * (y - x); }
  return NaN;
}
/**
 * data = RGBA ของรูปย่อ w×h → แถบสี {x0,y0,x1,y1,w} เป็นสัดส่วนของรูป (x,w ต่อความกว้าง, y ต่อความสูง) หรือ null
 * หลักการ: สีบอกความยาวคลื่นคร่าว ๆ จึงหาทิศที่สีไล่จากม่วงไปแดง ใช้ได้ทุกแนวการวางมือถือ
 */
export function detectStrip(data, w, h) {
  let P = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2], mx = Math.max(r, g, b), c = mx - Math.min(r, g, b);
    if (mx < 45 || c < 34 || c / mx < 0.42) continue;
    const nm = hueToNm(r, g, b); if (nm) P.push([x, y, nm, c / 255]);
  }
  if (P.length < 60) return null;
  if (P.length > 5000) { const k = P.length / 5000; P = Array.from({ length: 5000 }, (_, i) => P[Math.floor(i * k)]); }
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const span = Math.hypot(w, h), all = P.reduce((a, p) => a + p[3], 0); let best = null;
  for (let it = 0; it < 500; it++) {
    const [p, q, s] = [0, 0, 0].map(() => P[Math.floor(rnd() * P.length)]);
    if (Math.max(p[2], q[2], s[2]) - Math.min(p[2], q[2], s[2]) < 60) continue;
    const pl = plane3(p, q, s); if (!pl) continue;
    const gr = Math.hypot(pl[0], pl[1]); if (gr * span < 200 || 300 / gr < 0.08 * Math.min(w, h)) continue;
    let sc = 0; for (const o of P) if (Math.abs(pl[0] * o[0] + pl[1] * o[1] + pl[2] - o[2]) < 16) sc += o[3];
    if (!best || sc > best.sc) best = { sc, pl };
  }
  if (!best || best.sc < all * 0.3) return null;
  let pl = best.pl, I = P, dx = 0, dy = 0, g = 1, lo = 0, hi = 0;
  const near = (o, tol) => Math.abs(pl[0] * o[0] + pl[1] * o[1] + pl[2] - o[2]) < tol, along = () => { g = Math.hypot(pl[0], pl[1]); dx = pl[0] / g; dy = pl[1] / g; }, vOf = o => -dy * o[0] + dx * o[1];
  for (let k = 0; k < 4; k++) {
    along(); [lo, hi] = mainBand(P.filter(o => near(o, 30)), vOf);
    I = P.filter(o => { const v = vOf(o); return v >= lo && v <= hi && near(o, k ? 20 : 34); });
    const q = I.length > 30 && planeLSQ(I); if (!q) break; pl = q;
  }
  along();
  const V = I.map(o => [vOf(o), o[3]]).sort((a, b) => a[0] - b[0]), tot = V.reduce((a, v) => a + v[1], 0);
  const qt = f => { let s = 0; for (const v of V) { s += v[1]; if (s >= f * tot) return v[0]; } return V[V.length - 1][0]; };
  const a = qt(0.08), z = qt(0.92), mid = (a + z) / 2, thick = Math.max(3, (z - a) * 0.62);
  // เส้นผ่านกลางแถบ: จุด P0 + u·d ที่ความยาวคลื่น = pl·P
  const px = -dy * mid, py = dx * mid, nm0 = pl[0] * px + pl[1] * py + pl[2];
  const seg = clip(px + dx * ((330 - nm0) / g), py + dy * ((330 - nm0) / g), px + dx * ((790 - nm0) / g), py + dy * ((790 - nm0) / g), w, h);
  if (!seg) return null;
  return { x0: seg[0] / w, y0: seg[1] / h, x1: seg[2] / w, y1: seg[3] / h, w: thick / w };
}
/** ช่วงของแถบที่เด่นที่สุดในแนวตั้งฉาก (ถ้ามีเงาสะท้อนอีกแถบจะถูกตัดทิ้ง) */
function mainBand(P, vOf) {
  const v = P.map(vOf), lo = Math.min(...v), n = Math.max(1, Math.ceil((Math.max(...v) - lo) / 2) + 1), raw = new Float64Array(n);
  P.forEach((o, i) => { raw[Math.floor((v[i] - lo) / 2)] += o[3]; });
  const h = smooth(raw, 1.5); let k = 0; for (let i = 1; i < n; i++) if (h[i] > h[k]) k = i;
  let a = k, b = k; while (a > 0 && h[a - 1] > h[k] * 0.22) a--; while (b < n - 1 && h[b + 1] > h[k] * 0.22) b++;
  return [lo + a * 2 - 2, lo + (b + 1) * 2 + 2];
}
function plane3(p, q, s) {
  const a = q[0] - p[0], b = q[1] - p[1], c = s[0] - p[0], d = s[1] - p[1], D = a * d - b * c; if (Math.abs(D) < 20) return null;
  const e = q[2] - p[2], f = s[2] - p[2], A = (e * d - b * f) / D, B = (a * f - e * c) / D; return [A, B, p[2] - A * p[0] - B * p[1]];
}
function planeLSQ(P) {
  let W = 0, mx = 0, my = 0, mz = 0; for (const [x, y, z, w] of P) { W += w; mx += w * x; my += w * y; mz += w * z; } if (!W) return null; mx /= W; my /= W; mz /= W;
  let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0; for (const [x, y, z, w] of P) { const a = x - mx, b = y - my, c = z - mz; xx += w * a * a; xy += w * a * b; yy += w * b * b; xz += w * a * c; yz += w * b * c; }
  const D = xx * yy - xy * xy; if (Math.abs(D) < 1e-6) return null; const A = (xz * yy - yz * xy) / D, B = (yz * xx - xz * xy) / D; return [A, B, mz - A * mx - B * my];
}
/** ตัดเส้นให้อยู่ในกรอบ 0..w × 0..h */
export function clip(x0, y0, x1, y1, w, h) {
  let a = 0, b = 1; const dx = x1 - x0, dy = y1 - y0;
  for (const [p, q] of [[-dx, x0 - 1], [dx, w - 1 - x0], [-dy, y0 - 1], [dy, h - 1 - y0]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return null; continue; }
    const r = q / p; if (p < 0) { if (r > b) return null; a = Math.max(a, r); } else { if (r < a) return null; b = Math.min(b, r); }
  }
  return [x0 + a * dx, y0 + a * dy, x0 + b * dx, y0 + b * dy];
}

/* ---------- EXIF: ค่ากล้องที่ใช้ถ่าย ---------- */
/** buf = ArrayBuffer ของไฟล์ → {w,h,orient,iso,shutter,fnum,wbAuto,has} (อ่านเท่าที่มี ไม่ผูกกับยี่ห้อ) */
export function readExif(buf) {
  const v = new DataView(buf), o = { has: false, orient: 1 };
  if (v.byteLength < 12 || v.getUint16(0) !== 0xffd8) return o;
  let p = 2;
  while (p + 9 < v.byteLength) {
    if (v.getUint8(p) !== 0xff) { p++; continue; }
    const m = v.getUint8(p + 1); if (m === 0xff) { p++; continue; } if (m === 0xda || m === 0xd9) break; if ((m >= 0xd0 && m <= 0xd8) || m === 1) { p += 2; continue; }
    const len = v.getUint16(p + 2); if (len < 2) break;
    if (m === 0xe1 && p + 10 < v.byteLength && v.getUint32(p + 4) === 0x45786966) { try { tiff(v, p + 10, Math.min(v.byteLength, p + 2 + len), o); } catch { /* EXIF เสีย ข้ามไป */ } }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { o.h = v.getUint16(p + 5); o.w = v.getUint16(p + 7); break; }
    p += 2 + len;
  }
  return o;
}
function tiff(v, base, end, o) {
  const le = v.getUint16(base) === 0x4949, u16 = q => v.getUint16(q, le), u32 = q => v.getUint32(q, le);
  const dir = (at, f) => { if (at + 2 > end) return; const n = u16(at); for (let i = 0; i < n; i++) { const e = at + 2 + i * 12; if (e + 12 > end) return; f(u16(e), u16(e + 2), u32(e + 4), e + 8); } };
  const num = (type, at) => { if (type === 3) return u16(at); if (type === 4) return u32(at); if (type === 5 || type === 10) { const q = base + u32(at), d = u32(q + 4); return d ? u32(q) / d : 0; } if (type === 11) return v.getFloat32(at, le); if (type === 12) return v.getFloat64(base + u32(at), le); return NaN; };
  let sub = 0;
  dir(base + u32(base + 4), (tag, type, _, at) => { if (tag === 0x0112) o.orient = u16(at) || 1; if (tag === 0x8769) sub = u32(at); });
  if (!sub) return;
  dir(base + sub, (tag, type, _, at) => {
    if (tag === 0x829a) o.shutter = num(type, at); if (tag === 0x829d) o.fnum = num(type, at); if (tag === 0x8827) o.iso = num(type, at); if (tag === 0xa403) o.wbAuto = u16(at) === 0;
    if (tag === 0x9003 && type === 2) { let s = ''; const q = base + u32(at); for (let i = 0; i < 19 && q + i < end; i++) s += String.fromCharCode(v.getUint8(q + i)); if (/^\d{4}:\d\d:\d\d \d\d:\d\d/.test(s)) o.time = s; }
  });
  o.has = o.shutter > 0 || o.iso > 0;
}
export const secs = s => (s >= 0.4 ? `${+s.toFixed(1)} วินาที` : `1/${Math.round(1 / s)} วินาที`);
/** ค่ากล้องที่ต่างจากรูปอ้างอิง → ข้อความ เช่น "ISO 100 กับ 200" */
export function exifDiff(a, ref) {
  if (!a?.has || !ref?.has) return []; const d = [];
  if (a.iso && ref.iso && a.iso !== ref.iso) d.push(`ISO ${a.iso} (blank ใช้ ${ref.iso})`);
  if (a.shutter && ref.shutter && Math.abs(Math.log(a.shutter / ref.shutter)) > 0.03) d.push(`ชัตเตอร์ ${secs(a.shutter)} (blank ใช้ ${secs(ref.shutter)})`);
  if (a.fnum && ref.fnum && Math.abs(a.fnum - ref.fnum) > 0.05) d.push(`รูรับแสง f/${a.fnum} (blank ใช้ f/${ref.fnum})`);
  return d;
}
const TURN = { 1: 0, 6: 1, 3: 2, 8: 3 };
/** ต้องหมุนรูปที่เบราว์เซอร์แสดงอีกกี่ครั้ง (ครั้งละ 90° ตามเข็ม) ให้อยู่แนวเดียวกับรูปอ้างอิง */
export const turnsTo = (orient, refOrient) => (((TURN[refOrient] ?? 0) - (TURN[orient] ?? 0)) % 4 + 4) % 4;
