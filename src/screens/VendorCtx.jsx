import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { api, onBudgetRead } from '../api.js';
import { track } from '../analytics.js';
import { confirmedAmount } from '../journey.js';
import { budgetQueue, pageLeaving } from '../budget/writeQueue.js';
import { readMarks, writeMark, judgePresses, goneIds, assumeUnsaved } from '../budget/pressMarks.js';
import { settleChain, settledCat } from '../budget/vendorChain.js';
import { recallSaved, keepSaved, forgetSaved } from '../vendorMemory.js';
import * as sync from '../vendorSync.js';
import { overlay, mergeRemote } from '../vendorMerge.js';
import { looseId } from '../uuid.js';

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
const NOTE_MAX = 2000;

// Thay đổi danh sách ứng với một lần bấm mà bảng ngân sách nhận (T-355). Cùng opId ở mọi lần gửi. Không mang ghi chú.
function pressOp(cat, p) {
  if (!p.add) return { op: p.unlist ? 'remove' : 'unconfirm', cat, id: p.id, opId: p.opId };
  const vendor = { ...p.add };
  delete vendor.note;
  return { op: 'confirm', cat, id: p.add.id, vendor, opId: p.opId };
}

// confirmedAmount (quy đổi giá venue theo bàn → tổng chi phí) nằm ở ../journey.js
// để dùng chung với priceBand của sự kiện vendor_viewed. Kết quả không đổi.

const storageKey = (id) => (id ? `th_vendors_${id}` : null);

