import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { api } from '../api.js';
import { track } from '../analytics.js';
import { confirmedAmount } from '../journey.js';
import { budgetQueue } from '../budget/writeQueue.js';

// Cùng danh sách + thứ tự với BUDGET_TEMPLATE (edge/lib/budgetCategories.js), trừ "reserve"
// (dự phòng phát sinh — không có vendor tương ứng). icon/color đồng bộ với CAT_META (useBudget.js).
export const VENDOR_CATEGORIES = [
  { id: 'venue',         name: 'Tiệc & nhà hàng',        icon: 'utensils-crossed', color: 'var(--son-500)'  },
  { id: 'ceremony',      name: 'Ăn hỏi & sính lễ',        icon: 'heart',            color: 'var(--son-300)'  },
  { id: 'photography',   name: 'Chụp ảnh / quay',         icon: 'camera',           color: 'var(--dao-400)'  },
  { id: 'jewelry',       name: 'Nhẫn cưới & trang sức',   icon: 'gem',              color: 'var(--kim-400)'  },
  { id: 'attire',        name: 'Trang phục',              icon: 'shirt',            color: 'var(--kim-300)'  },
  { id: 'decor',         name: 'Trang trí & hoa',         icon: 'flower-2',         color: 'var(--son-300)'  },
  { id: 'makeup',        name: 'Trang điểm & làm tóc',    icon: 'sparkles',         color: 'var(--dao-300)'  },
  { id: 'transport',     name: 'Xe hoa & đưa đón',        icon: 'car',              color: 'var(--ink-400)'  },
  { id: 'stationery',    name: 'Thiệp & quà tặng',        icon: 'mail',             color: 'var(--kim-200)'  },
  { id: 'honeymoon',     name: 'Tuần trăng mật',          icon: 'palmtree',         color: 'var(--dao-400)'  },
];

const VendorCtx = createContext(null);

const EMPTY_CAT = { shortlisted: [], confirmed: null };

/* T-317: trả lại đúng phần một thao tác (hoặc chuỗi thao tác) đã đổi, không đụng vendor lưu thêm hay ghi chú sửa sau đó. */
function revertCat(cur, before, after, removeIds) {
  const list = [...cur.shortlisted];
  before.shortlisted.forEach((v, i) => {
    // Chỉ trả lại vendor mà việc gỡ cần ghi ngân sách (vendor chưa chốt bị bỏ thì vẫn bỏ).
    if (!removeIds.includes(v.id) || after.shortlisted.some((x) => x.id === v.id) || list.some((x) => x.id === v.id)) return;
    list.splice(Math.min(i, list.length), 0, v);
  });
  const confirmed = before.confirmed ? list.find((v) => v.id === before.confirmed.id) || before.confirmed : null;
  return { shortlisted: list, confirmed };
}

/* Làm lại thao tác đã trả lại ("Thử lại"). Huỷ/bỏ X chỉ gỡ trạng thái chốt của chính X. */
function redoCat(cur, before, after, removeIds) {
  const removed = before.shortlisted.filter((v) => !after.shortlisted.some((x) => x.id === v.id)).map((v) => v.id);
  return { shortlisted: cur.shortlisted.filter((v) => !removed.includes(v.id)), confirmed: cur.confirmed && !removeIds.includes(cur.confirmed.id) ? cur.confirmed : after.confirmed };
}

// confirmedAmount (quy đổi giá venue theo bàn → tổng chi phí) nằm ở ../journey.js
// để dùng chung với priceBand của sự kiện vendor_viewed. Kết quả không đổi.

const storageKey = (id) => (id ? `th_vendors_${id}` : null);

