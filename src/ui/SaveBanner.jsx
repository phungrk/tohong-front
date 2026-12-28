import { useState, useSyncExternalStore } from 'react';
import { subscribeStorageBlocked, isStorageBlocked, probeStorage } from '../api.js';
import { Icon } from './Icon.jsx';

/**
 * Banner cố định dưới header, nhắc guest đăng ký để lưu dữ liệu.
 * Tự ẩn sau khi user bấm X (session-only, không lưu localStorage).
 */
export function SaveBanner({ onSignIn }) {
  const [dismissed, setDismissed] = useState(false);
  // T-354: trình duyệt chặn lưu trữ thì không hứa "không mất kế hoạch" (vendor đã lưu không giữ được).
  const blocked = useSyncExternalStore(subscribeStorageBlocked, isStorageBlocked, () => false);
  if (dismissed) return null;

  return (
    <div style={{
      flexShrink: 0,
      display: 'flex', alignItems: 'center', gap: 10,
      padding: '9px 14px',
      background: 'linear-gradient(90deg, var(--son-50) 0%, #fdf4ef 100%)',
      borderBottom: '1px solid var(--son-100)',
    }}>
      <Icon name="cloud-off" size={15} color="var(--son-500)" />
      <span style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--ink-700)', lineHeight: 1.4 }}>
        Dữ liệu chưa được lưu.{' '}
        <button
          onClick={(e) => onSignIn?.('up', e.currentTarget)}
          style={{
            background: 'none', border: 'none', cursor: 'pointer', padding: 0,
            fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700,
            color: 'var(--son-600)', textDecoration: 'underline', textUnderlineOffset: 2,
          }}
        >
          Đăng ký miễn phí
        </button>
        {!blocked && ' để không mất kế hoạch cưới.'}
      </span>
      <button
        onClick={() => setDismissed(true)}
        aria-label="Ẩn thông báo"
        style={{
          background: 'none', border: 'none', cursor: 'pointer', padding: 2,
          color: 'var(--ink-400)', flexShrink: 0,
        }}
      >
        <Icon name="x" size={14} color="var(--ink-400)" />
      </button>
    </div>
  );
}

/**
 * Thông báo khi localStorage không dùng được (T-256): không ẩn được trong phiên.
 * Khi localStorage dùng được thì không hiện.
 * Đã đăng nhập (T-354): chỉ còn báo vendor đã lưu sẽ mất, không có nút.
 */
const GUEST_NOTICE = 'Trình duyệt đang chặn lưu trữ nên dữ liệu sẽ mất khi tải lại trang. Đăng ký hoặc đăng nhập bằng email ngay tại đây để chuyển hồ sơ, ngân sách, khách mời vào tài khoản. Vendor đã lưu thì không giữ được qua lần tải lại.';
const SIGNED_IN_NOTICE = 'Trình duyệt đang chặn lưu trữ nên danh sách vendor đã lưu sẽ mất khi tải lại hoặc đóng trang.';

export function StorageBlockedNotice({ onSignIn, signedIn = false }) {
  const blocked = useSyncExternalStore(subscribeStorageBlocked, signedIn ? probeStorage : isStorageBlocked, () => false);
  if (!blocked) return null;
  return (
    <div
      role="alert"
      style={{
        flexShrink: 0,
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '9px 14px',
        background: '#fff4e5',
        borderBottom: '1px solid var(--son-100)',
      }}
    >
      <Icon name="cloud-off" size={15} color="var(--son-500)" />
      <span style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--ink-700)', lineHeight: 1.4 }}>
        {signedIn ? SIGNED_IN_NOTICE : GUEST_NOTICE}
      </span>
      {!signedIn && (
        <button
          onClick={(e) => onSignIn?.('in', e.currentTarget)}
          style={{
            background: 'none', border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0,
            fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700,
            color: 'var(--son-600)', textDecoration: 'underline', textUnderlineOffset: 2,
          }}
        >
          Đăng nhập
        </button>
      )}
    </div>
  );
}
