// กราฟทั้งหมดเป็น SVG ที่เขียนค่าสีลงในตัว จึงบันทึกเป็นรูปได้ตรงกับที่เห็น
export const INK = '#17332a', INK2 = '#566b62', RULE = '#d4ded7', LEAF = '#1a7a48', READ = '#cf1f3a', BLUE = '#257de0', SHEET = '#ffffff', MIST = '#a3b5ab';
const FONT = "'Bai Jamjuree','Noto Sans Thai','Leelawadee UI',Thonburi,sans-serif";
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const r1 = v => Math.round(v * 10) / 10;

export function ticks(lo, hi, n = 5) {
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p, s = (f < 1.5 ? 1 : f < 3.2 ? 2 : f < 7 ? 5 : 10) * p, out = [];
  for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-9; v += s) out.push(+v.toFixed(10));
  return out;
}
/** สีโดยประมาณของแต่ละความยาวคลื่น */
export function nmColor(w) {
  let r = 0, g = 0, b = 0;
  if (w < 440) { r = (440 - w) / 60; b = 1; } else if (w < 490) { g = (w - 440) / 50; b = 1; } else if (w < 510) { g = 1; b = (510 - w) / 20; }
  else if (w < 580) { r = (w - 510) / 70; g = 1; } else if (w < 645) { r = 1; g = (645 - w) / 65; } else r = 1;
  const k = w < 420 ? 0.35 + 0.65 * Math.max(0, w - 380) / 40 : w > 690 ? 0.4 + 0.6 * Math.max(0, 760 - w) / 70 : 1;
  return [r, g, b].map(v => Math.round(255 * (Math.max(0, v) * k) ** 0.8));
}
export const css = c => `rgb(${c.map(Math.round).join(',')})`;
/** สีจากรูปจริง เร่งให้สว่างพอมองเห็นบนพื้นขาว */
function vivid(c) { const m = Math.max(...c); return m < 14 ? [120, 130, 126] : c.map(v => (v / m) * Math.max(m, 205)); }

const text = (x, y, s, o = {}) => `<text x="${r1(x)}" y="${r1(y)}" font-size="${o.size || 13}" fill="${o.fill || INK2}" text-anchor="${o.a || 'start'}"${o.w ? ` font-weight="${o.w}"` : ''}>${esc(s)}</text>`;
const line = (x1, y1, x2, y2, c, w = 1, extra = '') => `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${c}" stroke-width="${w}"${extra}/>`;
const wrap = (w, h, label, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}" font-family="${esc(FONT)}">${body}</svg>`;

function frame(w, h, o) {
  const m = { l: 46, r: 16, t: 30, b: 42, ...o.m }, iw = w - m.l - m.r, ih = h - m.t - m.b;
  const X = v => m.l + ((v - o.x[0]) / (o.x[1] - o.x[0])) * iw, Y = v => m.t + ih - ((v - o.y[0]) / (o.y[1] - o.y[0])) * ih;
  let s = '';
  for (const v of o.yt) s += line(m.l, Y(v), w - m.r, Y(v), RULE) + text(m.l - 8, Y(v) + 4.5, o.yf ? o.yf(v) : v, { a: 'end' });
  s += line(m.l, m.t + ih, w - m.r, m.t + ih, MIST);
  for (const [v, l] of o.xt) s += line(X(v), m.t + ih, X(v), m.t + ih + 4, MIST) + text(X(v), m.t + ih + 19, l, { a: 'middle' });
  s += text(4, 16, o.yl, { fill: INK2 }) + text(w - m.r, h - 5, o.xl, { a: 'end' });
  return { m, iw, ih, X, Y, s, w, h };
}
/** เส้นที่เว้นช่วงเมื่อค่าใช้ไม่ได้ */
function path(pts, X, Y) {
  let d = '', pen = false;
  for (const [x, y] of pts) { if (!Number.isFinite(y)) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${r1(X(x))} ${r1(Y(y))}`; pen = true; }
  return d;
}
function area(pts, X, Y) {
  const ok = pts.filter(p => Number.isFinite(p[1])); if (ok.length < 2) return '';
  return `M${r1(X(ok[0][0]))} ${r1(Y(0))}` + ok.map(p => `L${r1(X(p[0]))} ${r1(Y(p[1]))}`).join('') + `L${r1(X(ok[ok.length - 1][0]))} ${r1(Y(0))}Z`;
}
function gradient(id, stops) { return `<defs><linearGradient id="${id}" x1="0" x2="1" y1="0" y2="0">${stops.map(([o, c]) => `<stop offset="${(o * 100).toFixed(1)}%" stop-color="${css(c)}"/>`).join('')}</linearGradient></defs>`; }

/* 1) ความสว่างตามแนวแถบสี พร้อมเครื่องหมายเส้นอ้างอิงที่ลากได้ */
export function profile(w, h, { p, marks, xt }) {
  const f = frame(w, h, { x: [0, 1], y: [0, 260], yt: [0, 50, 100, 150, 200, 250], xt, yl: 'ความสว่างในรูป (0–255)', xl: xt.length ? 'ความยาวคลื่น (nm)' : 'ตำแหน่งตามแนวแถบสี', m: { t: 58 } });
  const step = Math.max(1, Math.floor(p.n / 500)), pts = []; for (let i = 0; i < p.n; i += step) pts.push([i / (p.n - 1), p.v8[i]]);
  const st = []; for (let i = 0; i <= 90; i++) { const j = Math.round((i / 90) * (p.n - 1)) * 3; st.push([i / 90, vivid([p.rgb[j], p.rgb[j + 1], p.rgb[j + 2]])]); }
  let s = gradient('gp', st) + f.s + `<path d="${area(pts, f.X, f.Y)}" fill="url(#gp)" opacity=".85"/><path d="${path(pts, f.X, f.Y)}" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`;
  let last = -99, row = 0;
  for (const m of [...marks].sort((a, b) => a.t - b.t)) {
    const x = f.X(m.t); row = x - last < 46 ? 1 - row : 0; last = x;
    const ty = row ? 52 : 36;
    s += `<g class="mark" data-k="${m.k}" tabindex="0" role="slider" aria-label="เส้น ${m.nm} nm" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(m.t * 100)}">${line(x, ty + 5, x, f.m.t + f.ih, INK, 1.5)}<rect x="${r1(x - 21)}" y="${ty - 14}" width="42" height="20" rx="4" fill="${INK}"/>${text(x, ty, String(m.nm), { a: 'middle', fill: SHEET, w: 500 })}<rect x="${r1(x - 20)}" y="20" width="40" height="${h - 20 - f.m.b}" fill="transparent"/></g>`;
  }
  return { svg: wrap(w, h, `ความสว่างตามแนวแถบสี มีเครื่องหมาย ${marks.length} เส้น`, s), f };
}

