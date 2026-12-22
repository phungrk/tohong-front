// Câu bị từ chối vì hết lượt (T-315). Chỉ giữ trên máy, chỉ nằm dưới khoá th_ (đăng xuất xoá được), chỉ lưu chữ + tên chủ đề.
// Cuộc đã lưu: localStorage, khoá riêng cho tài khoản và cho khách. Cuộc chưa lưu: chỉ trong bộ nhớ (tải lại là bỏ).
const ACCOUNT_KEY = 'th_unanswered';
const GUEST_KEY = 'th_unanswered_guest';

let owner = null;      // null = chưa biết (bản không có Clerk) | { uid: string | null } (null = khách)
let epoch = 0;         // tăng mỗi lần đổi đăng nhập: kết quả về muộn của người trước bị bỏ
let draftSeq = 0;
let drafts = [];       // câu của cuộc chưa lưu
let fallback = [];     // dùng khi localStorage không ghi được
let lastAt = 0;
const flights = new Set();   // yêu cầu đang chạy: { conv, id } (id = câu đang gửi lại, null = gửi thường)
const live = new Map();      // lượt "Gửi lại" đã được server nhận, đang trả lời
const listeners = new Set();
let version = 0;
let scheduled = false;

export function emit() {
  version += 1;
  if (scheduled) return;
  scheduled = true;
  // Hoãn một nhịp: có thể được gọi trong lúc React đang render (cổng đăng nhập).
  queueMicrotask(() => {
    scheduled = false;
    listeners.forEach((f) => f());
    live.forEach((t, id) => { if (t.done) live.delete(id); });
  });
}
if (typeof window !== 'undefined') window.addEventListener('storage', emit);

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const getVersion = () => version;
export const getEpoch = () => epoch;

const bucketKey = () => (owner && owner.uid === null ? GUEST_KEY : ACCOUNT_KEY);
const isDraft = (conv) => conv.startsWith('draft:');
export const draftKey = () => `draft:${draftSeq}`;

function readStored() {
  try {
    const data = JSON.parse(localStorage.getItem(bucketKey()));
    return Array.isArray(data?.items) ? data.items : fallback;
  } catch {
    return fallback;
  }
}

function writeStored(items) {
  try {
    if (items.length) localStorage.setItem(bucketKey(), JSON.stringify({ uid: owner?.uid ?? null, items }));
    else localStorage.removeItem(bucketKey());
    fallback = [];
  } catch {
    fallback = items;
  }
}

export function list(conv) {
  return (isDraft(conv) ? drafts : readStored()).filter((x) => x.conv === conv).sort((a, b) => a.at - b.at);
}

// Thứ tự gửi: mốc tăng dần, lấy lúc người dùng bấm gửi (không phải lúc bị từ chối).
export function stamp() {
  lastAt = Math.max(Date.now(), lastAt + 1);
  return lastAt;
}

export function add(item) {
  if (isDraft(item.conv)) {
    if (item.conv !== draftKey()) return; // cuộc chưa lưu đã bị bỏ
    drafts = [...drafts, item];
  } else {
    writeStored([...readStored(), item]);
  }
  emit();
}

function remove(id) {
  drafts = drafts.filter((x) => x.id !== id);
  const stored = readStored();
  if (stored.some((x) => x.id === id)) writeStored(stored.filter((x) => x.id !== id));
}

// Cuộc chưa lưu vừa được server lưu: câu chưa trả lời đi theo cuộc đó.
export function saved(draft, conv) {
  const moved = drafts.filter((x) => x.conv === draft).map((x) => ({ ...x, conv }));
  drafts = drafts.filter((x) => x.conv !== draft);
  if (moved.length) writeStored([...readStored(), ...moved]);
  flights.forEach((f) => { if (f.conv === draft) f.conv = conv; });
  live.forEach((t) => { if (t.conv === draft) t.conv = conv; });
  emit();
}

// Mở cuộc khác hoặc "Cuộc trò chuyện mới": bỏ câu của cuộc chưa lưu.
export function dropDraft() {
  draftSeq += 1;
  drafts = [];
  emit();
}

export function begin(conv, id = null) {
  const flight = { conv, id };
  flights.add(flight);
  emit();
  return flight;
}
export function end(flight) {
  if (flights.delete(flight)) emit();
}
const some = (test) => [...flights].some(test);
export const isBusy = (conv) => some((f) => f.conv === conv);
export const isResending = (conv) => some((f) => f.conv === conv && f.id !== null);
export const isSending = (id) => some((f) => f.id === id);

// Server đã nhận một câu "Gửi lại": bỏ dấu, chuyển thành lượt đang trả lời.
export function accept(item, flight) {
  remove(item.id);
  live.set(item.id, { id: item.id, conv: flight.conv, text: item.text, reply: '', error: '', done: false });
  emit();
}
export function updateLive(id, change) {
  const turn = live.get(id);
  if (!turn) return;
  Object.assign(turn, change(turn));
  emit();
}
export const liveTurns = () => [...live.values()].map((turn) => ({ ...turn }));

export function reset() {
  epoch += 1;
  drafts = [];
  fallback = [];
  flights.clear();
  live.clear();
  emit();
}

function drop(key) {
  try { localStorage.removeItem(key); } catch { /* không dùng được storage: không có gì để xoá */ }
}

// Cổng đăng nhập báo người đang dùng máy (uid; null = khách). Câu của người khác bị xoá.
// Hai khoá riêng: xoá câu của khách khi đã đăng nhập không đụng câu của tài khoản, kể cả khi token khách còn trên máy.
export function setOwner(uid) {
  const changed = owner !== null && owner.uid !== uid;
  owner = { uid };
  if (uid === null) {
    drop(ACCOUNT_KEY);
  } else {
    drop(GUEST_KEY);
    try {
      const data = JSON.parse(localStorage.getItem(ACCOUNT_KEY));
      if (data && data.uid !== uid) drop(ACCOUNT_KEY);
    } catch { drop(ACCOUNT_KEY); }
  }
  if (changed) reset();
}
