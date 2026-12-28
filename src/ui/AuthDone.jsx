// Màn "xong" sau đăng ký / đăng nhập trong sheet (T-353, spec T-352). Cùng vỏ với AuthSheet.
import { useEffect, useRef, useState } from 'react';
import { isLeaving, useHistoryLayer } from '../nav.js';
import { useOutsideFrameDismiss } from './useOutsideFrameDismiss.js';
import { useDialogKeys } from './useDialogKeys.js';
import { Icon } from './Icon.jsx';
import { Thread } from './atoms.jsx';
import { AUTH_DIALOG_NAME, readDone, dropDone } from './authDone.js';

const DONE = {
  up: ['Đã lưu kế hoạch của hai bạn', 'Từ giờ ngân sách, khách mời và vendor đã lưu sẽ theo bạn trên mọi thiết bị.'],
  in: ['Mừng bạn trở lại', 'Kế hoạch cưới của hai bạn đã sẵn sàng.'],
};

// Hiện đủ lâu thì tải lại không hiện nữa. Không bỏ dấu ngay lúc dựng: trang có thể tự tải lại liền sau đăng nhập.
const SEEN_MS = 1500;

export function AuthDone({ sessionId }) {
  const [done, setDone] = useState(() => {
    const mark = readDone();
    return mark && mark.id === sessionId ? mark : null;
  });
  if (!done || isLeaving()) return null;
  const close = () => {
    if (isLeaving()) return; // lớp bị gỡ vì trang sắp tải lại, không phải người dùng đóng
    dropDone();
    setDone(null);
  };
  return <DoneSheet copy={DONE[done.up ? 'up' : 'in']} onClose={close} />;
}

function DoneSheet({ copy: [title, desc], onClose }) {
  const sheetRef = useRef(null);
  const ctaRef = useRef(null);
  const downOnScrim = useRef(false);
  useHistoryLayer(true, onClose);
  useDialogKeys(sheetRef, onClose);
  useOutsideFrameDismiss(() => {});

  useEffect(() => {
    ctaRef.current.focus({ preventScroll: true });
    const seen = setTimeout(() => { if (!isLeaving()) dropDone(); }, SEEN_MS);
    return () => clearTimeout(seen);
  }, []);

  return (
    <div
      className="auth-overlay"
      onPointerDown={(e) => { downOnScrim.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (downOnScrim.current && e.target === e.currentTarget) onClose(); }}
    >
      <div ref={sheetRef} className="auth-sheet" role="dialog" aria-modal="true" aria-label={AUTH_DIALOG_NAME}>
        <div className="auth-close-rail">
          <button type="button" className="auth-close" aria-label="Đóng" onClick={onClose}>
            <Icon name="x" size={19} color="var(--ink-500)" sw={2.1} />
          </button>
        </div>
        <div className="auth-handle" />
        <div className="auth-done">
          <span className="auth-done-check"><Icon name="check" size={27} sw={2.4} /></span>
          <h2>{title}</h2>
          <p>{desc}</p>
        </div>
        <div className="auth-thread"><Thread /></div>
        <button ref={ctaRef} type="button" className="auth-done-cta" onClick={onClose}>Tiếp tục lên kế hoạch</button>
      </div>
    </div>
  );
}