function loadSaved(coupleId) {
  const kept = recallSaved(coupleId); // lần ghi gần nhất không xuống được máy: bản trong bộ nhớ mới hơn (T-354)
  if (kept) return { ...kept };
  try {
    const k = storageKey(coupleId);
    if (!k) return {};
    const raw = localStorage.getItem(k);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

export function VendorProvider({ coupleId, isGuest = false, savedGuests = null, onBudgetSync, children }) {
  // T-355: người đã đăng nhập, mỗi thay đổi danh sách được gửi lên tài khoản.
  const syncOp = (op) => { if (!isGuest && coupleId) sync.push(coupleId, op); };
  const [saved, setSavedState] = useState({});
  const savedRef = useRef(saved); // bản mới nhất, cập nhật đồng bộ
  const setSaved = (next) => {
    savedRef.current = typeof next === 'function' ? next(savedRef.current) : next;
    setSavedState(savedRef.current);
  };
  // T-317/T-334: chuỗi lần bấm còn chờ ghi của mỗi hạng mục, và thao tác ghi lỗi đang báo.
  const chainsRef = useRef(new Map());
  const failedRef = useRef(new Map());
  const [failedOps, setFailedOps] = useState([]);
  const seqRef = useRef(0);
  // T-336: nạp lúc mở. staleRef = chuỗi còn dở từ trước, chờ đối chiếu với máy chủ; lateRef = "Chốt" có thể được lưu muộn.
  const staleRef = useRef(new Map());
  const lateRef = useRef(new Map());
  const syncRef = useRef(onBudgetSync);
  useEffect(() => { syncRef.current = onBudgetSync; });
  const [budgetCats, setBudgetCats] = useState({}); // catId → allocated_tr, từ ngân sách thật
  const [guests, setGuests] = useState(0);
  const [budgetReady, setBudgetReady] = useState(false); // true khi đã thử tải ngân sách (xong hoặc lỗi)

  // Load persisted state when coupleId becomes available
  useEffect(() => {
    if (!coupleId) return;
    const loaded = loadSaved(coupleId);
    const marks = readMarks(coupleId);
    lateRef.current = new Map(Object.entries(marks.late));
    staleRef.current = new Map(Object.entries(marks.pending).map(([catId, m]) => {
      const chain = { ...m, presses: m.presses.map((p) => ({ ...p, stale: true })) };
      seqRef.current = Math.max(seqRef.current, ...chain.presses.map((p) => p.seq));
      // Chưa đối chiếu được thì không hiện vendor chưa chắc đã lưu là đã chốt.
      loaded[catId] = settledCat(loaded[catId] || EMPTY_CAT, chain.baseList, assumeUnsaved(chain).confirmed);
      return [catId, chain];
    }));
    setSaved(loaded);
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

  useEffect(() => {
    if (coupleId && isGuest && Object.values(saved).some((c) => c.shortlisted?.length)) sync.markGuest(coupleId);
  }, [saved, coupleId, isGuest]);

  // Phải đứng trước phần ghi xuống máy: lúc bắt đầu, bản trên máy còn nguyên để đưa lên (H4).
  useEffect(() => {
    if (!coupleId || isGuest) return undefined;
    sync.start(coupleId, {
      apply: (items, ops) => {
        const busy = new Map([...staleRef.current, ...chainsRef.current].map(([catId, chain]) => [
          catId, new Set(chain.presses.filter((p) => p.unlist).map((p) => p.id)),
        ]));
        setSaved((prev) => mergeRemote(prev, overlay(items, ops), busy));
      },
      budgetChanged: () => syncRef.current?.(),
    });
    return () => sync.stop();
  }, [coupleId, isGuest]);

  // Persist whenever saved or coupleId changes
  useEffect(() => {
    if (!coupleId) return;
    try {
      localStorage.setItem(storageKey(coupleId), JSON.stringify(saved));
      forgetSaved(coupleId);
    } catch {
      // Bị chặn lưu trữ: giữ trong trang để còn thấy sau khi khách đăng nhập. Bản rỗng lúc mới dựng không được đè.
      if (Object.keys(saved).length) keepSaved(coupleId, saved);
    }
  }, [saved, coupleId]);

  // Một lần ghi của hàng chung: GET budget → sửa khoản vendor của một hạng mục → PUT. Lỗi thì ném ra.
  const writeBudgetItem = async (budgetCatId, press) => {
    const { removeIds, add } = press;
    const data = await api.getBudget(coupleId);
    if (!data) return null;
    let changed = !!add;
    const categories = (data.categories || []).map((cat) => {
      if (cat.id !== budgetCatId) return cat;
      let items = (cat.items || []).filter((it) => !removeIds.some((id) => it.id === `vendor_${id}`));
      if (items.length !== (cat.items || []).length) changed = true;
      if (add) {
        // Đã đăng nhập: máy khác có thể đã chốt vendor mà máy này chưa biết; hạng mục chỉ giữ một khoản vendor (T-355 H3).
        items = items.filter((it) => (isGuest ? it.id !== `vendor_${add.id}` : !String(it.id).startsWith('vendor_')));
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
    // T-355: tài khoản theo bảng ngân sách ngay trong cùng lời ghi, kể cả khi trang bị rời trước khi có trả lời.
    const queued = isGuest ? null : sync.carry(coupleId);
    const body = queued ? { ...out, vendorOps: [...queued, pressOp(budgetCatId, press)] } : out;
    if (changed) await api.putBudget(coupleId, body); // huỷ/bỏ khoản máy chủ chưa có thì không còn gì để ghi
    return out;
  };

  const showFailed = () => setFailedOps([...failedRef.current.values()].sort((a, b) => a.seq - b.seq));

  // Chuỗi đã có kết quả: đưa danh sách về đúng kết quả đó và báo phần chưa lưu (T-334).
  const applySettled = (catId, chain) => {
    const { confirmed, failed } = settleChain(chain);
    const gone = goneIds(chain.presses);
    setSaved((prev) => {
      const cur = prev[catId] || EMPTY_CAT;
      const list = cur.shortlisted.filter((v) => !gone.includes(v.id));
      return { ...prev, [catId]: settledCat({ ...cur, shortlisted: list }, chain.baseList, confirmed) };
    });
    if (failed) failedRef.current.set(catId, { ...failed, catId, retrying: false });
    else failedRef.current.delete(catId);
    showFailed();
  };

  const forgetLate = (catId) => {
    lateRef.current.delete(catId);
    writeMark(coupleId, 'late', catId, null);
  };

  // T-336: mỗi lần đọc được ngân sách, đối chiếu phần còn dở từ lần mở trước. Chỉ sửa trên máy, không ghi máy chủ.
  // Lần bấm mà ngân sách đã nhận thì tài khoản theo đúng kết quả đó (H5). Lần không lưu được thì không gửi gì.
  // resaved: chỉ với lần bỏ trong trang này. Lần bỏ còn dở từ lần mở trước thì màn vừa được dựng lại với vendor đó, không phải lưu lại.
  const syncPress = (catId, p, { resaved = true } = {}) => {
    syncOp(pressOp(catId, p));
    if (!p.unlist) return;
    const again = resaved && savedRef.current[catId]?.shortlisted.find((v) => v.id === p.id); // đã lưu lại trong lúc chờ
    if (again) syncOp({ op: 'add', cat: catId, vendor: again });
  };

  const reconcile = (id, doc) => {
    if (id !== coupleId) return;
    [...staleRef.current].forEach(([catId, stale]) => {
      staleRef.current.delete(catId);
      const open = stale.presses.filter((p) => p.stale && p.ok === undefined);
      const late = judgePresses(doc, catId, stale.presses);
      open.filter((p) => p.ok).forEach((p) => syncPress(catId, p, { resaved: false })); // trước mọi lần bấm mới, đúng thứ tự
      if (chainsRef.current.has(catId)) return; // đã bấm tiếp: chuỗi mới mang theo các lần này và tự kết
      writeMark(coupleId, 'pending', catId, null);
      if (late) writeMark(coupleId, 'late', catId, late);
      applySettled(catId, stale);
    });
    lateRef.current.forEach((vendor, catId) => {
      const held = (doc.categories || []).find((c) => c.id === catId)?.items?.some((it) => it.id === `vendor_${vendor.id}`);
      if (!held || chainsRef.current.has(catId) || savedRef.current[catId]?.confirmed?.id === vendor.id) return;
      setSaved((prev) => ({ ...prev, [catId]: settledCat(prev[catId] || EMPTY_CAT, [vendor], vendor) }));
      syncOp({ op: 'confirm', cat: catId, id: vendor.id, vendor });
    });
  };
  const reconcileRef = useRef(reconcile);
  useEffect(() => { reconcileRef.current = reconcile; });
  useEffect(() => onBudgetRead((id, doc) => reconcileRef.current(id, doc)), []);

  // Xếp một lần bấm vào hàng. press = { id, add, active, unlist, removeIds }; cur = hạng mục trên màn ngay trước lần bấm.
  const pushVendorOp = (catId, cur, press) => {
    if (!coupleId) return;
    const queue = budgetQueue(coupleId);
    queue.flush(); // sửa trên màn đang chờ gộp được bấm trước thì ghi trước
    let chain = chainsRef.current.get(catId);
    if (!chain) {
      const stale = staleRef.current.get(catId);
      chain = stale
        ? { base: stale.base, baseList: stale.baseList, presses: [...stale.presses], left: 0 }
        : { base: cur.confirmed, baseList: cur.shortlisted, presses: [], left: 0 };
      chainsRef.current.set(catId, chain);
    }
    press.opId = looseId();
    chain.presses.push(press);
    chain.left += 1;
    const mark = () => writeMark(coupleId, 'pending', catId, { base: chain.base, baseList: chain.baseList, presses: chain.presses });
    mark();
    forgetLate(catId);
    const key = (id) => `${catId}/vendor_${id}`;
    queue.push({
      hides: press.add ? [] : press.removeIds.map(key),
      shows: press.add ? key(press.add.id) : undefined,
      run: () => writeBudgetItem(catId, press),
      done: (ok) => {
        if (!ok && pageLeaving()) return; // trình duyệt huỷ yêu cầu vì rời trang: giữ dấu cho lần mở lại
        press.ok = ok;
        if (ok) syncRef.current?.();
        if (ok) syncPress(catId, press);
        chain.left -= 1;
        if (chain.left) { mark(); return; } // còn lần bấm sau đang chờ: màn giữ như đã bấm
        chainsRef.current.delete(catId);
        // Lần dở từ trước vẫn chưa đối chiếu được (không đọc được ngân sách): giữ dấu.
        if (chain.presses.some((p) => p.stale && p.ok === undefined)) {
          staleRef.current.set(catId, chain);
          mark();
        } else {
          staleRef.current.delete(catId);
          writeMark(coupleId, 'pending', catId, null);
        }
        applySettled(catId, chain);
      },
    });
  };

  // Áp một thao tác bấm: đổi danh sách ngay, bỏ thao tác lỗi của hạng mục, rồi xếp việc ghi (nếu ngân sách phải đổi).
  const applyVendorOp = (catId, before, after, { id, add = null, unlist = false }) => {
    setSaved((prev) => ({ ...prev, [catId]: after }));
    failedRef.current.delete(catId);
    showFailed();
    forgetLate(catId);
    const chain = chainsRef.current.get(catId) || staleRef.current.get(catId);
    const active = before.confirmed?.id === id;
    // Vendor không đang chốt, cũng không nằm trong lần ghi nào đang chờ: ngân sách không có gì phải đổi.
    if (!add && !active && chain?.base?.id !== id && !chain?.presses.some((p) => p.id === id)) return false;
    // "Chốt" thay khoản vendor đang có, kể cả khoản còn lại do lần đổi trước ghi không được.
    const removeIds = add
      ? [...new Set([before.confirmed?.id, chain?.base?.id, ...(chain?.presses.map((p) => p.id) || []), ...after.shortlisted.map((v) => v.id)].filter(Boolean))]
      : [id];
    pushVendorOp(catId, before, { seq: ++seqRef.current, id, add, active, unlist, removeIds });
    return true;
  };

  // "Thử lại": làm lại mọi thao tác lỗi đang báo, theo thứ tự bấm. Câu báo còn tới khi ghi được.
  const retryFailed = () => {
    [...failedRef.current.values()].sort((a, b) => a.seq - b.seq).forEach((op) => {
      if (op.retrying) return;
      op.retrying = true;
      const { catId, id, add, unlist, removeIds } = op;
      const cur = savedRef.current[catId] || EMPTY_CAT;
      const list = unlist ? cur.shortlisted.filter((v) => v.id !== id) : cur.shortlisted;
      const confirmed = add ? list.find((v) => v.id === id) || add : cur.confirmed?.id === id ? null : cur.confirmed;
      setSaved((prev) => ({ ...prev, [catId]: { ...cur, shortlisted: list, confirmed } }));
      pushVendorOp(catId, cur, { seq: ++seqRef.current, id, add, active: true, unlist, removeIds });
    });
  };

  const dismissFailed = () => { failedRef.current.clear(); showFailed(); };

  // source: 'list' | 'detail' | 'compare' (chỉ để đo). Kiểm trùng trên `saved` hiện tại TRƯỚC setSaved,
  // không track trong updater (StrictMode gọi updater hai lần).
  const saveVendor = (catId, vendor, source) => {
    const isNew = !(saved[catId]?.shortlisted || []).some((v) => v.id === vendor.id);
    setSaved((prev) => {
      const cat = prev[catId] || { shortlisted: [], confirmed: null };
      if (cat.shortlisted.some((v) => v.id === vendor.id)) return prev;
      return { ...prev, [catId]: { ...cat, shortlisted: [...cat.shortlisted, vendor] } };
    });
    if (isNew) syncOp({ op: 'add', cat: catId, vendor });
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
    // Vendor đang chốt: ghi ngân sách trước, được rồi mới báo tài khoản (syncPress); báo sớm thì mất ghi chú khi phải hoàn lại.
    if (!applyVendorOp(catId, cat, after, { id: vendorId, unlist: true })) syncOp({ op: 'remove', cat: catId, id: vendorId });
  };

  const confirmVendor = (catId, vendorId) => {
    const cat = savedRef.current[catId] || EMPTY_CAT;
    const vendor = cat.shortlisted.find((v) => v.id === vendorId);
    if (!vendor) return;
    applyVendorOp(catId, cat, { ...cat, confirmed: vendor }, { id: vendor.id, add: vendor });
  };

  const unconfirmVendor = (catId) => {
    const cat = savedRef.current[catId];
    if (!cat?.confirmed) return;
    applyVendorOp(catId, cat, { ...cat, confirmed: null }, { id: cat.confirmed.id });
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

  const updateVendorNote = (catId, vendorId, raw) => {
    const current = savedRef.current[catId]?.shortlisted.find((v) => v.id === vendorId);
    if (!current || raw === (current.note || '')) return;
    const note = raw.slice(0, Math.max(NOTE_MAX, (current.note || '').length));
    syncOp({ op: 'note', cat: catId, id: vendorId, note });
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
    <VendorCtx.Provider value={{ coupleId, saved, saveVendor, unsaveVendor, confirmVendor, unconfirmVendor, failedOps, retryFailed, dismissFailed, getCatStatus, getBudgetConfirmed, getCatBudget, getSaved, updateVendorNote, guests, budgetReady }}>
      {children}
    </VendorCtx.Provider>
  );
}

export const useVendorCtx = () => useContext(VendorCtx);
