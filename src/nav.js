// Điều hướng theo lịch sử trình duyệt (T-030, spec T-027).
//
// Mô hình:
//  - Trang (tab, trang con) có địa chỉ hash riêng; mỗi lần đổi trang là một bước lịch sử.
//  - Lớp (ngăn kéo, sheet, chat AI...) không có địa chỉ; mỗi lớp mở là một bước lịch sử cùng địa chỉ
//    với trang bên dưới. Back đóng lớp trên cùng.
//  - Mỗi bước mang history.state = { th: 1, layers, idx }:
//      layers = số lớp đang mở tại bước đó, idx = số bước trang của app đứng trước nó.
//  - Không chèn bước giả, không bắt popstate để đẩy lại bước: ở gốc, Back rời app.
//  - Lớp "có bước con" (modal đăng nhập, T-345): form Clerk ghi bước của nó vào hash. Lớp mở ở địa chỉ không hash;
//    mỗi bước con là một lớp rỗng chồng lên, nên Back lùi từng bước rồi đóng modal, đóng modal thì lùi hết một lần.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

const TAB_HASH = { 0: 'trang-chu', 2: 'ke-hoach', 3: 'ngan-sach', 4: 'khach-moi' };
const HASH_TAB = { 'trang-chu': 0, 'ke-hoach': 2, 'ngan-sach': 3, 'khach-moi': 4 };
const BUDGET_TAB = 3;
const HASH_RE = /^#\/(trang-chu|ke-hoach|ngan-sach(\/[A-Za-z0-9_.~%-]+)?|khach-moi)$/;

export function parseHash(hash) {
  if (!HASH_RE.test(hash)) return null;
  const [name, rest] = hash.slice(2).split('/');
  const tab = HASH_TAB[name];
  let catId = null;
  if (tab === BUDGET_TAB && rest) {
    try { catId = decodeURIComponent(rest); } catch { return null; }
  }
  return { tab, catId };
}

export function buildHash(tab, catId = null) {
  const base = `#/${TAB_HASH[tab] || TAB_HASH[0]}`;
  return tab === BUDGET_TAB && catId ? `${base}/${encodeURIComponent(catId)}` : base;
}

const urlWith = (hash) => window.location.pathname + window.location.search + hash;

let started = false;
let route = { tab: 0, catId: null };
let curIdx = 0;        // số bước trang của app đứng trước bước hiện tại
let stack = [];        // lớp đang mở (thứ tự mở)
let depth = 0;         // số bước lớp trong lịch sử sau khi các lần lùi đang chờ xong
let pending = 0;       // số lần history.go đang chờ popstate
let queue = [];        // việc chờ lịch sử ổn định
let closingSub = false;
let seq = 0;
let unloading = false; // Clerk đang chuyển trang: history.go lúc này sẽ huỷ lần chuyển đó
const listeners = new Set();
let leaving = false;   // app sắp tự tải lại sau đăng nhập (leavePage)

function emit() { listeners.forEach((l) => l()); }

function setRoute(next) {
  if (next.tab === route.tab && next.catId === route.catId) return;
  route = next;
  emit();
}

function syncRoute() {
  const parsed = parseHash(window.location.hash);
  if (parsed) setRoute(parsed);
}

function flush() {
  while (queue.length && pending === 0) queue.shift()();
}

function run(fn) {
  if (pending > 0) queue.push(fn);
  else fn();
}

function traverse(delta) {
  pending += 1;
  const mine = ++seq;
  window.history.go(delta);
  // Lưới an toàn: nếu popstate không bao giờ tới thì không kẹt hàng đợi.
  setTimeout(() => {
    if (pending > 0 && seq === mine) { pending = 0; depth = stack.length; closingSub = false; flush(); }
  }, 1500);
}

function onPop(e) {
  let st = e.state;
  const top = stack[stack.length - 1];
  if (!st && top && top.steps && !top.dead) {
    // Bước con do form trong lớp trên cùng tự ghi vào hash (không phải lần lùi của app).
    // Nếu hash là tên màn (gõ địa chỉ, bấm link ngoài): giấu ngay trước khi form đọc, rồi đóng lớp và đi tới màn đó.
    const target = parseHash(window.location.hash);
    stack.push({ close() {}, dead: false, steps: true });
    depth = stack.length;
    window.history.replaceState({ th: 1, layers: stack.length, idx: curIdx }, '', target ? urlWith('') : window.location.href);
    emit();
    if (target) goTab(target.tab, target.catId);
    return;
  }
  if (!st || !st.th) {
    // Bước do trình duyệt tạo (người dùng gõ hash): coi là trang bình thường.
    st = { th: 1, layers: 0, idx: curIdx + 1 };
    window.history.replaceState(st, '', window.location.href);
  }
  const k = st.layers || 0;
  curIdx = st.idx || 0;
  while (stack.length > k) {
    const layer = stack.pop();
    if (!layer.dead) { layer.dead = true; layer.close(); }
  }
  emit();
  if (pending > 0) pending -= 1;
  if (pending === 0) { depth = stack.length; closingSub = false; }
  syncRoute();
  if (k > stack.length) {
    // Bước của một lớp không còn: Forward vào lớp cũ, hoặc Back về sau khi gõ hash. Lùi qua nó.
    depth = stack.length;
    traverse(-(k - stack.length));
    return;
  }
  flush();
}

