// T-355: vendor đã lưu đi theo tài khoản. Hàng chờ thay đổi trên máy, gửi lên từng thay đổi theo thứ tự bấm.
// Mọi khoá có tiền tố th_ nên đăng xuất xoá cùng dữ liệu tài khoản (inv-004).
import { api, peekGuestToken } from './api.js';
import { looseId } from './uuid.js';
import { allSaved, forgetSaved } from './vendorMemory.js';

const TIMEOUT_MS = 9000; // H5: chưa có trả lời sau 10 giây thì báo
const BATCH = 500; // máy chủ nhận tối đa 2000 thay đổi một lần
const LIST = 'th_vendors_';
const GUEST = 'th_vsync_guest_';
const opsKey = (c) => `th_vsync_ops_${c}`;
const failKey = (c) => `th_vsync_fail_${c}`;
const doneKey = (c) => `th_vsync_done_${c}`;

// Chỉ dùng khi không ghi được xuống máy (trình duyệt chặn lưu trữ, hết chỗ).
const mem = new Map();
function read(k, fallback) {
  if (mem.has(k)) return mem.get(k);
  try {
    const raw = localStorage.getItem(k);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function write(k, v) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
    mem.delete(k);
  } catch {
    if (v === null) mem.delete(k);
    else mem.set(k, v);
  }
}

let state = { unsent: false, unread: false };
const listeners = new Set();
const set = (patch) => {
  const next = { ...state, ...patch };
  if (next.unsent === state.unsent && next.unread === state.unread) return;
  state = next;
  listeners.forEach((f) => f());
};
export const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const getState = () => state;

let couple = null; // hồ sơ app đang hiện (chỉ khi đã đăng nhập)
let handlers = {};
const started = new Set(); // hồ sơ được xếp thay đổi ở trang này
let signedOut = false;
let epoch = 0; // tăng khi đăng xuất: yêu cầu đang bay không được ghi lại gì lên máy
let version = 0; // tăng khi hàng chờ đổi: bản đọc bắt đầu trước đó là bản cũ
let running = null; // { couple, done }
let holding = null; // đang đưa danh sách trên máy lên: chưa gửi gì, để phần cũ đi trước thay đổi mới bấm
let mine = null; // hồ sơ thuộc tài khoản, theo lần đọc /api/me gần nhất
const guests = new Set();

export const pending = (c) => read(opsKey(c), []);

const within = (promise, ms) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('timeout')), ms);
  promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
});

async function drain(c, at) {
  for (;;) {
    const ops = pending(c).slice(0, BATCH);
    if (!ops.length) {
      write(failKey(c), null);
      if (couple === c) set({ unsent: false });
      return true;
    }
    let res;
    try {
      res = await within(api.saveVendorOps(c, ops), TIMEOUT_MS);
    } catch {
      if (at !== epoch) return false;
      write(failKey(c), 1);
      if (couple === c) set({ unsent: true });
      return false;
    }
    if (at !== epoch) return false;
    const sent = new Set(ops.map((o) => o.opId));
    const rest = pending(c).filter((o) => !sent.has(o.opId)); // tab khác có thể vừa xếp thêm
    write(opsKey(c), rest.length ? rest : null);
    version += 1;
    if (res?.budgetChanged && couple === c) handlers.budgetChanged?.();
  }
}

export function flush() {
  if (holding) return holding.then(flush);
  if (!couple || signedOut) return Promise.resolve(true);
  if (running && running.couple === couple) return running.done;
  const run = { couple };
  run.done = drain(couple, epoch).finally(() => { if (running === run) running = null; });
  running = run;
  return run.done;
}

export function push(c, op) {
  if (signedOut || !started.has(c)) return;
  version += 1;
  write(opsKey(c), [...pending(c), { ...op, opId: op.opId || looseId() }]);
  setTimeout(flush, 0);
}

// Thay đổi còn chờ, để đi cùng lần ghi bảng ngân sách (cùng thứ tự, cùng opId: gửi lại không áp hai lần). null = không đi cùng.
export function carry(c) {
  if (signedOut || holding || !started.has(c)) return null;
  const ops = pending(c);
  return ops.length < BATCH ? ops : null;
}

async function pull() {
  const c = couple;
  if (!c || signedOut) return;
  const at = version;
  const e = epoch;
  let res;
  try {
    res = await within(api.getVendorPrefs(c), TIMEOUT_MS);
    if (!res?.saved) throw new Error('no list');
  } catch {
    if (e === epoch && couple === c) set({ unread: true });
    return;
  }
  if (e !== epoch || couple !== c) return;
  if (at !== version) { // có thay đổi trong lúc đọc: gửi rồi đọc lại
    await flush();
    await pull();
    return;
  }
  set({ unread: false });
  handlers.apply?.(res.saved.items, pending(c));
}

