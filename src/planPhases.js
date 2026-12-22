/* Giai đoạn của Kế hoạch theo ngày cưới (T-320 H8). Chỉ tính lúc hiển thị, không ghi vào kế hoạch đã lưu.
 * Back giữ cùng quy tắc ở lib/planPhases.js (chat thêm việc): sửa ở đây thì sửa cả bên đó. */
import { daysDiffVN } from './coupleView.js';

// Giai đoạn kết thúc trước ngày cưới bao nhiêu ngày. Đổi nhãn hay thêm mẫu ở checklistTemplates.js thì sửa cả bảng này.
export const PHASE_END = new Map([
  ['12–10 tháng trước cưới', 300], ['9–6 tháng trước cưới', 180], ['5–3 tháng trước cưới', 60],
  ['9–7.5 tháng trước cưới', 225], ['7.5–5 tháng trước cưới', 150], ['4–2.5 tháng trước cưới', 60],
  ['6–4.5 tháng trước cưới', 120], ['3.5–2.5 tháng trước cưới', 60],
  ['2–1 tháng trước cưới', 14], ['2 tuần trước cưới', 7], ['1 tuần trước – đêm trước cưới', 0],
  ['Tuần 1–2', 70], ['Tuần 3–4', 56], ['Tuần 5–6', 42], ['Tuần 7–8', 28], ['Tuần 9–10', 14], ['Tuần 11–12', 0],
  ['Sau cưới', -Infinity],
]);

/** Giai đoạn kèm trạng thái để hiển thị. Chưa có ngày cưới hoặc có tên ngoài bảng: giữ trạng thái đã lưu. */
export function viewPhases(phases, weddingDate, now = Date.now()) {
  const days = daysDiffVN(weddingDate, now);
  if (days == null || !phases.every((p) => PHASE_END.has(p.label))) return phases;
  let current = false;
  return phases.map((p) => {
    let status = 'upcoming';
    if (days <= PHASE_END.get(p.label)) status = 'done';
    else if (!current) { status = 'current'; current = true; }
    return { ...p, status };
  });
}