function start() {
  if (started) return;
  started = true;
  const st = window.history.state;
  const mine = st && st.th ? st : null;
  curIdx = mine ? mine.idx || 0 : 0;
  const layers = mine ? mine.layers || 0 : 0;
  const parsed = parseHash(window.location.hash);
  // Tải lại (hoặc quay về bằng Back) ngay trên bước của một lớp không mang tên màn (modal đăng nhập): giữ nguyên để lùi về màn cũ.
  const bareLayer = !parsed && layers > 0;
  if (bareLayer) {
    route = { tab: 0, catId: null };
  } else if (parsed) {
    route = parsed;
    if (!mine) window.history.replaceState({ th: 1, layers: 0, idx: 0 }, '', window.location.href);
  } else {
    route = { tab: 0, catId: null };
    window.history.replaceState({ th: 1, layers: 0, idx: curIdx }, '', urlWith(buildHash(0)));
  }
  window.addEventListener('popstate', onPop);
  window.addEventListener('clerk:beforeunload', () => { unloading = true; });
  window.addEventListener('pageshow', () => { unloading = false; leaving = false; });
  // Tải lại khi đang mở lớp: lớp không khôi phục, lùi qua các bước lớp để không còn bước chết.
  if (layers > 0 && (parsed || bareLayer)) traverse(-layers);
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function getRoute() {
  start();
  return route;
}

const getLayerCount = () => stack.length;

/** Số lớp đang mở (để ẩn khối gợi ý cài khi có lớp phủ). */
export function useLayerCount() {
  return useSyncExternalStore(subscribe, getLayerCount, () => 0);
}

/** Trang hiện tại theo địa chỉ: { tab, catId }. */
export function useRoute() {
  return useSyncExternalStore(subscribe, getRoute, getRoute);
}

function closeLayersThen(fn) {
  if (depth > 0) {
    const d = depth;
    depth = 0;
    traverse(-d);
  }
  run(fn);
}

/** Chạy fn sau khi mọi lớp đã đóng (lớp đóng qua lịch sử, không để bước chết). */
export function afterLayersClosed(fn) {
  start();
  closeLayersThen(fn);
}

/** Sang tab (và danh mục ngân sách nếu có). Cùng địa chỉ thì không thêm bước. */
export function goTab(tab, catId = null) {
  start();
  const hash = buildHash(tab, catId);
  closeLayersThen(() => {
    if (window.location.hash === hash) return;
    curIdx += 1;
    window.history.pushState({ th: 1, layers: 0, idx: curIdx }, '', urlWith(hash));
    syncRoute();
  });
}

export function openCategory(catId) { goTab(BUDGET_TAB, catId); }

/** "Quay lại" của trang con: như Back nếu còn bước của app phía trước, không thì thay địa chỉ. */
export function closeSubpage() {
  start();
  if (!route.catId || closingSub) return;
  closingSub = true;
  closeLayersThen(() => {
    if (!route.catId) { closingSub = false; return; }
    if (curIdx > 0) {
      traverse(-1);
    } else {
      window.history.replaceState({ th: 1, layers: 0, idx: curIdx }, '', urlWith(buildHash(BUDGET_TAB)));
      syncRoute();
      closingSub = false;
    }
  });
}

/** Danh mục trong địa chỉ không có (dữ liệu đã về): thay địa chỉ bằng danh sách, không thêm bước, không lùi. */
export function dropMissingCategory() {
  start();
  if (!route.catId || closingSub) return;
  window.history.replaceState({ th: 1, layers: 0, idx: curIdx }, '', urlWith(buildHash(BUDGET_TAB)));
  syncRoute();
}

function openLayer(close, { steps = false, onOpen } = {}) {
  start();
  const layer = { close, dead: false, steps };
  run(() => {
    if (layer.dead) return;
    // Lớp có bước con mở ở địa chỉ không hash; địa chỉ của màn vẫn nguyên ở bước bên dưới.
    const url = steps ? urlWith('') : window.location.href;
    window.history.pushState({ th: 1, layers: stack.length + 1, idx: curIdx }, '', url);
    stack.push(layer);
    depth = stack.length;
    emit();
    onOpen?.();
  });
  return layer;
}

function closeLayer(layer) {
  layer.dead = true;
  const i = stack.indexOf(layer);
  if (i < 0 || i >= depth) return;
  const delta = i - depth;
  depth = i;
  traverse(delta);
}

/**
 * Lớp phủ: khi `open` là true, thêm một bước lịch sử; Back đóng lớp (gọi onClose).
 * Đóng bằng giao diện (open thành false) lùi bước của lớp để không còn bước chết.
 */
export function useHistoryLayer(open, onClose, { defer = false } = {}) {
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    if (!open) return undefined;
    let layer = null;
    // defer: lớp con xếp sau lớp cha mở cùng lượt (effect của con chạy trước effect của cha).
    const timer = defer ? setTimeout(() => { layer = openLayer(() => closeRef.current()); }, 0) : null;
    if (!defer) layer = openLayer(() => closeRef.current());
    return () => {
      if (timer) clearTimeout(timer);
      if (layer) closeLayer(layer);
    };
  }, [open, defer]);
}

