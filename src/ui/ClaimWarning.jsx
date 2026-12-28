// Cảnh báo gộp lỗi trên trình duyệt chặn lưu trữ (T-354): không nút ẩn, không tự tắt, mất khi tải lại hoặc đăng xuất.
// Ghim trên cùng; báo chiều cao ra --claim-h để tờ phủ và header dính lùi xuống dưới (index.css).
import { useLayoutEffect, useRef } from 'react';

export function ClaimWarning() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--claim-h', `${ref.current.offsetHeight}px`);
    measure();
    root.classList.add('claim-warned');
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      root.classList.remove('claim-warned');
      root.style.removeProperty('--claim-h');
    };
  }, []);
  return (
    <div ref={ref} className="claim-warn" role="alert">
      Chưa chuyển được dữ liệu bạn nhập trước khi đăng nhập vào tài khoản. Dữ liệu đó sẽ mất khi tải lại hoặc đóng trang.
    </div>
  );
}
