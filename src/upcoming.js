/* "Sắp tới" trên Trang chủ (T-321): góc nhìn chỉ đọc của kế hoạch đã lưu mà tab Kế hoạch hiện. Không tạo, không ghi gì. */
import { daysDiffVN } from './coupleView.js';

// Giai đoạn kết thúc trước ngày cưới bao nhiêu ngày (spec T-321 điều 3). Đổi nhãn hay thêm mẫu ở checklistTemplates.js thì sửa cả bảng này.
const PHASE_END = new Map([
  ['12–10 tháng trước cưới', 300], ['9–6 tháng trước cưới', 180], ['5–3 tháng trước cưới', 60],
  ['9–7.5 tháng trước cưới', 225], ['7.5–5 tháng trước cưới', 150], ['4–2.5 tháng trước cưới', 60],
  ['6–4.5 tháng trước cưới', 120], ['3.5–2.5 tháng trước cưới', 60],
  ['2–1 tháng trước cưới', 14], ['2 tuần trước cưới', 7], ['1 tuần trước – đêm trước cưới', 0],
  ['Tuần 1–2', 70], ['Tuần 3–4', 56], ['Tuần 5–6', 42], ['Tuần 7–8', 28], ['Tuần 9–10', 14], ['Tuần 11–12', 0],
]);

/** Kế hoạch đã từng được lưu trên server (chưa lưu thì không có `updated_at`, hoặc 404 → null). */
export const isSavedPlan = (doc) => !!doc?.updated_at;

/** Chữ hạn của một giai đoạn: { text, soon } hoặc null (không biết hạn). */
export function dueText(phaseLabel, weddingDate, now = Date.now()) {
  const end = PHASE_END.get(phaseLabel);
  const days = daysDiffVN(weddingDate, now);
  if (end === undefined || days == null) return null;
  const r = days - end;
  const text = r >= 7 ? `còn ${Math.floor(r / 7)} tuần` : r >= 1 ? `còn ${r} ngày` : r === 0 ? 'hạn hôm nay' : 'quá hạn';
  return { text, soon: r <= 21 };
}

/** Tối đa `max` việc chưa tick, từ giai đoạn tab Kế hoạch ghi "Đang làm" trở xuống (không có thì giai đoạn đầu tiên chưa qua). */
export function pickUpcoming(phases, max = 3) {
  const list = Array.isArray(phases) ? phases : [];
  let start = list.findIndex((p) => p.status === 'current');
  if (start < 0) start = list.findIndex((p) => p.status !== 'done');
  if (start < 0) return [];
  return list.slice(start)
    .flatMap((p) => (p.tasks || []).filter((t) => !t.done).map((t) => ({ key: `${p.id}:${t.id}`, task: t.text, phase: p.label })))
    .slice(0, max);
}