export async function retry() {
  await flush();
  await pull();
}

// Danh sách đã hiện ở trạng thái khách: lần đưa lên tài khoản là ý muốn mới (H4).
export function markGuest(c) {
  if (guests.has(c)) return;
  guests.add(c);
  write(GUEST + c, 1);
}

const hasVendor = (list) => Object.values(list || {}).some((cat) => cat?.shortlisted?.length);

// Mọi danh sách đang nằm trên máy (kể cả bản chỉ ở bộ nhớ trang khi bị chặn lưu trữ).
function machineLists() {
  const out = new Map();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(LIST)) out.set(k.slice(LIST.length), read(k, {}));
    }
  } catch { /* chặn lưu trữ */ }
  for (const [id, list] of allSaved()) out.set(id, list);
  return out;
}

const guestIds = () => {
  const out = new Set(guests);
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(GUEST)) out.add(k.slice(GUEST.length));
    }
  } catch { /* chặn lưu trữ */ }
  return out;
};

// H6: còn gì chưa lên tài khoản = hàng chờ, hoặc danh sách khách chưa đưa được (gộp dữ liệu khách lỗi).
export function unsentAnything() {
  if (couple && pending(couple).length) return true;
  const lists = machineLists();
  return [...guestIds()].some((id) => !read(doneKey(id), null) && hasVendor(lists.get(id))
    && (!!peekGuestToken() || !mine || mine.includes(id)));
}

// H4: đưa danh sách trên máy của các hồ sơ thuộc tài khoản lên hồ sơ đang hiện, mỗi danh sách đúng một lần.
// `lists` và `before` (số thay đổi còn từ lần trước) chụp trước khi hỏi máy chủ: thay đổi bấm trong lúc chờ đã nằm trong hàng,
// phần đưa lên được xếp TRƯỚC chúng để không đảo thứ tự (vd vừa bỏ thì không bị phần gộp đưa trở lại).
async function handOver(target, lists, before, at) {
  let ids = [target];
  try {
    mine = (await within(api.getMe(), TIMEOUT_MS)).couples.map((x) => x.couple_id);
    ids = [target, ...mine.filter((id) => id !== target)];
  } catch { /* các hồ sơ khác để lần mở sau */ }
  if (at !== epoch) return;
  const merges = [];
  const handed = [];
  for (const id of ids) {
    if (read(doneKey(id), null)) continue;
    const guest = guests.has(id) || !!read(GUEST + id, null);
    for (const [cat, c] of Object.entries(lists.get(id) || {})) {
      for (const v of c?.shortlisted || []) {
        if (v?.id == null || v.id === '') continue;
        const vendor = { ...v, id: String(v.id) };
        merges.push({ op: 'merge', cat, vendor, confirmed: c.confirmed?.id === v.id, guest, opId: looseId() });
      }
    }
    handed.push(id);
  }
  if (merges.length) {
    const queue = pending(target);
    write(opsKey(target), [...queue.slice(0, before), ...merges, ...queue.slice(before)]);
    version += 1;
  }
  for (const id of handed) {
    write(doneKey(id), 1);
    guests.delete(id);
    write(GUEST + id, null);
    if (id !== target) {
      write(LIST + id, null);
      forgetSaved(id);
    }
  }
}

// Gọi khi app mở ở trạng thái đã đăng nhập. apply(items, pendingOps) nhận bản của tài khoản.
export function start(c, next) {
  couple = c;
  handlers = next;
  signedOut = false;
  started.add(c);
  set({ unsent: !!read(failKey(c), null) && pending(c).length > 0, unread: false });
  const lists = machineLists();
  const before = pending(c).length;
  const at = epoch;
  const turn = (holding || Promise.resolve())
    .then(() => handOver(c, lists, before, at))
    .catch((e) => { console.error(e); })
    .finally(() => { if (holding === turn) holding = null; });
  holding = turn;
  turn.then(flush).then(pull);
}

export function stop() {
  couple = null;
  handlers = {};
  set({ unsent: false, unread: false });
}

// Đăng xuất: bỏ mọi thứ đang giữ; từ đây không xếp, không gửi.
export function reset() {
  epoch += 1;
  signedOut = true;
  running = null;
  holding = null;
  mine = null;
  mem.clear();
  guests.clear();
  // Có thể được gọi ngay trong lúc React dựng (đăng xuất từ tab khác): báo người nghe sau lượt dựng.
  state = { unsent: false, unread: false };
  queueMicrotask(() => listeners.forEach((f) => f()));
}

// Clerk không đăng xuất được: người dùng vẫn ở trong tài khoản, thay đổi tiếp theo vẫn phải lên.
export function resume() {
  signedOut = false;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { if (state.unsent || state.unread) retry(); });
}