function loadSaved(coupleId) {
  try {
    const k = storageKey(coupleId);
    if (!k) return {};
    const raw = localStorage.getItem(k);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

export function VendorProvider({ coupleId, savedGuests = null, onBudgetSync, children }) {
  const [saved, setSavedState] = useState({});
  const savedRef = useRef(saved); // bản mới nhất, cập nhật đồng bộ
  const setSaved = (next) => {
    savedRef.current = typeof next === 'function' ? next(savedRef.current) : next;
    setSavedState(savedRef.current);
  };
  // T-317: thao tác vendor đang chờ ghi (mỗi hạng mục giữ cái mới nhất) và thao tác huỷ/bỏ ghi lỗi đang báo.
  const pendingRef = useRef(new Map());
  const failedRef = useRef(new Map());
  const [failedCount, setFailedCount] = useState(0);
  const seqRef = useRef(0);
  const syncRef = useRef(onBudgetSync);
  useEffect(() => { syncRef.current = onBudgetSync; });
  const [budgetCats, setBudgetCats] = useState({}); // catId → allocated_tr, từ ngân sách thật
  const [guests, setGuests] = useState(0);
  const [budgetReady, setBudgetReady] = useState(false); // true khi đã thử tải ngân sách (xong hoặc lỗi)

  // Load persisted state when coupleId becomes available
  useEffect(() => {
    if (!coupleId) return;
    setSaved(loadSaved(coupleId));
  }, [coupleId]);

  // Load real per-category budget (đồng bộ số tr hiển thị với màn Ngân sách)
  useEffect(() => {
    if (!coupleId) return;
    api.getBudget(coupleId).then((data) => {
      const map = {};
      (data?.categories || []).forEach((c) => { map[c.id] = Number(c.allocated_tr) || 0; });
      setBudgetCats(map);
      setGuests(Number(data?.guests) || 0);
    }).catch(() => {}).finally(() => setBudgetReady(true));
  }, [coupleId]);

  // T-319: số khách vừa sửa ở tab Khách mời dùng ngay, không cần tải lại.
  const [seenSaved, setSeenSaved] = useState(savedGuests);
  if (seenSaved !== savedGuests) {
    setSeenSaved(savedGuests);
    if (savedGuests) setGuests(savedGuests.n);
  }

  // Persist whenever saved or coupleId changes
  useEffect(() => {
    if (!coupleId) return;
    try { localStorage.setItem(storageKey(coupleId), JSON.stringify(saved)); } catch {}
  }, [saved, coupleId]);

  // Một lần ghi của hàng chung: GET budget → sửa khoản vendor của một hạng mục → PUT. Lỗi thì ném ra.
  const writeBudgetItem = async (budgetCatId, { removeIds, add, after }) => {
    const data = await api.getBudget(coupleId);
    if (!data) return null;
    const categories = (data.categories || []).map((cat) => {
      if (cat.id !== budgetCatId) return cat;
      // "Chốt" thay khoản vendor đang có, kể cả khoản còn lại do lần đổi trước ghi không được.
      const drop = add ? [...removeIds, ...after.shortlisted.map((v) => v.id)] : removeIds;
      let items = (cat.items || []).filter((it) => !drop.some((id) => it.id === `vendor_${id}`));
      if (add) {
        items = items.filter((it) => it.id !== `vendor_${add.id}`);
        items = [...items, {
          id: `vendor_${add.id}`,
          name: add.name,
          amt: confirmedAmount(budgetCatId, add, data.guests),
          status: 'confirmed',
          vendor: true,
        }];
      }
      return { ...cat, items };
    });
    const out = { categories, total_tr: data.total_tr, guests: data.guests, mung_tr: data.mung_tr };
    await api.putBudget(coupleId, out);
    return out;
  };

  const countFailed = () => setFailedCount(failedRef.current.size);

  // Xếp một thao tác vendor vào hàng. op = { catId, seq, removeIds, add, before, after }.
  const pushVendorOp = (op) => {
    if (!coupleId) return;
    const queue = budgetQueue(coupleId);
    queue.flush(); // sửa trên màn đang chờ gộp được bấm trước thì ghi trước
    pendingRef.current.set(op.catId, op);
    const key = (id) => `${op.catId}/vendor_${id}`;
    let written = null;
    queue.push({
      hides: (op.add ? op.carried : op.removeIds).map(key),
      shows: op.add ? key(op.add.id) : undefined,
      run: async () => (written = await writeBudgetItem(op.catId, op)),
      done: (ok) => {
        if (ok) syncRef.current?.();
        const latest = pendingRef.current.get(op.catId);
        if (latest !== op) { // đã có thao tác mới cùng hạng mục thay cho thao tác này
          if (ok && latest) latest.before = op.after;
          return;
        }
        pendingRef.current.delete(op.catId);
        if (ok) {
          failedRef.current.delete(op.catId);
          // T-337: huỷ/bỏ B ghi được nhưng lần "Chốt" B trước đó lỗi: khoản A còn thì A vẫn là vendor đã chốt.
          const prev = op.before.confirmed;
          const kept = !op.add && prev && !op.removeIds.includes(prev.id)
            && written?.categories.find((c) => c.id === op.catId)?.items.some((it) => it.id === `vendor_${prev.id}`);
          const cur = savedRef.current[op.catId];
          if (kept && cur && !cur.confirmed) {
            setSaved((s) => ({ ...s, [op.catId]: { ...cur, confirmed: cur.shortlisted.find((v) => v.id === prev.id) || null } }));
          }
        }
        else if (!op.add) { // huỷ chốt / bỏ vendor đang chốt lỗi: trả màn về bản máy chủ đang lưu
          setSaved((prev) => ({ ...prev, [op.catId]: revertCat(prev[op.catId] || EMPTY_CAT, op.before, op.after, op.removeIds) }));
          failedRef.current.set(op.catId, { ...op, retrying: false });
        }
        countFailed(); // "Chốt" không lưu được: giữ như cũ, không báo
      },
    });
  };

  // Áp một thao tác bấm: đổi danh sách ngay, bỏ thao tác lỗi của hạng mục, rồi xếp việc ghi (nếu ngân sách phải đổi).
  const applyVendorOp = (catId, before, after, { removeId, add = null }) => {
    setSaved((prev) => ({ ...prev, [catId]: after }));
    failedRef.current.delete(catId);
    countFailed();
    const prior = pendingRef.current.get(catId); // thao tác trước còn chờ: kết quả của nó chưa chắc, thao tác này gánh cả phần gỡ
    // T-337: drops = khoản cặp đôi tự huỷ/bỏ. Khoản mà một lần "Chốt" đang chờ định thay (A) không đi theo lần huỷ/bỏ B.
    const unlisted = (prior?.removeIds || []).filter((id) => !after.shortlisted.some((v) => v.id === id));
    const drops = [...new Set([...(prior?.drops || []), ...unlisted, ...(!add && removeId ? [removeId] : [])])].filter((id) => id !== add?.id);
    const carried = add ? (prior?.removeIds || []).filter((id) => id !== add.id) : drops;
    const removeIds = add ? [...new Set([...carried, ...drops, ...(removeId && removeId !== add.id ? [removeId] : [])])] : drops;
    if (!add && !removeIds.length) return;
    pushVendorOp({ catId, seq: ++seqRef.current, removeIds, carried, drops, add, before: prior?.before || before, after });
  };

  // "Thử lại": làm lại mọi thao tác lỗi đang báo, theo thứ tự bấm. Câu báo còn tới khi ghi được.
  const retryFailed = () => {
    [...failedRef.current.values()].sort((a, b) => a.seq - b.seq).forEach((op) => {
      if (op.retrying) return;
      op.retrying = true;
      const before = savedRef.current[op.catId] || EMPTY_CAT;
      const after = redoCat(before, op.before, op.after, op.removeIds);
      setSaved((prev) => ({ ...prev, [op.catId]: after }));
      pushVendorOp({ ...op, seq: ++seqRef.current, carried: [], before, after });
    });
  };

  const dismissFailed = () => { failedRef.current.clear(); countFailed(); };

  // source: 'list' | 'detail' | 'compare' (chỉ để đo). Kiểm trùng trên `saved` hiện tại TRƯỚC setSaved,
  // không track trong updater (StrictMode gọi updater hai lần).
  const saveVendor = (catId, vendor, source) => {
    const isNew = !(saved[catId]?.shortlisted || []).some((v) => v.id === vendor.id);
    setSaved((prev) => {
      const cat = prev[catId] || { shortlisted: [], confirmed: null };
      if (cat.shortlisted.some((v) => v.id === vendor.id)) return prev;
      return { ...prev, [catId]: { ...cat, shortlisted: [...cat.shortlisted, vendor] } };
    });
    if (isNew) track('vendor_saved', { journey: 'vendor', vendor_id: vendor.id, category: catId, source });
  };

  const unsaveVendor = (catId, vendorId) => {
    const cat = savedRef.current[catId];
    if (!cat?.shortlisted.some((v) => v.id === vendorId)) return;
    const wasConfirmed = cat.confirmed?.id === vendorId;
    const after = {
      shortlisted: cat.shortlisted.filter((v) => v.id !== vendorId),
      confirmed: wasConfirmed ? null : cat.confirmed,
    };
    applyVendorOp(catId, cat, after, { removeId: wasConfirmed ? vendorId : null });
  };

  const confirmVendor = (catId, vendorId) => {
    const cat = savedRef.current[catId] || EMPTY_CAT;
    const vendor = cat.shortlisted.find((v) => v.id === vendorId);
    if (!vendor) return;
    applyVendorOp(catId, cat, { ...cat, confirmed: vendor }, { removeId: cat.confirmed?.id, add: vendor });
  };

  const unconfirmVendor = (catId) => {
    const cat = savedRef.current[catId];
    if (!cat?.confirmed) return;
    applyVendorOp(catId, cat, { ...cat, confirmed: null }, { removeId: cat.confirmed.id });
  };

  const getCatStatus = (catId) => {
    const cat = saved[catId];
    if (!cat || cat.shortlisted.length === 0) return 'none';
    if (cat.confirmed) return 'confirmed';
    return 'shortlisted';
  };

  // guestsOverride: màn Ngân sách truyền số khách mới nhất của tài liệu ngân sách (guests của ctx chỉ tải một lần).
  const getBudgetConfirmed = (guestsOverride) =>
    VENDOR_CATEGORIES.reduce((sum, cat) => {
      const vendor = saved[cat.id]?.confirmed;
      return sum + (vendor ? confirmedAmount(cat.id, vendor, guestsOverride ?? guests) : 0);
    }, 0);

  const getCatBudget = (catId) => budgetCats[catId] || 0;

  const getSaved = (catId) => saved[catId] || { shortlisted: [], confirmed: null };

  const updateVendorNote = (catId, vendorId, note) => {
    setSaved((prev) => {
      const cat = prev[catId] || { shortlisted: [], confirmed: null };
      return {
        ...prev,
        [catId]: {
          ...cat,
          shortlisted: cat.shortlisted.map((v) => v.id === vendorId ? { ...v, note } : v),
          confirmed: cat.confirmed?.id === vendorId ? { ...cat.confirmed, note } : cat.confirmed,
        },
      };
    });
  };

  return (
    <VendorCtx.Provider value={{ coupleId, saved, saveVendor, unsaveVendor, confirmVendor, unconfirmVendor, failedCount, retryFailed, dismissFailed, getCatStatus, getBudgetConfirmed, getCatBudget, getSaved, updateVendorNote, guests, budgetReady }}>
      {children}
    </VendorCtx.Provider>
  );
}

export const useVendorCtx = () => useContext(VendorCtx);
