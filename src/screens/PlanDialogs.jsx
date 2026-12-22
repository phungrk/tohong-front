// Hộp sửa việc/mốc, hộp hỏi lại trước khi xoá và dòng báo lỗi ghi của màn Kế hoạch (T-320).
// Lớp lịch sử (Back) do màn Kế hoạch quản; ở đây chỉ lo Escape, chạm lớp tối và chạm ngoài khung.
import { useEffect, useRef } from 'react';
import { Icon } from '../ui/Icon.jsx';
import { TAGS, useDismiss } from './planSheet.js';

const BTN = { padding: '11px 12px', borderRadius: 'var(--r-md, 12px)', fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 600, cursor: 'pointer' };
const PRIMARY = { ...BTN, background: 'var(--son-500)', border: '1px solid var(--son-500)', color: '#fff' };
const QUIET = { ...BTN, background: 'transparent', border: '1px solid var(--line-200)', color: 'var(--ink-900)' };
const off = (style, disabled) => (disabled ? { ...style, opacity: 0.5, cursor: 'default' } : style);

// index.css tạo kiểu chung cho label (lưới, chữ hoa, cách dưới) và input (rộng 100%): hộp này ghi đè lại.
const PLAIN = { marginBottom: 0, gap: 0, textTransform: 'none', letterSpacing: 0 };
const LABEL = { display: 'block', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--ink-500)', marginBottom: 6 };
const INPUT = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', fontFamily: 'var(--font-ui)', color: 'var(--ink-900)',
  background: 'var(--card)', border: '1px solid var(--line-200)', borderRadius: 'var(--r-md, 12px)' };
const ERROR = { margin: '6px 0 0', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--son-700)' };
const TITLE = { margin: 0, fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 600, color: 'var(--ink-900)' };

const NAME_MAX = 120;

function useDialogFocus() {
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return ref;
}

const Backdrop = ({ onClick }) => (
  <div onClick={onClick} style={{ position: 'absolute', inset: 0, background: 'rgba(43,36,32,0.45)', touchAction: 'none' }} />
);

/**
 * @param {'việc'|'mốc'} kind
 * @param {boolean} locked  còn lệnh sửa/xoá/thêm chưa trả lời
 * @param {boolean} busy    chính hộp này đã gửi lệnh đó
 * @param {boolean} covered đang có hộp hỏi lại nằm trên
 */
