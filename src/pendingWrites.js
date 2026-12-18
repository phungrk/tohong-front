/* Đếm các lần ghi lên server đang chờ (gộp 800ms hoặc đã gửi chưa có phản hồi).
 * Dùng chung: "Tìm vendor" đợi lưu xong rồi mới đọc số đã lưu (T-182); Trang chủ đợi lưu xong rồi mới tải số liệu (T-290). */
let pending = 0;
const waiters = [];

export const saveBegin = () => { pending += 1; };
export const saveEnd = () => {
  pending = Math.max(0, pending - 1);
  if (pending === 0) waiters.splice(0).forEach((r) => r());
};
export const whenSaved = () => new Promise((resolve) => (pending === 0 ? resolve() : waiters.push(resolve)));