/* 2) ความเข้มแสงต่อความยาวคลื่น */
export function spectrum(w, h, { pts, colors, range, nm, value, name }) {
  const top = Math.max(1, ...pts.map(q => (Number.isFinite(q[1]) ? q[1] : 0))) * 1.12, f = frame(w, h, { x: range, y: [0, top], yt: ticks(0, top, 4), xt: ticks(range[0], range[1], w < 420 ? 6 : 8).map(v => [v, v]), yl: 'ความเข้มแสง (% ของค่าสูงสุดที่กล้องรับได้)', xl: 'ความยาวคลื่น (nm)' });
  const s = gradient('gs', colors.map(([x, c]) => [(x - range[0]) / (range[1] - range[0]), vivid(c)])) + f.s
    + `<path d="${area(pts, f.X, f.Y)}" fill="url(#gs)" opacity=".85"/><path d="${path(pts, f.X, f.Y)}" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` + needle(f, nm, Number.isFinite(value) ? value : null);
  return { svg: wrap(w, h, `สเปกตรัมของ ${name}${Number.isFinite(value) ? ` ความเข้มแสงที่ ${nm} nm คือ ${value.toFixed(2)} เปอร์เซ็นต์` : ''}`, s), f };
}
function needle(f, nm, y) {
  const x = f.X(nm); if (x < f.m.l - 1 || x > f.w - f.m.r + 1) return '';
  const right = x > f.w - 90;
  return line(x, f.m.t - 4, x, f.m.t + f.ih, READ, 1.5) + text(x + (right ? -6 : 6), f.m.t + 8, `${nm} nm`, { a: right ? 'end' : 'start', fill: INK, w: 600 }) + (y === null ? '' : `<circle cx="${r1(x)}" cy="${r1(f.Y(y))}" r="5" fill="${READ}" stroke="${SHEET}" stroke-width="2"/>`);
}

