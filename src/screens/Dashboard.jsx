import { useState, useEffect, useCallback, useRef } from 'react';
import { Icon } from '../ui/Icon.jsx';
import { fmtTr } from '../ui/priceText.js';
import { useHistoryLayer } from '../nav.js';
import { AIButton } from '../ui/AIButton.jsx';
import { ThreadMark, Thread } from '../ui/atoms.jsx';
import { OBCalendar } from './Onboarding.jsx';
import { api } from '../api.js';
import { useShowAfter, SkelRegion, SkelHold, LoadError } from '../ui/Skel.jsx';
import { track } from '../analytics.js';
import { InviteSheet } from './InviteSheet.jsx';
import { useVendorCtx, VENDOR_CATEGORIES } from './VendorCtx.jsx';
import { whenSaved, onAllSaved } from '../pendingWrites.js';
import { daysUntilVN, todayVN, isPastDay } from '../coupleView.js';
import { isSavedPlan, dueText, pickUpcoming } from '../upcoming.js';
import { viewPhases } from '../planPhases.js';

const pad2 = (n) => String(n).padStart(2, '0');

const EMPTY = {
  bride: 'Cô dâu', groom: 'Chú rể', date: null, dateRaw: null,
  daysLeft: null, totalDays: 0, doneDays: 0,
  budget: { total_tr: 0, spent_tr: 0, over: false },
  guests: { yes: 0, pending: 0, no: 0, total: 0, capacity: 0 },
  timeline: { done: 0, total: 0 },
  vendors: { confirmed: 0, shortlisted: 0, empty: 0, total: 0, category_ids: null },
};

function fmtDate(iso) {
  if (!iso) return null;
  // Take only the date part to avoid timezone shifts (ISO: "YYYY-MM-DD...")
  const datePart = String(iso).split('T')[0];
  const [y, m, d] = datePart.split('-');
  if (!y || !m || !d || isNaN(+y) || isNaN(+m) || isNaN(+d)) return null;
  return `${d.padStart(2, '0')}.${m.padStart(2, '0')}.${y}`;
}

function DBCountdown({ data, onDateSave, pastNote = null }) {
  const [editing, setEditing] = useState(false);
  useHistoryLayer(editing, () => setEditing(false));
  const [saving, setSaving] = useState(false);
  const pct = data.totalDays > 0 ? Math.round((data.doneDays / data.totalDays) * 100) : 0;
  const canEdit = !!onDateSave;

  const [initY, initM, initD] = (() => {
    if (data.dateRaw) {
      const [y, m, d] = data.dateRaw.split('-').map(Number);
      return [y, m, d];
    }
    const today = todayVN();
    return [today.y, today.m, today.d];
  })();

  const handleConfirm = async (d, m, y) => {
    setEditing(false);
    setSaving(true);
    try { await onDateSave(`${y}-${pad2(m)}-${pad2(d)}`); } finally { setSaving(false); }
  };

  return (
    <>
    <div style={{ background: 'linear-gradient(135deg,var(--son-50) 0%,#fdf2ed 100%)', border: '1px solid var(--son-100)',
      borderRadius: 'var(--r-lg)', padding: '16px 18px 14px', overflow: 'hidden' }}>
      <Thread w="100%" mb={12} />
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 52, fontWeight: 600, color: 'var(--son-600)',
            lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{data.daysLeft ?? '—'}</div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 14, color: 'var(--son-400)', marginTop: 3 }}>ngày nữa</div>
        </div>
        <div style={{ textAlign: 'right', paddingTop: 4 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 600, color: 'var(--ink-900)', lineHeight: 1.1 }}>
            {data.bride} &amp; {data.groom}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, justifyContent: 'flex-end', marginTop: 5, position: 'relative' }}>
            <Icon name={saving ? 'loader' : 'calendar-heart'} size={13} color="var(--son-400)" />
            <button
              onClick={canEdit ? () => setEditing(true) : undefined}
              title={canEdit ? 'Chỉnh sửa ngày cưới' : undefined}
              style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--son-500)',
                background: 'none', border: 'none', padding: '4px 0',
                cursor: canEdit ? 'pointer' : 'default',
                textDecoration: canEdit ? 'underline dotted' : 'none',
                textUnderlineOffset: 3 }}>
              {data.date || 'Chọn ngày'}
            </button>
          </div>
        </div>
      </div>
      {pastNote && (
        <div role="status" style={{ marginTop: 10, fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--son-700)', lineHeight: 1.5 }}>
          {pastNote}
        </div>
      )}
      <div style={{ marginTop: 14 }}>
        <div style={{ height: 5, borderRadius: 999, background: 'var(--son-100)', overflow: 'hidden', marginBottom: 5 }}>
          <div style={{ height: '100%', width: pct + '%', background: 'var(--son-400)', borderRadius: 999, transition: 'width .4s ease' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--son-400)' }}>
          <span>Bắt đầu lên kế hoạch</span>
          <span>{pct}% hành trình 💕</span>
        </div>
      </div>
    </div>
    {editing && (
      <div onClick={() => setEditing(false)} style={{ position: 'absolute', inset: 0, zIndex: 80,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 18px',
        background: 'rgba(43,36,32,.4)' }}>
        <OBCalendar
          initD={initD} initM={initM} initY={initY}
          onCancel={() => setEditing(false)}
          onConfirm={handleConfirm}
        />
      </div>
    )}
    </>
  );
}

