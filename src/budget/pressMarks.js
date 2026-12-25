/* T-336: dấu trên máy về các lần bấm vendor chưa có trả lời, để lần mở lại đối chiếu với máy chủ.
 *   pending[catId] = { base, baseList, presses }  chuỗi lần bấm của hạng mục (dạng của settleChain);
 *   late[catId]    = vendor của lần "Chốt" đã coi là chưa lưu nhưng máy chủ còn có thể lưu muộn (bỏ khi bấm vendor ở hạng mục đó). */
import { settleChain } from './vendorChain.js';

const key = (coupleId) => `th_vendor_presses_${coupleId}`; // tiền tố th_: đăng xuất xoá cùng dữ liệu tài khoản

export function readMarks(coupleId) {
  try {
    const raw = JSON.parse(localStorage.getItem(key(coupleId)) || '{}');
    return { pending: raw.pending || {}, late: raw.late || {} };
  } catch { return { pending: {}, late: {} }; }
}

/* kind = 'pending' | 'late'; value = null để xoá. */
export function writeMark(coupleId, kind, catId, value) {
  const marks = readMarks(coupleId);
  if (value) marks[kind][catId] = value;
  else if (marks[kind][catId]) delete marks[kind][catId];
  else return;
  try { localStorage.setItem(key(coupleId), JSON.stringify(marks)); } catch { /* không lưu được: mất dấu, như trước T-336 */ }
}

const onServer = (doc, catId, id) => !!(doc.categories || []).find((c) => c.id === catId)?.items?.some((it) => it.id === `vendor_${id}`);

/* Định kết quả các lần bấm còn dở từ trước khi trang bị rời (stale, chưa có ok) theo bản ngân sách máy chủ.
 * Hàng ghi chạy lần lượt, nên chỉ lần đầu tiên chưa có trả lời là có thể đã tới máy chủ; các lần sau chưa được gửi.
 * Trả về vendor của lần "Chốt" đang gửi mà máy chủ chưa lưu (còn có thể lưu muộn), nếu có. */
export function judgePresses(doc, catId, presses) {
  const open = presses.filter((p) => p.stale && p.ok === undefined);
  open.forEach((p, i) => {
    p.ok = i === 0 && (p.add ? onServer(doc, catId, p.add.id) : !onServer(doc, catId, p.id));
  });
  return open[0]?.add && !open[0].ok ? open[0].add : null;
}

/* Vendor đã ra khỏi danh sách vì một lần "bỏ" còn dở mà máy chủ đã lưu. */
export const goneIds = (presses) => presses.filter((p) => p.stale && p.unlist && p.ok).map((p) => p.id);

/* Kết quả của chuỗi khi mọi lần chưa có trả lời được coi là chưa lưu (lúc chưa đọc được ngân sách). */
export const assumeUnsaved = (chain) => settleChain({ base: chain.base, presses: chain.presses.map((p) => ({ ...p, ok: !!p.ok })) });
