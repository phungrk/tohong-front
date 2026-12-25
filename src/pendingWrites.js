/* Đếm các lần ghi lên server đang chờ (gộp 800ms hoặc đã gửi chưa có phản hồi).
 * Dùng chung: "Tìm vendor" đợi lưu xong rồi mới đọc số đã lưu (T-182); Trang chủ đợi lưu xong rồi mới tải số liệu (T-290). */
let pending = 0;
const waiters = [];
const listeners = new Set();

export const saveBegin = () => { pending += 1; };
export const saveEnd = () => {
  pending = Math.max(0, pending - 1);
  if (pending === 0) {
    waiters.splice(0).forEach((r) => r());
    listeners.forEach((f) => f());
  }
};
/** Gọi `fn` mỗi lần hàng ghi vừa cạn (kể cả lần ghi lỗi); trả hàm huỷ. Trang chủ dùng để đọc lại kế hoạch vừa được lưu (T-321). */
export const onAllSaved = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const whenSaved = () => new Promise((resolve) => (pending === 0 ? resolve() : waiters.push(resolve)));
