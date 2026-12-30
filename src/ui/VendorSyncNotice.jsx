// T-355 (H5): vendor đã lưu chưa lên được, hoặc chưa đọc được từ tài khoản. Không tự tắt, không ẩn được.
import { useSyncExternalStore } from 'react';
import { subscribe, getState, retry } from '../vendorSync.js';
import { probeStorage } from '../api.js';
import { Icon } from './Icon.jsx';

const UNSENT = 'Chưa đưa được thay đổi vendor lên tài khoản. Thay đổi đang nằm trên máy này.';
const UNSENT_BLOCKED = 'Chưa đưa được thay đổi vendor lên tài khoản. Thay đổi sẽ mất khi tải lại hoặc đóng trang.';
const UNREAD = 'Chưa tải được vendor đã lưu từ tài khoản. Danh sách đang hiện có thể thiếu.';

function Notice({ text }) {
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
      <span style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--ink-700)', lineHeight: 1.4 }}>{text}</span>
      <button
        type="button"
        onClick={() => retry()}
        style={{
          background: 'none', border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0,
          fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700,
          color: 'var(--son-600)', textDecoration: 'underline', textUnderlineOffset: 2,
        }}
      >
        Thử lại
      </button>
    </div>
  );
}

export function VendorSyncNotice() {
  const { unsent, unread } = useSyncExternalStore(subscribe, getState, getState);
  return (
    <>
      {unsent && <Notice text={probeStorage() ? UNSENT_BLOCKED : UNSENT} />}
      {unread && <Notice text={UNREAD} />}
    </>
  );
}
