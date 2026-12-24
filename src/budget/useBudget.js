import { useState, useEffect, useMemo, useRef } from 'react';
import { api } from '../api.js';
import { saveBegin, saveEnd } from './savedBudgetSig.js';
import { budgetQueue } from './writeQueue.js';
import { templateBaselines, getCategoryBaseline } from './templateBaseline.js';
import { toPayload, docToPayload, mergeBudget } from './mergeBudget.js';
import { withItems, honeymoonShift, sendUndrawn, commitUndrawn, savedUndrawn } from './budgetRules.js';

// T-195: số phân bổ để HIỂN THỊ/tính tổng, đúng cách thẻ chat đọc (cards.jsx). Không dùng để ghi lại dữ liệu đã lưu.
export const amtOf = (c) => Number(c?.allocated_tr) || 0;

export { templateBaselines, getCategoryBaseline };

// color + icon are UI-only — not stored in API schema
const CAT_META = {
  venue:         { color: 'var(--son-500)',  icon: 'utensils-crossed' },
  ceremony:      { color: 'var(--son-300)',  icon: 'heart'            },
  photography:   { color: 'var(--dao-400)',  icon: 'camera'           },
  jewelry:       { color: 'var(--kim-400)',  icon: 'gem'              },
  attire:        { color: 'var(--kim-300)',  icon: 'shirt'            },
  decor:         { color: 'var(--son-300)',  icon: 'flower-2'         },
  makeup:        { color: 'var(--dao-300)',  icon: 'sparkles'         },
  transport:     { color: 'var(--ink-400)',  icon: 'car'              },
  stationery:    { color: 'var(--kim-200)',  icon: 'mail'             },
  honeymoon:     { color: 'var(--dao-400)',  icon: 'palmtree'         },
  reserve:       { color: 'var(--sage-400)', icon: 'shield'           },
};