function DBMiniBar({ pct, color }) {
  return (
    <div style={{ height: 4, borderRadius: 999, background: 'var(--line-100)', overflow: 'hidden', margin: '7px 0 2px' }}>
      <div style={{ height: '100%', width: pct + '%', background: color, borderRadius: 999 }} />
    </div>
  );
}

function DBDots({ dots }) {
  return (
    <div style={{ display: 'flex', gap: 5, alignItems: 'center', margin: '7px 0 2px' }}>
      {dots.map((d, i) => (
        <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: d.color }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: d.color, display: 'inline-block' }} />{d.n}
        </span>
      ))}
    </div>
  );
}

function DBTile({ icon, color, label, main, sub, children, onClick }) {
  return (
    <button type="button" onClick={onClick} style={{ background: 'var(--card)', border: '1px solid var(--line-100)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-xs)',
      padding: '12px 13px 10px', cursor: 'pointer', minWidth: 0, display: 'block', width: '100%', textAlign: 'left', font: 'inherit' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
        <span style={{ width: 24, height: 24, borderRadius: 'var(--r-xs)', background: color + '22', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={13} color={color} />
        </span>
        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--ink-500)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      </div>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 600, color: 'var(--ink-900)', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{main}</div>
      {children}
      <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)', marginTop: 3 }}>{sub}</div>
    </button>
  );
}

const UP_CARD = { background: 'var(--card)', border: '1px solid var(--line-100)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-xs)', padding: '0 14px' };
const UP_ROW = { display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', width: '100%', background: 'none', border: 'none', textAlign: 'left', font: 'inherit', cursor: 'pointer' };
const UP_LINE = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

function DBUpcomingRow({ item, due, isLast, onClick }) {
  return (
    <button type="button" onClick={onClick} style={{ ...UP_ROW, borderBottom: isLast ? 'none' : '1px solid var(--line-100)' }}>
      <span style={{ width: 28, height: 28, borderRadius: 'var(--r-sm)', flexShrink: 0, background: 'var(--son-50)',
        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="list-checks" size={14} color="var(--dao-400)" />
      </span>
      <span style={{ flex: 1, minWidth: 0, display: 'block' }}>
        <span style={{ ...UP_LINE, display: 'block', fontFamily: 'var(--font-body)', fontSize: 16, fontWeight: 600, color: 'var(--ink-900)' }}>{item.task}</span>
        <span style={{ ...UP_LINE, display: 'block', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)', marginTop: 1 }}>{item.phase}</span>
      </span>
      {due && <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: due.soon ? '#b45309' : 'var(--ink-400)', flexShrink: 0 }}>{due.text}</span>}
      <Icon name="chevron-right" size={14} color="var(--ink-300)" />
    </button>
  );
}

// Đọc kế hoạch đã lưu cho "Sắp tới" (chỉ GET, T-321). Đọc lại mỗi lần về Trang chủ, khi chat vừa thêm việc và khi hàng ghi vừa cạn
// (gồm lần app tự lưu kế hoạch đầu tiên). null = đang đọc lần đầu.
function useSavedPlan(coupleId, active, planKey) {
  const [plan, setPlan] = useState(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!coupleId || !active) return undefined;
    let cancelled = false;
    let latest = 0; // chỉ nhận kết quả của lần đọc mới nhất
    const read = () => {
      const mine = ++latest;
      const accept = (next) => { if (!cancelled && mine === latest) setPlan({ coupleId, ...next }); };
      Promise.race([whenSaved(), new Promise((r) => setTimeout(r, 2500))])
        .then(() => api.getTimeline(coupleId))
        .then((doc) => accept({ doc }))
        .catch(() => accept({ failed: true }));
    };
    read();
    const off = onAllSaved(read);
    return () => { cancelled = true; off(); };
  }, [coupleId, active, planKey, tries]);
  const retry = () => { setPlan(null); setTries((n) => n + 1); };
  return [plan?.coupleId === coupleId ? plan : null, retry];
}

function DBUpcoming({ plan, weddingDate, onRetry, onOpen }) {
  if (!plan) return null;
  const saved = isSavedPlan(plan.doc);
  // cùng giai đoạn "Đang làm" với tab Kế hoạch (T-320 H10)
  const items = saved ? pickUpcoming(viewPhases(plan.doc.phases || [], weddingDate)) : [];
  if (!plan.failed && saved && items.length === 0) return null;
  return (
    <div>
      <div className="ds-label" style={{ marginBottom: 6 }}>Sắp tới</div>
      <div style={UP_CARD}>
        {plan.failed ? (
          <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 0' }}>
            <span style={{ fontFamily: 'var(--font-body)', fontSize: 16, color: 'var(--ink-500)' }}>Không tải được việc sắp tới</span>
            <button type="button" onClick={onRetry} style={{ fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 600, color: 'var(--son-600)', flexShrink: 0,
              background: 'transparent', border: '1.5px solid var(--son-200)', borderRadius: 'var(--r-pill)', padding: '9px 18px', cursor: 'pointer' }}>Thử lại</button>
          </div>
        ) : !saved ? (
          <button type="button" onClick={onOpen} style={UP_ROW}>
            <span style={{ flex: 1, fontFamily: 'var(--font-body)', fontSize: 16, color: 'var(--ink-700)' }}>Mở tab Kế hoạch để xem việc cần làm</span>
            <Icon name="chevron-right" size={14} color="var(--ink-300)" />
          </button>
        ) : items.map((item, i) => (
          <DBUpcomingRow key={item.key} item={item} due={dueText(item.phase, weddingDate)} isLast={i === items.length - 1} onClick={onOpen} />
        ))}
      </div>
    </div>
  );
}

function DBSkeleton() {
  // Khớp bố cục thật (đo trên main): thẻ đếm ngược 164, nhãn "Tổng quan" 12, ô tổng quan 117. "Sắp tới" không dựng (số mục chưa biết).
  return (
    <SkelRegion style={{ flex: 1, overflow: 'hidden', padding: '14px 16px 8px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="db-skel" style={{ height: 164, borderRadius: 'var(--r-lg)' }} />
      <div>
        <div className="db-skel" style={{ height: 12, width: 90, marginBottom: 10 }} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="db-skel" style={{ height: 117, borderRadius: 'var(--r-lg)' }} />
          ))}
        </div>
      </div>
    </SkelRegion>
  );
}

// Dòng phụ ô Ngân sách: cùng chữ với dòng trạng thái của tab Ngân sách (T = tổng phân bổ, M = mục tiêu).
function budgetStatus(T, M) {
  if (!(M > 0)) return 'Chưa đặt mục tiêu';
  if (T === M) return 'Cân đối 👌';
  return T > M ? `Vượt ${fmtTr(T - M)}tr` : `Còn ${fmtTr(M - T)}tr`;
}

export function ScreenDashboard({ me = { status: 'ok' }, coupleId = null, role = null, active = true, savedGuests = null, onCoupleLoaded, onProfileChanged, navigate = () => {}, onOpenPlan = () => {}, planKey = 0, onMenuOpen, onOpenAI = () => {} }) {
  const [data, setData] = useState(EMPTY);
  const [inviteOpen, setInviteOpen] = useState(false);
  useHistoryLayer(inviteOpen, () => setInviteOpen(false));
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  // Đang chờ = còn chờ /api/me, hoặc đã có coupleId mà summary chưa về (T-061).
  const waiting = !failed && me.status !== 'error' && (me.status === 'loading' || (!!coupleId && !loaded));
  const showSk = useShowAfter(waiting);
  const hadData = useRef(null); // couple đã có số liệu: lần tải lại khi quay về Trang chủ giữ số cũ, không quay lại màn chờ
  const vendorCtx = useVendorCtx();
  const [plan, retryPlan] = useSavedPlan(coupleId, active, planKey);

  useEffect(() => {
    if (!coupleId) return undefined;
    const fresh = hadData.current !== coupleId;
    if (!fresh && !active) return undefined; // đã có số liệu: chỉ tải lại khi quay về Trang chủ
    let cancelled = false;
    if (fresh) { setLoaded(false); setFailed(false); }
    const loadStart = Date.now();
    // Đợi lần ghi vừa xong (tối đa 2,5 giây) để số liệu phản ánh thay đổi ở tab khác, rồi tải summary (profile + budget + timeline + guests)
    Promise.race([whenSaved(), new Promise((r) => setTimeout(r, 2500))])
      .then(() => api.getSummary(coupleId))
      .then((s) => {
        if (cancelled) return;
        hadData.current = coupleId;
        setFailed(false);
        onCoupleLoaded?.({ bride: s.profile?.bride_name || null, groom: s.profile?.groom_name || null, date: s.profile?.wedding_date ? String(s.profile.wedding_date).split('T')[0] : null });
        setData((prev) => ({
          ...prev,
          bride:    s.profile?.bride_name || EMPTY.bride,
          groom:    s.profile?.groom_name || EMPTY.groom,
          date:     fmtDate(s.profile?.wedding_date),
          dateRaw:  s.profile?.wedding_date ? String(s.profile.wedding_date).split('T')[0] : null,
          budget:   s.budget   || prev.budget,
          guests:   s.guests   || prev.guests,
          timeline: s.timeline || prev.timeline,
          vendors:  s.vendors  || prev.vendors,
        }));
        track('dashboard_loaded', {
          journey: 'dashboard',
          duration_ms: Date.now() - loadStart,
          days_left: s.days_left,
          guests_pending: s.guests?.pending,
          timeline_pct: s.timeline?.total > 0 ? Math.round((s.timeline.done / s.timeline.total) * 100) : null,
          budget_pct: s.budget?.total_tr > 0 ? Math.round((s.budget.spent_tr / s.budget.total_tr) * 100) : null,
        });
      })
      .catch(() => { if (!cancelled && hadData.current !== coupleId) setFailed(true); })
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
    // savedGuests: số khách lưu xong sau khi Trang chủ đã tải (máy chủ chậm) thì tải lại, không giữ số cũ (T-319 H6).
  }, [coupleId, tries, active, savedGuests]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDateSave = useCallback(async (iso) => {
    // Optimistic update
    setData((prev) => ({ ...prev, date: fmtDate(iso), dateRaw: iso }));
    await api.updateProfile(coupleId, { couple: { wedding_date: iso } });
    onCoupleLoaded?.({ date: iso }); // Kế hoạch và menu trái đổi theo ngày mới (giữ nguyên tên)
    onProfileChanged?.(); // cập nhật ngữ cảnh đo (nhóm tháng tới cưới) sau khi lưu thành công
  }, [coupleId, onProfileChanged, onCoupleLoaded]);

  const bPct = data.budget.total_tr > 0
    ? Math.min(100, Math.round((data.budget.spent_tr / data.budget.total_tr) * 100))
    : 0;
  const over = data.budget.total_tr > 0 && data.budget.spent_tr > data.budget.total_tr;
  const tlPct = data.timeline.total > 0
    ? Math.round((data.timeline.done / data.timeline.total) * 100)
    : 0;
  // Nhà cung cấp: mẫu số = các hạng mục ngân sách; đã chốt / đang xem đọc cùng nguồn với tab Ngân sách (vendor lưu trên máy).
  const catIds = data.vendors.category_ids || VENDOR_CATEGORIES.map((c) => c.id);
  const totalVendors = data.vendors.total ?? catIds.length;
  const savedV = vendorCtx?.saved || {};
  const vConfirmed = catIds.filter((id) => savedV[id]?.confirmed).length;
  const vShortlisted = catIds.filter((id) => !savedV[id]?.confirmed && (savedV[id]?.shortlisted?.length || 0) > 0).length;
  const vEmpty = Math.max(0, totalVendors - vConfirmed - vShortlisted);
  const vendorSub = totalVendors === 0 ? 'Chưa có hạng mục'
    : totalVendors - vConfirmed > 0 ? `${totalVendors - vConfirmed} chưa chốt vendor` : 'Đã đủ vendor 👌';
  // Đếm ngược theo lịch giờ Việt Nam từ ngày cưới của hồ sơ (không theo múi giờ thiết bị)
  const daysLeft = data.dateRaw ? daysUntilVN(data.dateRaw) : null;
  const countdown = { ...data, daysLeft, totalDays: daysLeft == null ? 0 : 365, doneDays: daysLeft == null ? 0 : Math.max(0, 365 - daysLeft) };
  // T-319 H3: chỉ chủ hồ sơ sửa ngày (khớp máy chủ); ngày đã lưu đã qua thì mọi vai trò được nhắc, app không tự đổi.
  const isOwner = role === 'owner';
  const past = !!data.dateRaw && isPastDay(...data.dateRaw.split('-').map(Number));
  const pastNote = !past ? null : isOwner
    ? 'Ngày cưới đã qua. Chạm vào ngày để đổi nếu chưa đúng.'
    : 'Ngày cưới đã qua. Chủ hồ sơ có thể đổi ngày cưới.';

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--paper)' }}>
      {/* top bar */}
      <div style={{ position: 'sticky', top: 'var(--claim-h, 0px)', zIndex: 30, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 9, padding: 'var(--header-pt) 16px 11px',
        background: 'rgba(252,248,243,0.96)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--line-100)' }}>
        <button onClick={onMenuOpen} aria-label="Mở menu" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex' }}>
          <Icon name="menu" size={22} color="var(--ink-700)" />
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flex: 1 }}>
          <ThreadMark size={22} />
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 600, color: 'var(--ink-900)' }}>Tơ Hồng</span>
        </div>
        {/* Chỉ owner mời được (POST /members yêu cầu quyền admin) */}
        {role === 'owner' && coupleId && (
          <button type="button" onClick={() => setInviteOpen(true)} aria-label="Mời người ấy / gia đình cùng xem" title="Mời người ấy / gia đình cùng xem"
            style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'var(--son-50)', border: '1px solid var(--son-200)',
              borderRadius: 'var(--r-pill)', padding: '7px 10px', cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--son-700)' }}>
            <Icon name="user-plus" size={15} color="var(--son-600)" />
            Mời cùng xem
          </button>
        )}
        <AIButton onOpen={onOpenAI} />
      </div>
      {inviteOpen && coupleId && <InviteSheet coupleId={coupleId} onClose={() => setInviteOpen(false)} />}

      {me.status === 'error' ? <LoadError what="trang chủ" onRetry={me.retry} />
      : failed ? <LoadError what="trang chủ" onRetry={() => setTries((n) => n + 1)} />
      : waiting ? (showSk ? <DBSkeleton /> : <SkelHold style={{ flex: 1 }} />) : (
      /* scrollable content */
      <div style={{ flex: '1 0 auto', padding: '14px 16px 8px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <DBCountdown data={countdown} onDateSave={coupleId && isOwner ? handleDateSave : null} pastNote={pastNote} />

        {/* summary grid */}
        <div>
          <div className="ds-label" style={{ marginBottom: 10 }}>Tổng quan</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <DBTile icon="wallet" color="var(--son-500)" label="Ngân sách"
              main={`${fmtTr(data.budget.total_tr)}tr`}
              sub={budgetStatus(data.budget.spent_tr, data.budget.total_tr)}
              onClick={() => navigate(3)}>
              <DBMiniBar pct={bPct} color={over ? 'var(--danger-500)' : 'var(--sage-500)'} />
            </DBTile>
            <DBTile icon="users" color="var(--son-400)" label="Khách mời"
              main={String(data.guests.total)}
              sub={`${data.guests.capacity} sức chứa`}
              onClick={() => navigate(4)}>
              <DBDots dots={[
                { n: data.guests.yes,     color: 'var(--sage-500)' },
                { n: data.guests.pending, color: '#fbbf24'         },
                { n: data.guests.no,      color: 'var(--ink-300)'  },
              ]} />
            </DBTile>
            <DBTile icon="list-checks" color="var(--dao-400)" label="Kế hoạch"
              main={`${data.timeline.done}/${data.timeline.total}`}
              sub="việc hoàn thành"
              onClick={() => navigate(2)}>
              <DBMiniBar pct={tlPct} color="var(--son-400)" />
            </DBTile>
            <DBTile icon="store" color="var(--kim-500)" label="Nhà cung cấp"
              main={`${totalVendors} hạng mục`}
              sub={vendorSub}
              onClick={() => navigate(3)}>
              <DBDots dots={[
                { n: vConfirmed,  color: 'var(--sage-500)' },
                { n: vShortlisted, color: '#fbbf24'        },
                { n: vEmpty,      color: 'var(--ink-300)'  },
              ]} />
            </DBTile>
          </div>
        </div>

        {/* upcoming: chỉ dựng khi đang ở Trang chủ, để tab ẩn không giữ bản sao tên việc của Kế hoạch trong trang */}
        {active && <DBUpcoming plan={plan} weddingDate={data.dateRaw} onRetry={retryPlan} onOpen={onOpenPlan} />}
        <div style={{ height: 4 }} />
      </div>
      )}

    </div>
  );
}

export default ScreenDashboard;