/* 3) ค่าดูดกลืนตลอดแถบสี: เน้นตัวอย่างที่เลือก ตัวอื่นเป็นฉากหลัง */
export function absorb(w, h, { curves, sel, nm, value, range }) {
  let top = 0.5; for (const c of curves) for (const q of c.pts) if (Number.isFinite(q[1]) && q[1] > top) top = q[1];
  top = Math.min(3, top * 1.1);
  const f = frame(w, h, { x: range, y: [0, top], yt: ticks(0, top, 4), xt: ticks(range[0], range[1], w < 420 ? 6 : 8).map(v => [v, v]), yl: 'ค่าดูดกลืนแสง (A)', xl: 'ความยาวคลื่น (nm)' });
  const cut = q => [q[0], Number.isFinite(q[1]) ? Math.max(0, Math.min(top, q[1])) : NaN], main = curves.find(c => c.id === sel);
  let s = f.s; for (const c of curves) if (c !== main) s += `<path d="${path(c.pts.map(cut), f.X, f.Y)}" fill="none" stroke="${MIST}" stroke-width="1.5" stroke-linejoin="round"/>`;
  if (main) s += `<path d="${path(main.pts.map(cut), f.X, f.Y)}" fill="none" stroke="${LEAF}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  s += needle(f, nm, Number.isFinite(value) ? Math.max(0, Math.min(top, value)) : null);
  return { svg: wrap(w, h, main ? `ค่าดูดกลืนแสงตลอดแถบสีของ ${main.name}` : 'ค่าดูดกลืนแสงตลอดแถบสี', s), f };
}

/* 4) กราฟมาตรฐาน */
export function calibration(w, h, { std, unk, fit, unit, eq, note }) {
  const xs = [...std, ...unk].map(q => q.x), ys = [...std, ...unk].map(q => q.y), hx = Math.max(...xs, 0) * 1.1 || 1, hy = Math.max(...ys, 0.1) * 1.18, ly = Math.min(0, ...ys, fit ? fit.c : 0) * 1.1;
  const f = frame(w, h, { x: [0, hx], y: [ly, hy], yt: ticks(ly, hy, 5), xt: ticks(0, hx, w < 420 ? 5 : 7).map(v => [v, v]), yl: 'ค่าดูดกลืนแสง (A)', xl: `ความเข้มข้น${unit ? ` (${unit})` : ''}`, m: { t: 34 } });
  let s = f.s;
  if (fit) {
    const y = x => fit.m * x + fit.c, seg = (a, b, more) => (b > a ? line(f.X(a), f.Y(y(a)), f.X(b), f.Y(y(b)), INK, 2, more) : '');
    s += seg(fit.min, fit.max, ' stroke-linecap="round"') + seg(0, fit.min, ` stroke-dasharray="3 5" opacity=".6"`) + seg(fit.max, hx, ` stroke-dasharray="3 5" opacity=".6"`);
  }
  for (const q of unk) s += line(f.X(q.x), f.Y(q.y) + 7, f.X(q.x), f.m.t + f.ih, BLUE, 1.5);
  for (const q of std) s += `<circle cx="${r1(f.X(q.x))}" cy="${r1(f.Y(q.y))}" r="5.5" fill="${LEAF}" stroke="${SHEET}" stroke-width="2"/>`;
  for (const q of unk) { const x = f.X(q.x), y = f.Y(q.y); s += `<path d="M${r1(x)} ${r1(y - 8)}L${r1(x + 8)} ${r1(y)}L${r1(x)} ${r1(y + 8)}L${r1(x - 8)} ${r1(y)}Z" fill="${BLUE}" stroke="${SHEET}" stroke-width="2"/>`; }
  if (eq) s += text(f.m.l + 10, f.m.t + 16, eq[0], { fill: INK, size: 16, w: 600 }) + (eq[1] ? text(f.m.l + 10, f.m.t + 37, eq[1], { fill: INK, size: 15 }) : '');
  // คำอธิบายสัญลักษณ์อยู่มุมล่างขวาในกรอบ ซึ่งเส้นกราฟไม่ผ่าน
  const lx = w - f.m.r - 8, y0 = f.m.t + f.ih - 12;
  if (unk.length) s += text(lx, y0, 'หาค่าจากเส้น', { a: 'end', fill: INK }) + `<path d="M${lx - 92} ${y0 - 11}l6.5 6.5l-6.5 6.5l-6.5 -6.5Z" fill="${BLUE}"/>`;
  s += text(lx, y0 - (unk.length ? 21 : 0), 'รู้ความเข้มข้น', { a: 'end', fill: INK }) + `<circle cx="${lx - 92}" cy="${y0 - (unk.length ? 21 : 0) - 4.5}" r="5" fill="${LEAF}"/>`;
  if (note) s += text(w - f.m.r, 16, note, { a: 'end', fill: INK2, w: 500 });
  return { svg: wrap(w, h, `กราฟมาตรฐาน ${eq ? eq.filter(Boolean).join(' ') : ''}`, s), f };
}

/** แตะหรือชี้บนกราฟเพื่ออ่านค่า; pick(x, y) คืน {x, y, rows:[[ค่า, คำอธิบาย]]} หรือ null */
export function hover(fig, pick) {
  const tip = fig.querySelector('.tip'), hair = fig.querySelector('.hair');
  const hide = () => { tip.hidden = hair.hidden = true; };
  const show = e => {
    if (e.target.closest?.('.mark') || fig.dataset.drag) return hide();
    const b = fig.getBoundingClientRect(), q = pick(e.clientX - b.left, e.clientY - b.top); if (!q) return hide();
    tip.replaceChildren(...q.rows.map(([v, l]) => { const d = document.createElement('div'), s = document.createElement('strong'); s.textContent = v; d.append(s, ' ', l); return d; }));
    tip.hidden = false; hair.hidden = !q.line; hair.style.left = `${q.x}px`;
    const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = `${Math.max(4, Math.min(b.width - w - 4, q.x - w / 2))}px`; tip.style.top = `${Math.max(0, q.y - h - 16)}px`;
  };
  fig.onpointermove = e => { if (e.pointerType === 'mouse') show(e); }; fig.onpointerdown = show; fig.onpointerleave = e => { if (e.pointerType === 'mouse') hide(); };
  hide();
}
