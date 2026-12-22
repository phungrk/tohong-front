import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { Icon } from '../../ui/Icon.jsx';
import { ThreadMark } from '../../ui/atoms.jsx';
import { loadSavedContact } from '../connectContext.js';

// Ngày lịch hôm nay theo Asia/Ho_Chi_Minh (không phụ thuộc múi giờ máy).
function todayVN() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function dayNumber(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd ?? ''));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return Math.round(t.getTime() / 86400000);
}
// Số ngày lịch tới ngày cưới; null = không biết ngày cưới (thiếu, sai dạng, đã qua).
function daysUntil(weddingDate) {
  const w = dayNumber(weddingDate);
  const t = dayNumber(todayVN());
  if (w == null || t == null || w - t < 0) return null;
  return w - t;
}
const PLAN_DAYS = { m1: 30, m3: 90, m6: 180, m12: 365 };
function recommendedPlan(n) {
  if (n == null) return null;
  if (n <= 30) return 'm1';
  if (n <= 90) return 'm3';
  if (n <= 180) return 'm6';
  return 'm12';
}
// Chữ dưới gói không nói sai so với số ngày thật (thời hạn gói nhỏ hơn N hoặc không biết N → chữ trung tính).
function frameFor(p, n) {
  if (n != null && PLAN_DAYS[p.id] >= n) return p.frame;
  return p.id === 'm6' ? p.frame : `Dùng trong ${p.months} tháng`;
}

const PLANS = [
  { id: 'm1',  months: 1,  price: 99,  perMo: 99, frame: 'Cận ngày, cần gấp',          tag: null,             save: null },
  { id: 'm3',  months: 3,  price: 249, perMo: 83, frame: 'Đủ đồng hành tới ngày cưới', tag: null,             save: '-16%' },
  { id: 'm6',  months: 6,  price: 399, perMo: 67, frame: 'Lên kế hoạch trọn vẹn',      tag: null,             save: '-33%' },
  { id: 'm12', months: 12, price: 599, perMo: 50, frame: 'Từ dạm ngõ đến ngày cưới',   tag: 'Tiết kiệm nhất', save: '-50%' },
];
export { PLANS };

function fmtVnd(thousands) { return (thousands * 1000).toLocaleString('vi-VN') + 'đ'; }

const VALUE_PROPS = [
  { icon: 'messages-square', title: 'Trò chuyện không giới hạn', sub: 'Hỏi bất cứ điều gì về đám cưới, bất cứ lúc nào' },
  { icon: 'sparkles',        title: 'Gợi ý thông minh',          sub: 'Tối ưu ngân sách, gợi ý vendor hợp lịch & gu của bạn' },
  { icon: 'bell-ring',       title: 'Nhắc việc tự động',          sub: 'Tơ Hồng theo dõi deadline và nhắc đúng lúc' },
  { icon: 'heart-handshake', title: 'Đồng hành tận tâm',          sub: 'Như một wedding planner riêng, trong túi bạn' },
];

function PlanRow({ p, selected, onSelect, rec, frame }) {
  const tag = rec ? 'Hợp với bạn' : (p.id === 'm12' ? 'Tiết kiệm nhất' : null);
  return (
    <button onClick={onSelect} style={{ position: 'relative', width: '100%', textAlign: 'left', cursor: 'pointer',
      background: selected ? 'var(--son-50)' : 'var(--card)',
      border: `1.5px solid ${selected ? 'var(--son-400)' : 'var(--line-200)'}`,
      borderRadius: 'var(--r-lg)', padding: '13px 14px', display: 'flex', alignItems: 'center', gap: 12,
      boxShadow: selected ? 'var(--shadow-rose)' : 'none', transition: 'all .15s ease' }}>
      <span style={{ width: 22, height: 22, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: selected ? 'var(--son-500)' : 'var(--card)',
        border: `2px solid ${selected ? 'var(--son-500)' : 'var(--line-300)'}` }}>
        {selected && <Icon name="check" size={12} color="#fff" sw={3} />}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600, color: 'var(--ink-900)' }}>{p.months} tháng</span>
          {tag && (
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, letterSpacing: '0.03em',
              color: rec ? 'var(--son-700)' : 'var(--kim-700)',
              background: rec ? 'var(--son-100)' : 'var(--kim-50)',
              border: `1px solid ${rec ? 'var(--son-200)' : 'var(--kim-200)'}`,
              borderRadius: 999, padding: '2px 8px' }}>{tag}</span>
          )}
        </div>
        <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)', marginTop: 2 }}>{frame}</div>
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700, color: 'var(--ink-900)', fontVariantNumeric: 'tabular-nums' }}>{fmtVnd(p.price)}</div>
        <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)', marginTop: 1 }}>
          ~{fmtVnd(p.perMo)}/th{p.save ? ` · ${p.save}` : ''}
        </div>
      </div>
    </button>
  );
}

