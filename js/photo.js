// เปิดไฟล์รูป → ตัดเฉพาะแถบสี → ค่าแสงต่อตำแหน่ง (ทุกอย่างทำในเครื่อง ไม่มีการส่งรูปออก)
import { profileFromRGBA, surround, detectStrip, findMarks, fitScale, tAt, clip, LIN } from './core.js?v=2';

const canvases = {};
function surface(name, w, h) {
  const c = canvases[name] || (canvases[name] = document.createElement('canvas'));
  c.width = w; c.height = h;                                   // ตั้งขนาดใหม่ = ล้างภาพและ transform เดิม
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  return [c, x];
}

const MAX_PIXELS = 16e6;                                       // รูป 50–200 ล้านพิกเซลย่อลงก่อน ไม่งั้นมือถือหน่วยความจำไม่พอ
/** size = {w, h} ของไฟล์ (จาก EXIF/หัวไฟล์) ใช้ตัดสินใจว่าต้องย่อไหม */
export async function decode(blob, size) {
  if (globalThis.createImageBitmap) {
    const big = size?.w * size?.h > MAX_PIXELS, small = big ? { resizeWidth: Math.round(Math.min(size.w, size.h) * Math.sqrt(MAX_PIXELS / (size.w * size.h))), resizeQuality: 'medium' } : {};
    // ใช้ค่าสีตามไฟล์ตรง ๆ ไม่ให้เบราว์เซอร์ปรับตามโปรไฟล์สี
    try { return await createImageBitmap(blob, { colorSpaceConversion: 'none', imageOrientation: 'from-image', ...small }); } catch { /* ลองวิธีถัดไป */ }
    try { return await createImageBitmap(blob); } catch { /* ลองวิธีถัดไป */ }
  }
  const url = URL.createObjectURL(blob);
  try { const im = new Image(); im.src = url; await im.decode(); return im; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
export const sizeOf = b => [b.naturalWidth || b.width, b.naturalHeight || b.height];
export const release = b => b.close?.();

/** วาดรูปที่หมุนเพิ่ม turns ครั้ง (ครั้งละ 90° ตามเข็ม) ลงในกรอบของรูปอ้างอิง */
function drawTurned(x, b, turns) {
  const [w, h] = sizeOf(b);
  if (turns === 1) { x.translate(h, 0); x.rotate(Math.PI / 2); }
  if (turns === 2) { x.translate(w, h); x.rotate(Math.PI); }
  if (turns === 3) { x.translate(0, w); x.rotate(-Math.PI / 2); }
  x.drawImage(b, 0, 0);
}
export const turnedSize = (b, turns) => { const [w, h] = sizeOf(b); return turns % 2 ? [h, w] : [w, h]; };

/** ตัดแถบสีให้นอนตรงแล้วรวมเป็นเส้นเดียว; strip เป็นสัดส่วนของรูปอ้างอิง */
export function extract(b, strip, turns = 0) {
  const [W, H] = turnedSize(b, turns);
  const x0 = strip.x0 * W, y0 = strip.y0 * H, dx = strip.x1 * W - x0, dy = strip.y1 * H - y0, L = Math.max(8, Math.hypot(dx, dy)), T = Math.max(3, strip.w * W);
  const n = Math.max(64, Math.min(2400, Math.round(L > 2000 ? L / 2 : L))), k = n / L, t = Math.max(4, Math.min(700, Math.round(T * k))), pad = Math.round(t * 1.2), near = Math.round(t * 0.6), h = t + 2 * pad;
  const [, x] = surface('strip', n, h);
  x.translate(0, h / 2); x.scale(k, k); x.rotate(-Math.atan2(dy, dx)); x.translate(-x0, -y0);
  drawTurned(x, b, turns);
  const d = x.getImageData(0, 0, n, h).data, p = surround(profileFromRGBA(d, n, h, pad, pad + t), d, n, h, Math.round(pad * 0.55));
  // แถบสียังอยู่ตรงกลางเหมือนรูปอ้างอิงไหม: เทียบความสว่างกลางกรอบกับตำแหน่งที่สว่างที่สุดใกล้ ๆ
  const row = new Float64Array(h);
  for (let y = 0; y < h; y++) { let s = 0; for (let i = y * n * 4, e = i + n * 4; i < e; i += 16) s += LIN[d[i]] + LIN[d[i + 1]] + LIN[d[i + 2]]; row[y] = s / (n / 4); }
  let sum = 0; for (let y = pad - near; y < pad - near + t; y++) sum += row[y];
  let top = sum, mid = sum;
  for (let o = pad - near + 1; o <= pad + near; o++) { sum += row[o + t - 1] - row[o - 1]; if (o === pad) mid = sum; if (sum > top) top = sum; }
  p.align = top / t < 0.01 ? 1 : mid / top;
  p.w = W; p.h = H;
  return p;
}

/** หาแถบสีและเส้นอ้างอิงในรูปหลอดตะเกียบ → {strip, marks:{b,g,r,r2}} หรือ strip = null */
export function autoSetup(b) {
  const [W, H] = sizeOf(b), k = Math.min(1, 560 / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k);
  const [, x] = surface('find', w, h); x.drawImage(b, 0, 0, w, h);
  let strip = detectStrip(x.getImageData(0, 0, w, h).data, w, h);
  if (!strip) return { strip: null, marks: {} };
  let marks = findMarks(extract(b, strip));
  const s = fitScale(Object.values(marks).filter(Boolean));
  if (s?.ok) {                                                 // รู้สเกลแล้ว ย่อเส้นให้พอดีช่วงที่ตามองเห็น
    const at = t => [strip.x0 + (strip.x1 - strip.x0) * t, strip.y0 + (strip.y1 - strip.y0) * t], [a, c] = [at(tAt(s, 392)), at(tAt(s, 712))];
    const q = clip(a[0] * W, a[1] * H, c[0] * W, c[1] * H, W, H);
    if (q) { strip = { x0: q[0] / W, y0: q[1] / H, x1: q[2] / W, y1: q[3] / H, w: strip.w }; marks = findMarks(extract(b, strip)); }
  }
  return { strip, marks };
}

/** รูปย่อของรูปหลอดตะเกียบสำหรับแสดงบนจอ */
export function preview(b, max = 1500) {
  const [W, H] = sizeOf(b), k = Math.min(1, max / Math.max(W, H)), c = document.createElement('canvas');
  c.width = Math.round(W * k); c.height = Math.round(H * k);
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height);
  return c;
}
