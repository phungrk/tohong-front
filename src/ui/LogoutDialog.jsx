// Hộp xác nhận đăng xuất (T-287 Q2) + dòng báo lỗi/dòng báo dữ liệu dùng thử đã bị xoá.
import { useEffect, useState } from 'react';
import { unsentAnything, flush } from '../vendorSync.js';
import { NOTICE_KEY, NOTICE_MS } from '../signout.js';

const FRAME = { left: 'var(--ov-l, 0px)', right: 'var(--ov-l, 0px)' };

export function LogoutDialog({ busy, onConfirm, onCancel }) {
  // T-355 (H6): còn thay đổi vendor chưa lên thì nói ngay; thử gửi trong lúc hộp mở, gửi hết thì dòng này mất.
  const [waiting, setWaiting] = useState(unsentAnything);
  useEffect(() => {
    if (!unsentAnything()) return;
    flush().then(() => setWaiting(unsentAnything()));
  }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  const btn = {
    flex: 1, padding: '11px 12px', borderRadius: 'var(--r-md, 12px)', fontSize: 15, fontWeight: 600,
    cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
  };
  return (
    <div
      style={{ position: 'fixed', top: 0, bottom: 0, ...FRAME, zIndex: 9000, background: 'rgba(43,36,32,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="logout-title" aria-describedby="logout-desc"
        style={{ width: '100%', maxWidth: 340, background: 'var(--card)', borderRadius: 'var(--r-lg, 16px)', padding: 20, boxShadow: 'var(--shadow-lg)' }}>
        <h2 id="logout-title" style={{ margin: '0 0 8px', fontSize: 18 }}>Đăng xuất khỏi Tơ Hồng?</h2>
        <p id="logout-desc" style={{ margin: '0 0 16px', fontSize: 14, lineHeight: 1.5, color: 'var(--ink-600)' }}>
          Danh sách nhà cung cấp đã lưu trên máy này sẽ bị xoá. Danh sách trong tài khoản và kế hoạch cưới vẫn còn, đăng nhập lại là thấy.
          {waiting && <span style={{ display: 'block', marginTop: 8, color: 'var(--ink-900)', fontWeight: 600 }}>Còn thay đổi vendor chưa đưa lên tài khoản. Đăng xuất bây giờ sẽ mất thay đổi đó.</span>}
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" disabled={busy} onClick={onCancel}
            style={{ ...btn, background: 'transparent', border: '1px solid var(--line-200)', color: 'var(--ink-900)' }}>Huỷ</button>
          <button type="button" disabled={busy} onClick={onConfirm}
            style={{ ...btn, background: 'var(--son-500)', border: '1px solid var(--son-500)', color: '#fff' }}>
            {busy ? 'Đang đăng xuất…' : 'Xác nhận đăng xuất'}
          </button>
        </div>
      </div>
    </div>
  );
}

const TOAST = {
  position: 'fixed', top: 12, zIndex: 10001, margin: '0 auto', maxWidth: 'calc(100vw - 24px)', width: 340,
  background: 'var(--ink-900, #2b2420)', color: '#fff', borderRadius: 12, padding: '10px 14px', fontSize: 14, lineHeight: 1.45,
  boxShadow: 'var(--shadow-lg)',
};
const TOAST_WRAP = { position: 'fixed', top: 0, ...FRAME, zIndex: 10001, display: 'flex', justifyContent: 'center', pointerEvents: 'none' };

// Báo lỗi tạm thời, không chặn thao tác bên dưới (người dùng vẫn đăng nhập và phải dùng tiếp được app).
export function SignOutFailedNotice({ onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 6000);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div style={TOAST_WRAP}>
      <div role="alert" style={{ ...TOAST, position: 'static', marginTop: 12 }}>
        Chưa đăng xuất được. Anh chị thử lại giúp em nhé.
      </div>
    </div>
  );
}

// Đọc cờ; trả mốc hết hạn (ms) hoặc null. Lần đầu thấy cờ 'pending' thì ghi mốc hiện (idempotent, an toàn với StrictMode).
function readNoticeDeadline() {
  try {
    const raw = sessionStorage.getItem(NOTICE_KEY);
    if (raw == null) return null;
    let t0 = Number(raw);
    if (!(t0 > 1e12)) { t0 = Date.now(); sessionStorage.setItem(NOTICE_KEY, String(t0)); }
    if (t0 + NOTICE_MS - Date.now() <= 0) { sessionStorage.removeItem(NOTICE_KEY); return null; }
    return t0 + NOTICE_MS;
  } catch { return null; }
}

export function GuestDropNotice() {
  const [deadline] = useState(readNoticeDeadline);
  const [show, setShow] = useState(deadline != null);
  useEffect(() => {
    if (deadline == null) return undefined;
    const timer = setTimeout(() => {
      try { sessionStorage.removeItem(NOTICE_KEY); } catch { /* ignore */ }
      setShow(false);
    }, Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [deadline]);
  if (!show) return null;
  return (
    <div style={TOAST_WRAP}>
      <div role="alert" style={{ ...TOAST, position: 'static', marginTop: 12, pointerEvents: 'auto' }}>
        Dữ liệu dùng thử chưa gộp được đã bị xoá khỏi máy này. Anh chị đăng nhập lại là thấy dữ liệu trong tài khoản.
      </div>
    </div>
  );
}