/** Gỡ lớp mà KHÔNG lùi lịch sử (trang sắp được tải lại: history.go sẽ huỷ lần tải đó). Địa chỉ trả về tên màn. */
function abandonLayer(layer) {
  layer.dead = true;
  const i = stack.indexOf(layer);
  if (i < 0) return;
  stack.length = i;
  depth = i;
  window.history.replaceState({ th: 1, layers: i, idx: curIdx }, '', urlWith(buildHash(route.tab, route.catId)));
  emit();
}

/**
 * Clerk sắp chuyển trang cùng nguồn (đăng nhập xong). Đang có lớp form thì lùi về đúng màn bên dưới TRƯỚC, để lịch sử
 * không còn bước của modal; đích là gốc app thì tải lại tại màn đó (không thêm bước). Không có lớp form thì đi như thường.
 */
export function leavePage(url, navigate) {
  return new Promise((resolve) => {
    if (!started || (pending === 0 && !stack.some((l) => l.steps))) {
      navigate(url);
      resolve();
      return;
    }
    const to = new URL(url, window.location.href);
    const home = to.pathname === window.location.pathname && !to.hash;
    if (home) leaving = true;
    closeLayersThen(() => {
      if (home) window.location.reload();
      else navigate(url);
      resolve();
    });
  });
}

/** App đang trên đường tự tải lại: đừng dựng hay đóng gì thêm ở trang này (T-353). */
export const isLeaving = () => leaving;

/**
 * Lớp chứa form tự ghi bước của nó vào hash (form Clerk, routing="hash").
 * `ready`: địa chỉ đã không còn tên màn, dựng form được. `restart(fn)`: lùi hết các bước con rồi chạy fn (đổi form).
 * `history: false` (modal bắt buộc, không có app phía dưới): không thêm bước, chỉ bỏ hash.
 */
export function useStepLayer(onClose, { history = true } = {}) {
  // Không thêm bước: bỏ hash ngay lần dựng đầu, form dựng được luôn.
  const [ready, setReady] = useState(() => {
    if (!history) window.history.replaceState(window.history.state, '', urlWith(''));
    return !history;
  });
  const closeRef = useRef(onClose);
  const layerRef = useRef(null);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    if (!history) {
      // Không có app phía dưới: tên màn gõ vào địa chỉ chỉ cần bỏ đi trước khi form đọc.
      const strip = () => {
        if (parseHash(window.location.hash)) window.history.replaceState(window.history.state, '', urlWith(''));
      };
      window.addEventListener('popstate', strip);
      return () => window.removeEventListener('popstate', strip);
    }
    // flushSync: Back đóng modal thì form phải gỡ NGAY, trước khi form nghe popstate và đọc tên màn như bước của nó.
    const layer = openLayer(() => flushSync(() => closeRef.current()), { steps: true, onOpen: () => setReady(true) });
    layerRef.current = layer;
    return () => {
      setReady(false);
      if (unloading) abandonLayer(layer);
      else closeLayer(layer);
    };
  }, [history]);

  const restart = useCallback((fn) => {
    if (!history) {
      window.history.replaceState(window.history.state, '', urlWith(''));
      fn();
      return;
    }
    const i = stack.indexOf(layerRef.current);
    if (i >= 0 && depth > i + 1) {
      const delta = i + 1 - depth;
      depth = i + 1;
      traverse(delta);
    }
    run(fn);
  }, [history]);

  return { ready, restart };
}
