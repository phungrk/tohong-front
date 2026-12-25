/* T-317: MỘT hàng ghi dự toán cho mọi lần ghi từ màn Ngân sách (vendor, thanh, mục con, Reset).
 * Các lần ghi chạy lần lượt theo thứ tự bấm, mỗi lần đọc kết quả lần trước rồi mới ghi. Hàng sống ngoài component nên rời màn không mất thứ tự.
 * job = { run(): Promise<bản đã ghi | null>, done?(ok), patch?: {before, after} (sửa trên màn), hides?: [khoá "catId/itemId"], shows?: khoá } */
import { saveBegin, saveEnd } from '../pendingWrites.js';

export function createWriteQueue() {
  const jobs = [];
  const listeners = new Set();
  const flushers = new Set();
  const dirtyChecks = new Set();
  let tail = Promise.resolve();
  const emit = (doc = null) => [...listeners].forEach((fn) => fn(doc));

  const queue = {
    version: 0, // tăng sau mỗi lần ghi thành công: bản GET bắt đầu trước đó là bản cũ
    subscribe(fn) { listeners.add(fn); fn(null); return () => listeners.delete(fn); }, // gọi ngay để nhận trạng thái hiện tại
    // Sửa trên màn đang chờ gộp (800ms) phải vào hàng trước thao tác bấm sau nó.
    addFlusher(fn) { flushers.add(fn); return () => flushers.delete(fn); },
    flush() { [...flushers].forEach((fn) => fn()); },
    // T-336: số trên màn chưa lưu được (không còn việc trong hàng) do màn tự báo.
    addDirty(fn) { dirtyChecks.add(fn); return () => dirtyChecks.delete(fn); },
    unsaved: () => jobs.length > 0 || flushers.size > 0 || [...dirtyChecks].some((fn) => fn()),
    pendingPatches: () => jobs.filter((j) => j.patch).map((j) => j.patch),
    // Khoản đã huỷ còn chờ ghi: ẩn khỏi màn ngay (một lần chốt lại xếp sau thì hiện lại).
    hidden() {
      const out = new Set();
      for (const j of jobs) {
        (j.hides || []).forEach((k) => out.add(k));
        if (j.shows) out.delete(j.shows);
      }
      return out;
    },
    push(job) {
      jobs.push(job);
      saveBegin();
      emit();
      tail = tail.then(async () => {
        let doc = null;
        let ok = true;
        try { doc = await job.run(); } catch { ok = false; }
        jobs.splice(jobs.indexOf(job), 1);
        if (ok) queue.version += 1;
        try { job.done?.(ok); emit(ok ? doc : null); } catch (e) { console.error(e); } finally { saveEnd(); }
      });
      return tail;
    },
  };
  return queue;
}

const queues = new Map();

// T-336: còn thay đổi ngân sách chưa lưu thì trình duyệt hỏi trước khi rời trang.
// `leaving`: trang đang bị bỏ, yêu cầu bị trình duyệt huỷ lúc này không phải kết quả của lần ghi.
let leaving = false;
export const pageLeaving = () => leaving;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (![...queues.values()].some((q) => q.unsaved())) return;
    e.preventDefault();
    e.returnValue = '';
  });
  window.addEventListener('pagehide', () => { leaving = true; });
  window.addEventListener('pageshow', () => { leaving = false; });
}

export function budgetQueue(coupleId) {
  if (!queues.has(coupleId)) queues.set(coupleId, createWriteQueue());
  return queues.get(coupleId);
}
