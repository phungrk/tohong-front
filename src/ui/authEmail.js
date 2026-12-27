// Lỗi email ở bước đầu của sheet đăng nhập (T-350). Trả null nếu dùng được.
export function emailError(value) {
  const v = value.trim();
  if (!v) return 'Nhập email để tiếp tục.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Email chưa đúng định dạng, ví dụ ban@email.com.';
  return null;
}
