/* T-319: số khách dự kiến do người dùng gõ. Hợp lệ = chỉ chữ số (sau khi bỏ khoảng trắng đầu cuối), từ 1 đến 2000. */
export const GUESTS_ERROR = 'Nhập số khách từ 1 đến 2000';
export function parseGuests(text) {
  const t = String(text ?? '').trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 2000 ? n : null;
}