export function PlanEditSheet({ kind, draft, locked, busy, covered, error, onChange, onSave, onDelete, onClose }) {
  const dismiss = useDismiss(onClose, busy, !covered);
  const ref = useDialogFocus();
  const isRun = kind === 'mốc';
  const nameOk = draft.name.trim() !== '';
  const timeOk = !isRun || draft.time !== '';
  const canSave = !locked && nameOk && timeOk;

  return (
    <div className="ov-fixed" style={{ zIndex: 499 }}>
      <Backdrop onClick={dismiss} />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="plan-edit-title" tabIndex={-1}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: 'calc(100% - 32px)', overflowY: 'auto', overscrollBehavior: 'contain',
          boxSizing: 'border-box', outline: 'none', background: 'var(--paper)', borderRadius: '22px 22px 0 0',
          boxShadow: '0 -12px 40px rgba(80,50,40,0.18)', padding: '18px 16px calc(18px + env(safe-area-inset-bottom, 0px))' }}>
        <h2 id="plan-edit-title" style={{ ...TITLE, marginBottom: 14 }}>Sửa {kind}</h2>
        <form noValidate onSubmit={(e) => { e.preventDefault(); if (canSave) onSave(); }}>
          <label style={{ ...PLAIN, display: 'block' }}>
            <span style={LABEL}>Tên {kind}</span>
            <input type="text" autoComplete="off" maxLength={NAME_MAX} value={draft.name} disabled={locked}
              onChange={(e) => onChange({ name: e.target.value })} style={INPUT} />
          </label>
          {!nameOk && <p style={ERROR}>Nhập tên {kind} trước nhé</p>}
          {isRun && (
            <>
              <label style={{ ...PLAIN, display: 'block', marginTop: 12 }}>
                <span style={LABEL}>Giờ</span>
                <input type="time" value={draft.time} disabled={locked} onChange={(e) => onChange({ time: e.target.value })} style={INPUT} />
              </label>
              {!timeOk && <p style={ERROR}>Chọn giờ</p>}
              <fieldset disabled={locked} style={{ border: 'none', margin: '12px 0 0', padding: 0 }}>
                <legend style={{ ...LABEL, padding: 0 }}>Loại</legend>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {TAGS.map((t) => (
                    <label key={t} style={{ ...PLAIN, flex: 1, display: 'flex', alignItems: 'center', gap: 6, padding: '10px', whiteSpace: 'nowrap',
                      cursor: locked ? 'default' : 'pointer', border: `1px solid ${draft.tag === t ? 'var(--son-500)' : 'var(--line-200)'}`,
                      borderRadius: 'var(--r-md, 12px)', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--ink-900)' }}>
                      <input type="radio" name="plan-tag" value={t} checked={draft.tag === t} disabled={locked}
                        onChange={() => onChange({ tag: t })} style={{ width: 18, height: 18, minHeight: 0, padding: 0, margin: 0, flexShrink: 0, accentColor: 'var(--son-500)' }} />
                      {t}
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          )}
          {error && <p role="alert" style={{ ...ERROR, marginTop: 12 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button type="button" disabled={busy} onClick={onClose} style={{ ...off(QUIET, busy), flex: 1 }}>Huỷ</button>
            <button type="submit" disabled={!canSave} style={{ ...off(PRIMARY, !canSave), flex: 1 }}>Lưu</button>
          </div>
          <button type="button" disabled={locked} onClick={onDelete}
            style={{ ...off(BTN, locked), width: '100%', marginTop: 8, background: 'transparent', border: 'none', color: 'var(--son-700)' }}>Xoá {kind}</button>
        </form>
      </div>
    </div>
  );
}

export function PlanDeleteDialog({ kind, name, locked, busy, error, onConfirm, onClose }) {
  const dismiss = useDismiss(onClose, busy);
  const ref = useDialogFocus();
  return (
    <div className="ov-fixed" style={{ zIndex: 501 }}>
      <Backdrop onClick={dismiss} />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, pointerEvents: 'none' }}>
        <div ref={ref} role="alertdialog" aria-modal="true" aria-labelledby="plan-delete-title" aria-describedby="plan-delete-desc" tabIndex={-1}
          style={{ pointerEvents: 'auto', width: '100%', maxWidth: 340, maxHeight: '100%', overflowY: 'auto', overscrollBehavior: 'contain',
            boxSizing: 'border-box', outline: 'none', background: 'var(--card)', borderRadius: 'var(--r-lg, 16px)', padding: 20, boxShadow: 'var(--shadow-lg)' }}>
          <h2 id="plan-delete-title" style={TITLE}>Xoá {kind} này?</h2>
          <p id="plan-delete-desc" style={{ margin: '8px 0 16px', fontFamily: 'var(--font-ui)', fontSize: 15, color: 'var(--ink-700)', overflowWrap: 'anywhere' }}>{name}</p>
          {error && <p role="alert" style={{ ...ERROR, margin: '0 0 12px' }}>{error}</p>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" disabled={busy} onClick={onClose} style={{ ...off(QUIET, busy), flex: 1 }}>Huỷ</button>
            <button type="button" disabled={locked} onClick={onConfirm} style={{ ...off(PRIMARY, locked), flex: 1 }}>Xoá</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Treo ngay trên khối dính đáy (gợi ý cài + thanh tab): luôn trong khung nhìn, không chiếm chỗ nên danh sách không nhảy.
// Cao tối đa 30% màn hình (nhiều dòng thì cuộn trong khung, mới nhất ở trên; ADR-209) và báo chiều cao thật
// qua onHeight để màn Kế hoạch chừa đúng chỗ ở cuối danh sách.
export function PlanNotices({ notices, onDismiss, onHeight }) {
  const ref = useRef(null);
  const shown = notices.length > 0;
  useEffect(() => {
    if (!shown) return undefined;
    const observer = new ResizeObserver(() => { if (ref.current) onHeight(ref.current.offsetHeight); });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [shown, onHeight]);
  if (!shown) return null;
  return (
    <div ref={ref} style={{ position: 'absolute', bottom: '100%', left: 0, right: 0, padding: '0 16px', maxHeight: '30dvh', overflowY: 'auto', overscrollBehavior: 'contain' }}>
      {[...notices].reverse().map((n) => (
        <div key={n.id} role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 8, padding: '10px 10px 10px 14px',
          background: 'var(--ink-900)', color: '#fff', borderRadius: 12, boxShadow: 'var(--shadow-lg)', fontFamily: 'var(--font-ui)', fontSize: 14, lineHeight: 1.45 }}>
          <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{n.text}</span>
          <button type="button" aria-label="Đóng báo" onClick={() => onDismiss(n.id)}
            style={{ background: 'none', border: 'none', padding: 4, cursor: 'pointer', display: 'flex', flexShrink: 0 }}>
            <Icon name="x" size={16} color="#fff" />
          </button>
        </div>
      ))}
    </div>
  );
}
