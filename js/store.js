// เก็บงานไว้ในเครื่อง (IndexedDB) เพราะมือถือมักปิดหน้าเว็บทิ้งตอนสลับไปแอปกล้อง — กลับมาแล้วต้องทำต่อได้
// photos = ข้อมูลของรูปกับค่าแสงที่อ่านแล้ว, files = ไฟล์รูปต้นฉบับ (แยกไว้ จะได้ไม่ต้องโหลดทุกไฟล์เข้าหน่วยความจำ)
const NAME = 'spectro', PHOTOS = 'photos', FILES = 'files', KV = 'kv';
let db = null, mem = null, opening = null;                    // mem = ใช้แทนเมื่อเบราว์เซอร์ไม่ให้เก็บ (โหมดส่วนตัวบางแบบ)

function open() {
  if (db || mem) return Promise.resolve();
  return (opening ||= new Promise(done => {
    const fail = () => { mem = { [PHOTOS]: new Map(), [FILES]: new Map(), [KV]: new Map() }; done(); };
    try {
      const q = indexedDB.open(NAME, 1);
      q.onupgradeneeded = () => { q.result.createObjectStore(PHOTOS, { keyPath: 'id' }); q.result.createObjectStore(FILES); q.result.createObjectStore(KV); };
      q.onsuccess = () => { db = q.result; db.onversionchange = () => { db.close(); db = null; }; db.onclose = () => { db = null; }; done(); };
      q.onerror = fail; q.onblocked = fail;
    } catch { fail(); }
  }).finally(() => { opening = null; }));
}
async function run(store, mode, fn, again = true) {
  await open();
  if (mem) return fn(null, mem[store]);
  try {
    return await new Promise((ok, bad) => { const t = db.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => bad(t.error || new Error('abort')); });
  } catch (e) {
    if (!again || e?.name === 'QuotaExceededError') throw e;  // เต็มแล้วลองซ้ำไม่ช่วย
    try { db?.close(); } catch { /* ปิดไปแล้ว */ }            // iPhone ตัดการเชื่อมต่อเมื่อหน้าอยู่เบื้องหลังนาน เปิดใหม่แล้วลองอีกครั้ง
    db = null; return run(store, mode, fn, false);
  }
}
const put = (store, v, key) => run(store, 'readwrite', (s, m) => (s ? (key === undefined ? s.put(v) : s.put(v, key)) : void m.set(key ?? v.id, v)));
const get = (store, key) => run(store, 'readonly', (s, m) => (s ? s.get(key) : { result: m.get(key) })).then(v => (mem ? v?.result : v));
const del = (store, key) => run(store, 'readwrite', (s, m) => (s ? s.delete(key) : void m.delete(key)));

export const persistent = async () => { await open(); return !mem; };
export const putPhoto = p => put(PHOTOS, p);
export const putFile = (id, buf) => put(FILES, buf, id);
export const getFile = id => get(FILES, id);
export const delPhoto = async id => { await del(PHOTOS, id); await del(FILES, id); };
export const allPhotos = () => run(PHOTOS, 'readonly', (s, m) => (s ? s.getAll() : [...m.values()]));
export const putState = v => put(KV, v, 'state');
export const getState = () => get(KV, 'state');
export async function clearAll() { for (const n of [PHOTOS, FILES, KV]) await run(n, 'readwrite', (s, m) => (s ? s.clear() : void m.clear())); }
