// Dùng chung cho các hộp của màn Kế hoạch (sửa, hỏi lại, thêm việc, thêm mốc).
import { useEffect, useRef } from 'react';
import { useOutsideFrameDismiss } from '../ui/useOutsideFrameDismiss.js';

export const TAGS = ['Lễ', 'Tiệc', 'Di chuyển'];

// busy = hộp này vừa gửi lệnh ghi và đang chờ: Escape, lớp tối, ngoài khung không đóng (Back vẫn đóng).
export function useDismiss(onClose, busy, active = true) {
  const dismiss = () => { if (!busy) onClose(); };
  const ref = useRef(dismiss);
  useEffect(() => { ref.current = dismiss; });
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !e.isComposing) ref.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
  useOutsideFrameDismiss(dismiss, active);
  return dismiss;
}