// Old server default → new label; user-renamed categories are left alone.
const RENAMED_DEFAULTS = [
  { id: 'venue', from: /^tiệc cưới\s*\(địa điểm/i, to: 'Nhà hàng tiệc cưới' },
];

function withMeta(cat) {
  const m = CAT_META[cat.id] || { color: 'var(--dao-300)', icon: 'circle' };
  const rename = RENAMED_DEFAULTS.find((r) => r.id === cat.id && r.from.test(cat.name || ''));
  return { ...m, ...cat, ...(rename ? { name: rename.to } : {}) };
}

// Giữ trường chỉ có ở phía màn (locked, isNew) khi màn nhận một bản ghép.
const applyCats = (prev, list) => list.map((c) => {
  const old = prev.find((p) => p.id === c.id) || {};
  return withMeta({ ...old, ...c, items: (c.items || []).map((it) => ({ ...(old.items || []).find((x) => x.id === it.id), ...it })) });
});
const applyPatches = (doc, patches) => patches.reduce((d, p) => mergeBudget(d, p.before, p.after), doc);
const honeymoonOf = (cats) => amtOf((cats || []).find((c) => c.id === 'honeymoon'));
const lastUndrawn = (patches) => [...patches].reverse().find((p) => p.undrawn != null)?.undrawn;

export function useBudget(coupleId = null, initial = [], refreshKey = 0, savedGuests = null) {
  const queue = budgetQueue(coupleId);
  const [cats, setCatsState] = useState(initial.map((c) => ({ ...c })));
  const [meta, setMeta] = useState({
    totalTr: 0,
    guests: 0,
    mungTr: 0,
    totalEstimatedTr: 0,
    totalVarianceTr: 0,
    budgetUsedPct: 0,
    templatePct: null, // T-303: bảng tỷ lệ template do back trả
  });
  const [loaded, setLoaded] = useState(false); // đã nhận danh mục từ backend
  // Trạng thái tải (T-061): 'loading' → 'ready' (đã có phản hồi, kể cả 404 = chưa có dữ liệu) | 'error' (lỗi lần tải đầu, chưa có dữ liệu để giữ).
  const [phase, setPhase] = useState('loading');
  const [tries, setTries] = useState(0);
  const [hidden, setHidden] = useState(() => queue.hidden()); // T-317: khoản đã huỷ còn chờ ghi
  const saveTimer = useRef(null);
  // T-174: lần tự lưu lỗi không được im lặng. saveError = có bản trên màn chưa lưu được; retrySave ghi lại.
  const [saveError, setSaveError] = useState(false);
  const unsavedRef = useRef([]); // phần người dùng đã đổi mà ghi lỗi (mỗi phần = {before, after})
  const catsRef = useRef(cats);  // bản đang hiện (cập nhật đồng bộ)
  const metaRef = useRef(meta);
  const flushedRef = useRef(null); // bản trên màn tại lần đưa vào hàng gần nhất: khác bản đang hiện = phần chưa đưa vào hàng
  const timerOn = useRef(false);   // đang chờ gộp 800ms
  const unregister = useRef(null);
  // T-316 H4: N ("phần chưa rút được") đi cùng số đang hiện; patchUndrawnRef = N của phần đang chờ gộp.
  const undrawnRef = useRef(0);
  const patchUndrawnRef = useRef(null);

  // T-319: số khách vừa lưu vào hồ sơ (máy chủ đã ghi cả bảng): cập nhật màn và nền ngay, để lần tự lưu sau không ghi đè số cũ.
  const [seenSaved, setSeenSaved] = useState(savedGuests);
  if (seenSaved !== savedGuests) {
    setSeenSaved(savedGuests);
    if (savedGuests) setMeta((m) => ({ ...m, guests: savedGuests.n }));
  }
  useEffect(() => {
    if (!savedGuests) return;
    metaRef.current = { ...metaRef.current, guests: savedGuests.n };
    if (flushedRef.current) flushedRef.current = { ...flushedRef.current, guests: savedGuests.n };
  }, [savedGuests]);

  useEffect(() => queue.addDirty(() => unsavedRef.current.length > 0), [queue]);

  const screen = () => toPayload(catsRef.current, metaRef.current);
  const setCats = (next) => { catsRef.current = next; setCatsState(next); };

  // Đặt màn theo một bản của máy chủ, cộng phần đang chờ/chưa lưu và phần đang chờ gộp.
  const rebase = (serverDoc, extraMeta = {}) => {
    const patches = [...unsavedRef.current, ...queue.pendingPatches()];
    const base = applyPatches(serverDoc, patches);
    undrawnRef.current = patchUndrawnRef.current
      ?? lastUndrawn(patches)
      ?? savedUndrawn(coupleId, honeymoonOf(serverDoc.categories));
    const view = timerOn.current ? mergeBudget(base, flushedRef.current, screen()) : base;
    const metaOf = (d, m) => ({ ...m, ...extraMeta, totalTr: Number(d.total_tr) || 0, guests: Number(d.guests) || 0, mungTr: Number(d.mung_tr) || 0 });
    flushedRef.current = toPayload(applyCats(catsRef.current, base.categories), metaOf(base, metaRef.current));
    setCats(applyCats(catsRef.current, view.categories));
    metaRef.current = metaOf(view, metaRef.current);
    setMeta(metaRef.current);
  };
  const rebaseRef = useRef(rebase);
  useEffect(() => { rebaseRef.current = rebase; });

  useEffect(() => queue.subscribe((doc) => {
    if (doc?.categories && flushedRef.current) rebaseRef.current(doc);
    setHidden(queue.hidden());
  }), [queue]);

  useEffect(() => {
    if (!coupleId) return;
    const version = queue.version;
    api.getBudget(coupleId)
      .then((data) => {
        if (version !== queue.version) { setTries((n) => n + 1); return; } // có lần ghi xong trong lúc đọc: bản này cũ, đọc lại
        setPhase('ready');
        if (data?.categories) {
          setLoaded(true);
          const loadedMeta = {
            totalEstimatedTr: Number(data.total_estimated_tr) || 0,
            totalVarianceTr: Number(data.total_variance_tr) || 0,
            budgetUsedPct: Number(data.budget_used_pct) || 0,
            templatePct: data.template_pct || null,
          };
          rebaseRef.current(docToPayload({ ...data, categories: data.categories.map(withMeta) }), loadedMeta);
        }
      })
      .catch(() => { setPhase((p) => (p === 'ready' ? p : 'error')); }); // đã có dữ liệu thì tải lại hỏng vẫn giữ bản cũ
  }, [coupleId, refreshKey, tries, queue]);

  const retry = () => { setPhase('loading'); setTries((n) => n + 1); };

  // T-317: mọi lần ghi của màn đi qua hàng chung. Lấy bản server, chỉ đè phần người dùng đã đổi (kể cả phần lỗi trước đó), rồi ghi.
  // Lấy server lỗi thì không ghi mù.
  const enqueueSave = (patch) => {
    let sent = [];
    queue.push({
      patch,
      run: async () => {
        sent = [...unsavedRef.current, ...(patch ? [patch] : [])];
        if (!sent.length) return null;
        const doc = await api.getBudget(coupleId);
        let out = sent[sent.length - 1].after;
        if (doc?.categories) { // chỉ gửi trường ghi được (bỏ estimated_tr, variance_tr, state)
          const merged = applyPatches(docToPayload(doc), sent);
          out = toPayload(merged.categories, { totalTr: merged.total_tr, guests: merged.guests, mungTr: merged.mung_tr });
        }
        const n = lastUndrawn(sent);
        if (n != null) sendUndrawn(coupleId, honeymoonOf(out.categories), n);
        await api.putBudget(coupleId, out);
        if (n != null) commitUndrawn(coupleId);
        return out;
      },
      done: (ok) => {
        if (ok) unsavedRef.current = unsavedRef.current.filter((p) => !sent.includes(p));
        else if (patch) unsavedRef.current = [...unsavedRef.current, patch];
        setSaveError(unsavedRef.current.length > 0); // lỗi: giữ số người dùng vừa chỉnh, chỉ báo là chưa lưu
      },
    });
  };

  // Đưa phần đang chờ gộp vào hàng ngay (hết 800ms, hoặc trước một thao tác bấm sau nó).
  // T-182: lần lưu đang chờ được báo cho savedBudgetSig để "Tìm vendor" đợi lưu xong rồi mới đọc số đã lưu.
  const flush = () => {
    if (!timerOn.current) return;
    clearTimeout(saveTimer.current);
    timerOn.current = false;
    unregister.current?.();
    const patch = { before: flushedRef.current || screen(), after: screen(), undrawn: patchUndrawnRef.current };
    patchUndrawnRef.current = null;
    flushedRef.current = patch.after;
    enqueueSave(patch);
    saveEnd();
  };

  const mutate = (fn) => {
    const before = screen();
    setCats(fn(catsRef.current));
    if (!coupleId) return;
    clearTimeout(saveTimer.current);
    if (!timerOn.current) {
      timerOn.current = true;
      if (!flushedRef.current) flushedRef.current = before;
      unregister.current = queue.addFlusher(flush);
      saveBegin();
    }
    saveTimer.current = setTimeout(flush, 800);
  };

  const retrySave = () => {
    if (!coupleId) return;
    if (timerOn.current) flush();
    else if (unsavedRef.current.length) enqueueSave(null);
  };

  // Màn không hiện khoản đã huỷ; bản đầy đủ vẫn giữ để ghi lỗi thì khoản hiện lại nguyên như cũ.
  const shown = useMemo(() => (hidden.size
    ? cats.map((c) => ({ ...c, items: (c.items || []).filter((it) => !hidden.has(`${c.id}/${it.id}`)) }))
    : cats), [cats, hidden]);

  const total = shown.reduce((s, c) => s + amtOf(c), 0);
  const over = total - meta.totalTr;

  // honeymoon là mục thêm sau (init 0%). Khi user phân bổ honeymoon, rút tương ứng
  // từ reserve (dự phòng) — giữ tổng = budget, không đụng các mục khác. Nếu reserve
  // không đủ thì kẹp về 0 (UI sẽ cảnh báo vượt); phần chưa rút được nhớ lại để lúc giảm không trả dư (T-316 H4).
  const setAmt = (id, amt) =>
    mutate((cs) => {
      const val = Math.max(0, Math.round(amt));
      if (id === 'honeymoon') {
        const { reserve, undrawn } = honeymoonShift({
          from: amtOf(cs.find((c) => c.id === 'honeymoon')), to: val,
          r: amtOf(cs.find((c) => c.id === 'reserve')), n: undrawnRef.current,
        });
        undrawnRef.current = undrawn;
        patchUndrawnRef.current = undrawn;
        return cs.map((c) => {
          if (c.id === 'honeymoon') return { ...c, allocated_tr: val };
          if (c.id === 'reserve') return { ...c, allocated_tr: reserve };
          return c;
        });
      }
      return cs.map((c) => (c.id === id ? { ...c, allocated_tr: val } : c));
    });
  const rename = (id, name) =>
    mutate((cs) => cs.map((c) => (c.id === id ? { ...c, name } : c)));
  const toggleLock = (id) =>
    mutate((cs) => cs.map((c) => (c.id === id ? { ...c, locked: !c.locked } : c)));
  const remove = (id) =>
    mutate((cs) => cs.filter((c) => c.id !== id));
  const add = () =>
    mutate((cs) => [...cs, {
      id: 'c' + Date.now(), name: 'Hạng mục mới',
      allocated_tr: 0, estimated_tr: 0, variance_tr: 0, state: 'chua_phan_bo',
      color: 'var(--dao-300)', icon: 'plus', items: [], isNew: true,
    }]);

  // Thao tác làm đổi tiền mục con đi qua withItems: Dự toán không thấp hơn tổng mục con tự nhập (T-316 H2).
  const editItems = (cid, fn) =>
    mutate((cs) => cs.map((c) => (c.id === cid ? withItems(c, fn(c.items || [])) : c)));
  const setItemAmt = (cid, iid, amt) =>
    editItems(cid, (items) => items.map((it) => (it.id === iid ? { ...it, amt: Math.max(0, Math.round(amt)) } : it)));
  const renameItem = (cid, iid, name) =>
    editItems(cid, (items) => items.map((it) => (it.id === iid ? { ...it, name } : it)));
  const removeItem = (cid, iid) =>
    editItems(cid, (items) => items.filter((it) => it.id !== iid));
  const addItem = (cid) =>
    editItems(cid, (items) => [...items, { id: 'i' + Date.now(), name: 'Hạng mục con', amt: 0, isNew: true }]);
  const itemsTotal = (c) => (c.items || []).reduce((s, it) => s + (it.amt || 0), 0);

  return {
    cats: shown, setCats, loaded, phase, retry, saveError, retrySave, total, over,
    totalTarget: meta.totalTr,
    guests: meta.guests,
    mung: meta.mungTr,
    totalEstimated: meta.totalEstimatedTr,
    totalVariance: meta.totalVarianceTr,
    budgetUsedPct: meta.budgetUsedPct,
    templatePct: meta.templatePct,
    setAmt, rename, toggleLock, remove, add,
    setItemAmt, renameItem, removeItem, addItem,
    itemsTotal,
  };
}
