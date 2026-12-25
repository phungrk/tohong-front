/* Kế hoạch đang hiện ở màn Kế hoạch và đường ghi của nó (T-320 H3–H6b).
 *
 * `base` là bản máy chủ đã nhận. Mỗi lần ghi = base + đúng những thao tác của lần đó, các lần ghi chạy nối đuôi nhau,
 * nên lần ghi sau không bao giờ mang theo thao tác của lần ghi đã lỗi, cũng không đè mất lần ghi đã thành công.
 * Tick hiện ngay (lỗi thì trở về); sửa, xoá, thêm chỉ hiện sau khi máy chủ nhận. */
import { useRef, useState } from 'react';
import { api } from './api.js';
import { applyOp } from './planOps.js';
import { saveBegin, saveEnd } from './pendingWrites.js';

const TOGGLE_WAIT = 800; // gộp các lần tick liền nhau
/** Sự kiện cửa sổ: kế hoạch đã lưu vừa được ghi ngoài màn Kế hoạch (thẻ trong chat). */
export const PLAN_CHANGED = 'th:plan-changed';

/** Ghi một thao tác lên bản máy chủ MỚI NHẤT (cho nơi giữ bản sao cũ), để không làm sống lại thứ đã xoá ở màn Kế hoạch. Nối đuôi nhau. */
let outside = Promise.resolve();
export function writeOnLatest(coupleId, op) {
  const job = outside.then(async () => {
    const latest = await api.getTimeline(coupleId);
    if (!latest?.phases) return;
    const next = applyOp({ phases: latest.phases, rundown: latest.rundown || [] }, op);
    await api.putTimeline(coupleId, { phases: next.phases, rundown: next.rundown });
    window.dispatchEvent(new Event(PLAN_CHANGED));
  });
  outside = job.catch(() => {});
  return job;
}

const kindOf = (list) => (list === 'run' ? 'mốc' : 'việc');
export const lateError = (type, list, name) => {
  const k = kindOf(list);
  if (type === 'add') return `Chưa thêm được ${k} ${name}. Vui lòng thử lại.`;
  if (type === 'delete') return `Chưa xoá được ${k} ${name}. Vui lòng thử lại.`;
  return `Chưa lưu được thay đổi cho ${k} ${name}. Vui lòng thử lại.`;
};

export function usePlanStore(coupleId, initial) {
  const [doc, setDoc] = useState(initial);
  const [notices, setNotices] = useState([]);
  const [writing, setWriting] = useState(0); // lệnh sửa/xoá/thêm chưa có trả lời

  // Một đối tượng sống suốt đời màn hình: callback của lần ghi đọc nó sau nhiều lần render.
  const ref = useRef(null);
  if (ref.current == null) {
    ref.current = { base: initial, queued: [], draft: null, timer: null, chain: Promise.resolve(), writing: 0, seq: 0 };
  }
  const live = () => ref.current;

  const render = () => {
    const s = live();
    setDoc([...s.queued, s.draft || []].flat().reduce(applyOp, s.base));
  };
  const enqueue = (fn) => {
    const s = live();
    const job = s.chain.then(fn);
    s.chain = job.catch(() => {});
    return job;
  };
  const put = async (cid, ops) => {
    const s = live();
    const next = ops.reduce(applyOp, s.base);
    if (cid) await api.putTimeline(cid, { phases: next.phases, rundown: next.rundown });
    s.base = next;
  };
  const notify = (text) => {
    const id = ++live().seq;
    setNotices((n) => [...n, { id, text }]);
  };
  // Lưu thành công: mọi dòng báo đã hiện TRƯỚC khi người dùng làm thao tác đó thì mất.
  const clearUpTo = (mark) => setNotices((n) => n.filter((x) => x.id > mark));
  const dismiss = (id) => setNotices((n) => n.filter((x) => x.id !== id));

  const flush = () => {
    const s = live();
    const batch = s.draft;
    if (!batch) return;
    clearTimeout(s.timer);
    s.draft = null;
    s.queued.push(batch);
    const cid = batch[0].cid;
    enqueue(async () => {
      try {
        await put(cid, batch);
        clearUpTo(Math.max(...batch.map((op) => op.mark)));
      } catch {
        // mỗi việc/mốc một dòng báo
        new Map(batch.map((op) => [`${op.list}:${op.phId}:${op.id}`, op])).forEach((op) => notify(lateError('toggle', op.list, op.name)));
      } finally {
        s.queued.splice(s.queued.indexOf(batch), 1);
        render();
        saveEnd();
      }
    });
  };

  const toggle = (op) => {
    const s = live();
    if (!s.draft) { s.draft = []; saveBegin(); }
    s.draft.push({ ...op, type: 'toggle', cid: coupleId, mark: s.seq });
    clearTimeout(s.timer);
    s.timer = setTimeout(flush, TOGGLE_WAIT);
    render();
  };

  /** Sửa, xoá, thêm: trả true khi máy chủ đã nhận. Người gọi tự báo lỗi. */
  const submit = (op) => {
    const s = live();
    flush(); // tick đang gom đi trước, thành lệnh ghi riêng
    const mark = s.seq;
    saveBegin();
    s.writing += 1;
    setWriting(s.writing);
    return enqueue(async () => {
      try {
        await put(coupleId, [op]);
        clearUpTo(mark);
        return true;
      } catch {
        return false;
      } finally {
        s.writing -= 1;
        setWriting(s.writing);
        render();
        saveEnd();
      }
    });
  };

  const reset = (next) => { live().base = next; render(); };
  /** Lần tự lưu kế hoạch đầu tiên (chỉ gọi bên trong `exclusive`); lỗi thì thôi như trước. */
  const seed = async (next) => {
    reset(next);
    saveBegin();
    try { await put(coupleId, []); } catch { /* lần mở sau tạo lại */ } finally { saveEnd(); }
  };

  return {
    doc, notices, notify, dismiss, toggle, submit, reset, seed,
    writing: writing > 0,
    isWriting: () => live().writing > 0,
    /** Chạy `fn` sau mọi lệnh ghi đang xếp hàng; lệnh ghi mới đợi nó xong. */
    exclusive: enqueue,
  };
}