export function ScreenPaywall({ onConfirm, onTrial, onClose, trialUsed, unlocking = false, error = '', pending = null, viewer = false, coupleId = null }) {
  const [userSel, setUserSel] = useState(null); // lựa chọn của người dùng luôn thắng gợi ý
  const [weddingDate, setWeddingDate] = useState(null);
  useEffect(() => {
    if (!coupleId) return undefined;
    let alive = true;
    api.getSummary(coupleId)
      .then((s) => { if (alive) setWeddingDate(s?.profile?.wedding_date ?? null); })
      .catch(() => {});
    return () => { alive = false; };
  }, [coupleId]);
  const days = daysUntil(weddingDate);
  const recId = recommendedPlan(days);
  const sel = userSel ?? recId ?? 'm3';
  const setSel = setUserSel;
  const recPlan = PLANS.find((p) => p.id === recId);
  const [changeFrom, setChangeFrom] = useState(null); // yêu cầu đang chờ mà người dùng muốn đổi gói
  const changing = pending != null && changeFrom === pending; // yêu cầu mới (đổi gói xong) → về màn chờ
  const [contact, setContact] = useState(() => { const c = loadSavedContact(); return c.phone || c.zalo; });
  const plan = PLANS.find((p) => p.id === sel);
  // Đã có yêu cầu nâng cấp đang chờ → hiện trạng thái chờ thay vì danh sách gói (chọn lại gói vẫn được).
  if (pending && !changing) {
    return (
      <ScreenUpgradePending
        pending={pending}
        trialUsed={trialUsed}
        viewer={viewer}
        onTrial={onTrial}
        onBack={onClose}
        onChange={() => { setUserSel(pending.plan); setChangeFrom(pending); }}
        error={error}
      />
    );
  }
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: 'var(--paper)' }}>
      {/* hero */}
      <div style={{ flexShrink: 0, position: 'relative', padding: '46px 18px 18px', overflow: 'hidden',
        background: 'linear-gradient(160deg, var(--son-50) 0%, #fdf2ec 55%, var(--kim-50) 100%)', borderBottom: '1px solid var(--son-100)' }}>
        <button type="button" onClick={onClose} aria-label="Đóng màn gói" style={{ position: 'absolute', top: 3, right: 3, width: 44, height: 44,
          display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
          <Icon name="x" size={22} color="var(--ink-400)" />
        </button>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
          <div style={{ width: 54, height: 54, borderRadius: '50%', background: 'var(--card)', border: '1px solid var(--son-100)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--shadow-gold)' }}>
            <ThreadMark size={32} />
          </div>
        </div>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 600, color: 'var(--ink-900)', textAlign: 'center', lineHeight: 1.15 }}>Mở khóa Tơ Hồng AI</div>
        <div style={{ fontFamily: 'var(--font-body)', fontSize: 16, color: 'var(--ink-500)', textAlign: 'center', marginTop: 6, lineHeight: 1.5, maxWidth: 300, marginLeft: 'auto', marginRight: 'auto' }}>
          Mọi tính năng khác <b style={{ color: 'var(--sage-500)' }}>miễn phí trọn đời</b>. Chỉ trợ lý trò chuyện AI cần mở khóa — trả một lần theo thời gian, không tự động gia hạn. Tơ Hồng sẽ hướng dẫn hai bạn chuyển khoản.
        </div>
      </div>

      {/* scroll body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 16px 8px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 11, marginBottom: 18 }}>
          {VALUE_PROPS.map((v) => (
            <div key={v.icon} style={{ display: 'flex', gap: 11, alignItems: 'flex-start' }}>
              <span style={{ width: 34, height: 34, borderRadius: 'var(--r-sm)', flexShrink: 0, background: 'var(--son-50)', border: '1px solid var(--son-100)',
                display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={v.icon} size={17} color="var(--son-500)" />
              </span>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, color: 'var(--ink-900)' }}>{v.title}</div>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)', marginTop: 1, lineHeight: 1.4 }}>{v.sub}</div>
              </div>
            </div>
          ))}
        </div>

        {days != null && (
        <div style={{ display: 'flex', gap: 9, alignItems: 'center', padding: '11px 13px', background: 'var(--kim-50)',
          border: '1px solid var(--kim-200)', borderRadius: 'var(--r-md)', marginBottom: 14 }}>
          <Icon name="calendar-heart" size={18} color="var(--kim-600)" />
          <span style={{ flex: 1, fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--ink-900)', lineHeight: 1.45 }}>
            {days === 0 ? <>Đám cưới diễn ra <b>hôm nay</b></> : <>Đám cưới còn <b>{days} ngày</b></>}
            {' — '}gói <b>{recPlan.months} tháng</b>{PLAN_DAYS[recId] >= days ? ' là đủ để Tơ Hồng đồng hành tới tận ngày cưới.' : ' là gói dài nhất, hợp với thời gian còn lại.'}
          </span>
        </div>
        )}

        <div className="ds-label" style={{ marginBottom: 9 }}>Chọn thời gian sử dụng</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {PLANS.map((p) => <PlanRow key={p.id} p={p} selected={sel === p.id} onSelect={() => setSel(p.id)} rec={p.id === recId} frame={frameFor(p, days)} />)}
        </div>
        <div style={{ height: 8 }} />
      </div>

      {/* sticky CTA */}
      <div style={{ flexShrink: 0, borderTop: '1px solid var(--line-100)', background: 'var(--paper)', padding: '12px 16px 20px' }}>
        {!trialUsed && (
          <div onClick={onTrial} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '11px 14px', marginBottom: 10, cursor: 'pointer',
            background: 'var(--sage-50)', border: '1.5px dashed rgba(94,140,106,0.4)', borderRadius: 'var(--r-lg)', transition: 'all .14s ease' }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(94,140,106,0.1)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--sage-50)')}>
            <span style={{ width: 34, height: 34, borderRadius: 'var(--r-sm)', flexShrink: 0, background: 'rgba(94,140,106,0.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="refresh-cw" size={16} color="var(--sage-500)" />
            </span>
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 700, color: 'var(--sage-500)' }}>Thử thêm 3 lượt · miễn phí</div>
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)', marginTop: 1 }}>1 lần duy nhất · không cần thanh toán</div>
            </div>
            <Icon name="chevron-right" size={15} color="var(--sage-500)" />
          </div>
        )}

        {error && (
          <div role="alert" style={{ marginBottom: 9, fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--son-700)', textAlign: 'center' }}>
            {error}
          </div>
        )}
        {viewer ? (
          <div style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--ink-500)', textAlign: 'center', lineHeight: 1.5, padding: '4px 8px 2px' }}>
            Tài khoản của bạn đang ở chế độ chỉ xem. Nhờ người quản lý cặp đôi chọn gói giúp nhé.
          </div>
        ) : (
          <>
            <input value={contact} onChange={(e) => setContact(e.target.value)} type="tel" inputMode="tel" maxLength={40}
              aria-label="Số điện thoại hoặc Zalo (không bắt buộc)" placeholder="SĐT hoặc Zalo (không bắt buộc)"
              style={{ width: '100%', boxSizing: 'border-box', marginBottom: 9, fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--ink-900)',
                background: 'var(--card)', border: '1px solid var(--line-200)', borderRadius: 'var(--r-md)', padding: '10px 13px', outline: 'none' }} />
            <button disabled={unlocking} onClick={() => onConfirm(plan, contact.trim())} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9,
              fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700, color: 'var(--fg-on-primary)', background: 'var(--son-500)',
              border: 'none', borderRadius: 'var(--r-pill)', padding: '15px 0', cursor: unlocking ? 'wait' : 'pointer',
              opacity: unlocking ? 0.7 : 1, boxShadow: 'var(--shadow-rose)' }}>
              {unlocking ? 'Đang gửi yêu cầu…' : `Chọn gói ${plan.months} tháng · ${fmtVnd(plan.price)}`}
            </button>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10 }}>
              <Icon name="message-circle" size={13} color="var(--ink-400)" />
              <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)' }}>Tơ Hồng liên hệ hướng dẫn chuyển khoản · không tự gia hạn</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function ScreenUpgradePending({ pending, trialUsed, viewer, onTrial, onBack, onChange, error = '' }) {
  const p = PLANS.find((x) => x.id === pending.plan) || PLANS[1];
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: 'var(--paper)' }}>
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 28px', textAlign: 'center' }}>
        <div style={{ position: 'relative', marginBottom: 22 }}>
          <div style={{ width: 88, height: 88, borderRadius: '50%', background: 'var(--son-50)', border: '2px solid var(--son-200)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--shadow-gold)' }}>
            <ThreadMark size={50} />
          </div>
          <div style={{ position: 'absolute', bottom: -2, right: -2, width: 32, height: 32, borderRadius: '50%', background: 'var(--kim-400)',
            border: '3px solid var(--paper)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="clock" size={16} color="#3a2c0c" sw={2.5} />
          </div>
        </div>

        <div data-testid="upgrade-pending-title" style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 600, color: 'var(--ink-900)', lineHeight: 1.25 }}>
          Chờ Tơ Hồng hướng dẫn thanh toán
        </div>
        <div style={{ fontFamily: 'var(--font-body)', fontSize: 16, color: 'var(--ink-500)', lineHeight: 1.6, marginTop: 10, maxWidth: 300 }}>
          Tơ Hồng đã nhận yêu cầu của hai bạn và sẽ liên hệ để hướng dẫn chuyển khoản. Trong lúc chờ, hai bạn vẫn dùng thử bình thường nhé.
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 18, padding: '9px 15px', background: 'var(--card)',
          border: '1px solid var(--line-200)', borderRadius: 'var(--r-pill)', boxShadow: 'var(--shadow-xs)' }}>
          <Icon name="receipt-text" size={15} color="var(--ink-400)" />
          <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--ink-600)' }}>
            Gói {p.months} tháng · {fmtVnd(pending.price_k ?? p.price)}
          </span>
        </div>

        {!trialUsed && (
          <div onClick={onTrial} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '11px 14px', marginTop: 22, cursor: 'pointer', textAlign: 'left',
            background: 'var(--sage-50)', border: '1.5px dashed rgba(94,140,106,0.4)', borderRadius: 'var(--r-lg)', maxWidth: 320 }}>
            <Icon name="refresh-cw" size={16} color="var(--sage-500)" />
            <div style={{ flex: 1 }}>
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 700, color: 'var(--sage-500)' }}>Thử thêm 3 lượt · miễn phí</div>
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)', marginTop: 1 }}>1 lần duy nhất · không cần thanh toán</div>
            </div>
          </div>
        )}
        {error && <div role="alert" style={{ marginTop: 12, fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--son-700)' }}>{error}</div>}
      </div>

      <div style={{ flexShrink: 0, padding: '12px 16px 24px' }}>
        <button onClick={onBack} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700, color: 'var(--fg-on-primary)', background: 'var(--son-500)',
          border: 'none', borderRadius: 'var(--r-pill)', padding: '15px 0', cursor: 'pointer', boxShadow: 'var(--shadow-rose)' }}>
          <Icon name="message-circle" size={18} color="#fff" sw={2.2} /> Quay lại trò chuyện
        </button>
        {!viewer && (
          <button onClick={onChange} style={{ width: '100%', marginTop: 8, fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600,
            color: 'var(--ink-700)', background: 'transparent', border: 'none', padding: '10px 0', cursor: 'pointer' }}>
            Chọn lại gói khác
          </button>
        )}
      </div>
    </div>
  );
}
