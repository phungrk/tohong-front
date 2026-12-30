import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  LogOut,
  MessageCircle,
  PanelLeftClose,
  Plus,
} from 'lucide-react';
import { api } from './api.js';
import { dropDraft } from './unanswered.js';
import { track, endJourney, setJourneyContext } from './analytics.js';
import {
  isProfileComplete, missingProfileFields, profileEventDecision,
  hasFlag, setFlag, onceFlag, profileFlagKey,
} from './journey.js';
import { Icon } from './ui/Icon.jsx';
import { ThreadMark } from './ui/atoms.jsx';
import { ScreenDashboard } from './screens/Dashboard.jsx';
import { AIChatModal } from './screens/chat/AIChatModal.jsx';
import { ScreenTimeline } from './screens/Timeline.jsx';
import { ScreenBudget } from './screens/Budget.jsx';
import { ScreenGuests } from './screens/Guests.jsx';
import { Onboarding } from './screens/Onboarding.jsx';
import { VendorProvider } from './screens/VendorCtx.jsx';
import { VendorSyncNotice } from './ui/VendorSyncNotice.jsx';
import { ConnectProvider } from './screens/ConnectCtx.jsx';
import { SaveBanner, StorageBlockedNotice } from './ui/SaveBanner.jsx';
import { InstallHint } from './ui/InstallHint.jsx';
import { useDocScroll } from './docScroll.js';
import { useVVBottom } from './vvBottom.js';
import { VVDebug } from './VVDebug.jsx';
import {
  useRoute, useLayerCount, useHistoryLayer, buildHash, goTab, openCategory, closeSubpage,
  dropMissingCategory, afterLayersClosed,
} from './nav.js';
import { coupleLabel } from './coupleView.js';

/* ── shared micro-components ─────────────────────────────── */
function IconButton({ label, children, onClick }) {
  return (
    <button className="icon-button" type="button" aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}

function Brand() {
  return (
    <div className="brand">
      <ThreadMark size={22} />
      <span>Tơ H<span>ồ</span>ng</span>
    </div>
  );
}

/* ── bottom tab bar (4 tabs — chat is now the AI modal) ─────── */
const TAB_CONF = [
  { id: 'home',   idx: 0, icon: 'house',          label: 'Trang chủ' },
  { id: 'plan',   idx: 2, icon: 'calendar-clock', label: 'Kế hoạch'  },
  { id: 'budget', idx: 3, icon: 'wallet',         label: 'Ngân sách' },
  { id: 'guests', idx: 4, icon: 'users',          label: 'Khách mời' },
];

const CTX_BY_TAB = { 0: 'home', 2: 'plan', 3: 'budget', 4: 'guests' };

function BottomTabBar({ active, onSelect }) {
  return (
    <div style={{ display: 'flex', flexShrink: 0, background: 'rgba(252,248,243,0.97)',
      backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
      borderTop: '1px solid var(--line-100)', padding: '6px 0 env(safe-area-inset-bottom,8px)' }}>
      {TAB_CONF.map((t) => {
        const on = active === t.idx;
        return (
          <button key={t.id} onClick={() => onSelect(t.idx)} aria-current={on ? 'page' : undefined} style={{ flex: 1, display: 'flex', flexDirection: 'column',
            alignItems: 'center', gap: 2, padding: '9px 2px 5px', background: 'transparent', border: 'none', cursor: 'pointer' }}>
            <Icon name={t.icon} size={23} color={on ? 'var(--son-500)' : 'var(--ink-400)'} sw={on ? 2.2 : 1.7} />
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: on ? 700 : 500,
              letterSpacing: '0.01em', color: on ? 'var(--son-600)' : 'var(--ink-400)' }}>{t.label}</span>
            <span style={{ width: on ? 16 : 0, height: 2.5, borderRadius: 999,
              background: 'var(--son-500)', transition: 'width .18s ease' }} />
          </button>
        );
      })}
    </div>
  );
}

/* ── slim drawer ─────────────────────────────────────────── */
function Drawer({ open, onClose, onNav, onNewChat, conversations, onOpenConversation, couple, onLogout }) {
  const label = coupleLabel(couple);
  return (
    <>
      <button className={`drawer-scrim ${open ? 'is-open' : ''}`} type="button" aria-label="Đóng menu" onClick={onClose} />
      <aside className={`drawer ${open ? 'is-open' : ''}`}>
        <div className="drawer-head">
          <Brand />
          <IconButton label="Đóng menu" onClick={onClose}>
            <PanelLeftClose size={20} />
          </IconButton>
        </div>
        <div className="drawer-new">
          <button type="button" onClick={onNewChat}>
            <Plus size={17} /> Cuộc trò chuyện mới
          </button>
        </div>
        <div className="drawer-scroll">
          <p className="ds-label">Kế hoạch cưới</p>
          {/* drawer nav → tab indices */}
          {[['house', 'Trang chủ', 0], ['calendar-clock', 'Kế hoạch', 2], ['wallet', 'Ngân sách', 3], ['users', 'Khách mời', 4]].map(([ico, label, idx]) => (
            <button className="drawer-link" key={label} type="button" onClick={() => { onNav(idx); onClose(); }}>
              <Icon name={ico} size={20} color="var(--son-500)" />
              <span>{label}</span>
              <ChevronRight size={17} />
            </button>
          ))}
          {conversations.length > 0 && (
            <>
              <p className="ds-label recent-label">Gần đây</p>
              {conversations.map((conv) => (
                <button className="drawer-recent" key={conv.id} type="button" onClick={() => { onOpenConversation(conv.id); onClose(); }}>
                  <MessageCircle size={16} />
                  <span>{conv.title}</span>
                </button>
              ))}
            </>
          )}
        </div>
        {onLogout && (
          <div style={{ padding: '4px 8px' }}>
            <button className="drawer-link" type="button" onClick={() => { onClose(); onLogout(); }}>
              <LogOut size={20} aria-hidden="true" />
              <span>Đăng xuất</span>
            </button>
          </div>
        )}
        <div className="drawer-profile">
          <div className="avatar">{label.initials}</div>
          <div>
            <strong>{label.names}</strong>
            <span>{label.date}</span>
          </div>
        </div>
      </aside>
    </>
  );
}

/* th_user dùng được: JSON có brideName và groomName đều là chuỗi không rỗng sau trim (T-255). */
function readLocalUser() {
  try {
    const u = JSON.parse(localStorage.getItem('th_user'));
    const ok = (v) => typeof v === 'string' && v.trim() !== '';
    return u && typeof u === 'object' && ok(u.brideName) && ok(u.groomName) ? u : null;
  } catch { return null; }
}
import { markHadCouple, machineHadCouple, startOnboardingFresh } from './onboardingFresh';
const bumpKeys = (prev) => ({ ...prev, home: (prev.home || 0) + 1, budget: prev.budget + 1, guests: prev.guests + 1, timeline: prev.timeline + 1 });

/* ── root app ────────────────────────────────────────────── */
export default function App({ isGuest = false, onShowSignIn, onLogout } = {}) {
  const { tab, catId: budgetOpenCatId } = useRoute();
  const [drawer, setDrawer] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiCtx, setAiCtx] = useState('home');

  // Onboarding (T-255): không tự mở lúc chờ /api/me; chỉ mở khi server trả "chưa có couple" (hoặc /api/me lỗi mà máy chưa có hồ sơ).
  const [obOpen, setObOpen] = useState(false);
  const [obStart, setObStart] = useState({ step: 'welcome', seed: null });
  const obExplicit = useRef(false);   // ?ob=1: mở chủ động, bất kể /api/me
  const createdCid = useRef(null);    // couple do chính lần onboarding này tạo (thử lại không tạo thêm)

  // Cuộn cấp document (T-054): nhớ vị trí theo trang, khoá nền khi có lớp (Onboarding cũng là lớp), khối gợi ý ẩn/hiện theo hướng cuộn.
  const layerCount = useLayerCount();
  const { hintHidden, remember, startFresh } = useDocScroll(buildHash(tab, budgetOpenCatId), layerCount > 0 || obOpen);

  const [coupleId, setCoupleId] = useState(null);
  // Hồ sơ cặp đôi cho menu trái và Kế hoạch: lấy từ summary của Trang chủ, đổi theo khi đổi ngày cưới (T-290). Chưa tải thì rỗng.
  const [couple, setCouple] = useState({ bride: null, groom: null, date: undefined }); // date undefined = chưa biết, null = chưa có ngày
  const handleCoupleLoaded = useCallback((c) => setCouple((prev) => ({ ...prev, ...c })), []);
  const [role, setRole] = useState(null); // vai trò trong couple (owner | member | viewer), từ /api/me
  const [conversations, setConversations] = useState([]);
  const [refreshKeys, setRefreshKeys] = useState({ budget: 0, guests: 0, timeline: 0 });
  const [vendorSeed, setVendorSeed] = useState(null);
  const [prepSignal, setPrepSignal] = useState(0); // "Sắp tới" mở Kế hoạch đúng thẻ "Chuẩn bị" (T-321)
  const [bottomDock, setBottomDock] = useState(null); // khối dính đáy: chỗ neo dòng báo của màn Kế hoạch (T-320) và Khách mời (T-318)
  const [savedGuests, setSavedGuests] = useState(null); // T-319: số khách vừa lưu ở tab Khách mời, đẩy sang Ngân sách và vendor
  const [chatSession, setChatSession] = useState({
    conversationId: null,
    messages: null,
    loading: false,
    error: '',
    version: 0,
  });

  useHistoryLayer(drawer, () => setDrawer(false));
  useHistoryLayer(aiOpen, () => setAiOpen(false));

  const openAI = useCallback((ctx) => {
    setAiCtx(ctx || CTX_BY_TAB[tab] || 'home');
    setVendorSeed(null);
    setAiOpen(true);
  }, [tab]);

  const openAIVendor = (catId) => {
    setAiCtx('vendor');
    setVendorSeed(catId ? { catId } : { catId: null });
    setAiOpen(true);
  };

  const loadConversations = (cid) =>
    api.listConversations(cid).then((r) => setConversations(r.conversations || [])).catch(() => {});

  // ── Đo hành trình (spec 003) ─────────────────────────────────────────────
  // Đồng bộ ngữ cảnh (chỉ để tính NHÓM ở analytics.js) và bắn profile_completed một lần (research R5).
  // prevCompleteRef: true/false = lần quan sát gần nhất; null = chưa quan sát trong phiên này.
  const prevCompleteRef = useRef(null);

  // profile: { wedding_date, budget (triệu), guest_count, city, style? }
  const applyProfile = useCallback((cid, profile, trigger) => {
    setJourneyContext({
      coupleId: cid,
      weddingDate: profile.wedding_date ?? null,
      budgetTr: profile.budget ?? null,
      guestCount: profile.guest_count ?? null,
    });
    const complete = isProfileComplete(profile);
    const key = profileFlagKey(cid);
    const decision = profileEventDecision({ complete, flagSet: hasFlag(key), trigger, prevComplete: prevCompleteRef.current });
    prevCompleteRef.current = complete;
    if (decision === 'fire') {
      if (onceFlag(key)) {
        track('profile_completed', { journey: 'onboarding', missing_fields: missingProfileFields(profile), trigger });
      }
    } else if (decision === 'silent') {
      setFlag(key); // cặp đôi cũ đã đủ hồ sơ: không bắn sự kiện giả
    }
  }, []);

  // Lấy hồ sơ từ summary (App không có sẵn). Lỗi → giữ ngữ cảnh cũ (nhóm 'unknown'), không báo lỗi.
  const syncJourney = useCallback(async (cid, trigger) => {
    if (!cid) return;
    try {
      const s = await api.getSummary(cid);
      applyProfile(cid, {
        wedding_date: s?.profile?.wedding_date,
        budget: s?.budget?.total_tr,
        guest_count: s?.guests?.capacity,
        city: s?.profile?.city,
      }, trigger);
    } catch { /* context rỗng = unknown */ }
  }, [applyProfile]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('ob') === '1') {
      obExplicit.current = true;
      setObOpen(true);
    }
  }, []);

  // Trạng thái /api/me cho bốn màn tab: 'loading' (đang chờ, kể cả lúc chưa có coupleId) | 'ok' | 'error' (T-061).
  const [meStatus, setMeStatus] = useState('loading');
  const loadMe = useCallback(() => {
    setMeStatus('loading');
    return api.getMe()
      .then((data) => {
        if (data.couples?.length) {
          const cid = data.couples[0].couple_id;
          setCoupleId(cid);
          setRole(data.couples[0].role || null);
          setJourneyContext({ coupleId: cid });
          markHadCouple();
          setMeStatus('ok');
          // session_resumed chờ summary tối đa 3 giây để mang đủ nhóm (hết hạn thì bắn với 'unknown').
          const synced = Promise.race([syncJourney(cid, 'initial'), new Promise((r) => setTimeout(r, 3000))]);
          synced.then(() => track('session_resumed', { couple_id: cid }));
          if (!obExplicit.current) setObOpen(false);
          return loadConversations(cid);
        }
        setMeStatus('ok');
        // Chưa có couple trên server: luôn có lối ra. Có hồ sơ dùng được thì vào thẳng màn gu.
        if (!obExplicit.current) {
          if (!isGuest && machineHadCouple()) startOnboardingFresh(); // T-286: chỉ người đã đăng nhập; khách giữ quy tắc T-255
          const u = readLocalUser();
          setObStart(u ? { step: 'grid', seed: u } : { step: 'welcome', seed: null });
          setObOpen(true);
        }
      })
      .catch(() => {
        setMeStatus('error');
        // Lỗi: máy có hồ sơ thì để các tab hiện "Thử lại"; máy chưa có hồ sơ thì onboarding như cũ.
        if (!obExplicit.current && !readLocalUser()) {
          setObStart({ step: 'welcome', seed: null });
          setObOpen(true);
        }
      });
  }, [syncJourney, isGuest]);

  useEffect(() => {
    track('app_loaded');
    loadMe();
  }, [loadMe]);
  const me = { status: meStatus, retry: loadMe };

  const handleObDone = async (data, styleProfile) => {
    track('onboarding_completed', { journey: 'onboarding', duration_ms: endJourney('onboarding'), city: data.city });

    // Derive vùng miền từ thành phố tổ chức cưới
    const CITY_REGION = {
      'TP.HCM': 'Nam', 'Cần Thơ': 'Nam', 'Vũng Tàu': 'Nam', 'Biên Hòa': 'Nam', 'Mỹ Tho': 'Nam', 'Rạch Giá': 'Nam',
      'Hà Nội': 'Bắc', 'Hải Phòng': 'Bắc', 'Hạ Long': 'Bắc', 'Bắc Ninh': 'Bắc', 'Hải Dương': 'Bắc', 'Thái Nguyên': 'Bắc', 'Nam Định': 'Bắc',
      'Đà Nẵng': 'Trung', 'Huế': 'Trung', 'Nha Trang': 'Trung', 'Đà Lạt': 'Trung', 'Quy Nhơn': 'Trung', 'Vinh': 'Trung', 'Buôn Ma Thuột': 'Trung', 'Phan Thiết': 'Trung',
    };
    const region = CITY_REGION[data.city] || 'Nam';

    // Map phong cách từ key onboarding → style tag backend matcher dùng
    const STYLE_TAG_MAP = { han: 'korean', luxury: 'luxury', rustic: 'rustic', natural: 'natural', modern: 'modern', traditional: 'traditional' };
    const styleTags = (styleProfile || []).filter(s => s.pct > 0).slice(0, 3).map(s => STYLE_TAG_MAP[s.key] || s.key);

    // Chuyển tháng/năm cưới → ISO date (ngày 1 đầu tháng)
    const weddingDate = `${data.weddingY}-${String(data.weddingM).padStart(2, '0')}-${String(data.weddingD || 1).padStart(2, '0')}`;

    // Lỗi không bị nuốt: nổi lên Onboarding, giữ sheet và hiện "Chưa lưu được hồ sơ của bạn." + "Thử lại".
    {
      // Tái dùng couple đang hiển thị (getMe luôn load couples[0]). Nếu tạo couple
      // mới mỗi lần onboarding, couple mới bị append vào cuối user.couples nhưng
      // reload app lại lấy couples[0] (couple cũ nhất) → lựa chọn onboarding (vd
      // ngân sách 200tr) bị mồ côi, app hiển thị couple cũ. Chỉ tạo khi chưa có.
      let cid = coupleId || createdCid.current;
      if (!cid) {
        // Không tạo couple "mù" (ADR-171 §2): hỏi lại /api/me. Lỗi thì ném ra để báo "Chưa lưu được".
        const meNow = await api.getMe();
        if (meNow.couples?.length) {
          cid = meNow.couples[0].couple_id;
          setRole(meNow.couples[0].role || null);
          setCoupleId(cid);
          setMeStatus('ok');
          if (!obExplicit.current) {
            // Đã có hồ sơ thật: không ghi đè, đóng onboarding, hiện hồ sơ có sẵn.
            setObOpen(false);
            setRefreshKeys(bumpKeys);
            loadConversations(cid);
            return;
          }
        }
      }
      if (!cid) {
        const { couple } = await api.createCouple({
          bride_name: data.brideName,
          groom_name: data.groomName,
          wedding_date: weddingDate,
          wedding_role: data.userRole,   // 'bride' | 'groom' — stored in member record
        });
        cid = couple.couple_id;
        createdCid.current = cid;
        // Người vừa tạo couple là owner; getMe chỉ chạy lúc mount nên phải đặt role ngay
        setRole(couple.role || 'owner');
      }
      await api.updateProfile(cid, {
        couple: { bride_name: data.brideName, groom_name: data.groomName, wedding_date: weddingDate, city: data.city },
        families: { bride_region: region, groom_region: region },
        preferences: { style_tags: styleTags, guest_count: data.guests },
        // top-level fields đọc trực tiếp bởi buildMatchProfile
        guest_count: data.guests,
        budget: data.budget,  // đơn vị triệu
      });
      setCoupleId(cid);
      markHadCouple();
      setMeStatus('ok');
      setObOpen(false);
      setRefreshKeys(bumpKeys);
      loadConversations(cid);
      applyProfile(cid, {
        wedding_date: weddingDate, budget: data.budget, guest_count: data.guests, city: data.city, style: styleTags,
      }, 'onboarding');
    }
  };

  const openConversation = async (convId) => {
    // Lớp đang mở (ngăn kéo) đóng trước, rồi chat mở: tổng một bước, Back về trang trước lúc mở lớp.
    afterLayersClosed(() => setAiOpen(true));
    dropDraft(); // câu của cuộc chưa lưu bỏ khi mở cuộc khác (T-315)
    setChatSession((current) => ({
      conversationId: convId,
      messages: null,
      loading: true,
      error: '',
      version: current.version + 1,
    }));
    try {
      const data = await api.getMessages(coupleId, convId);
      setChatSession((current) => (
        current.conversationId === convId
          ? {
              ...current,
              messages: data.messages || [],
              loading: false,
              version: current.version + 1,
            }
          : current
      ));
    } catch (err) {
      setChatSession((current) => (
        current.conversationId === convId
          ? {
              ...current,
              loading: false,
              error: err.message || 'Không tải được cuộc trò chuyện',
              version: current.version + 1,
            }
          : current
      ));
    }
  };

  const startNewConversation = () => {
    dropDraft();
    setChatSession((current) => ({
      conversationId: null,
      messages: null,
      loading: false,
      error: '',
      version: current.version + 1,
    }));
    setDrawer(false);
    openAI(CTX_BY_TAB[tab] || 'home');
  };

  const vvGap = useVVBottom(); // bù đáy khối dính theo visualViewport (T-056)

  const navigate = (i) => {
    if (i === 1) { openAI(CTX_BY_TAB[tab] || 'home'); return; }
    track('tab_selected', { tab_index: i });
    remember();
    goTab(i);
  };

  const openPlanPrep = () => { setPrepSignal((n) => n + 1); navigate(2); };

  const ACTION_REFRESH_MAP = {
    add_guest: 'guests',
    update_guest_status: 'guests',
    add_budget_item: 'budget',
    add_checklist_task: 'timeline',
  };

  const handleAction = (actionResult) => {
    const key = ACTION_REFRESH_MAP[actionResult?.type];
    if (key) setRefreshKeys((prev) => ({ ...prev, [key]: prev[key] + 1 }));
    if (actionResult?.type === 'update_profile' && actionResult.success) syncJourney(coupleId, 'chat_action');
  };

  const handleProfileEdited = useCallback(() => syncJourney(coupleId, 'profile_edit'), [syncJourney, coupleId]);

  const handleGuestsSaved = useCallback((n) => {
    setSavedGuests({ n });
    handleProfileEdited();
  }, [handleProfileEdited]);

  const screens = [
    <ScreenDashboard key={`home-${refreshKeys.home || 0}`} me={me} coupleId={coupleId} role={role} active={tab === 0} savedGuests={savedGuests} onCoupleLoaded={handleCoupleLoaded} onProfileChanged={handleProfileEdited} navigate={navigate} onOpenPlan={openPlanPrep} planKey={refreshKeys.timeline} onMenuOpen={() => setDrawer(true)} onOpenAI={() => openAI()} />,
    null, // chat is now the AI modal — not a screen
    <ScreenTimeline me={me} coupleId={coupleId} weddingDate={couple.date} refreshKey={refreshKeys.timeline} prepSignal={prepSignal} noticeDock={tab === 2 ? bottomDock : null} navigate={navigate} onMenuOpen={() => setDrawer(true)} onOpenAI={() => openAI()} />,
    <ScreenBudget me={me} coupleId={coupleId} onMenuOpen={() => setDrawer(true)} onOpenAI={() => openAI()} refreshKey={refreshKeys.budget} savedGuests={savedGuests} openCatId={budgetOpenCatId} onOpenCat={(id) => { remember(); if (!id) { closeSubpage(); return; } startFresh(buildHash(3, id)); openCategory(id); }} onCatMissing={dropMissingCategory} onOpenVendorChat={openAIVendor} />,
    <ScreenGuests me={me} coupleId={coupleId} role={role} active={tab === 4} refreshKey={refreshKeys.guests} noticeDock={tab === 4 ? bottomDock : null} onCapacitySaved={handleGuestsSaved} navigate={navigate} onMenuOpen={() => setDrawer(true)} onOpenAI={() => openAI()} />,
  ];

  return (
    <VendorProvider isGuest={isGuest} coupleId={coupleId} savedGuests={savedGuests} onBudgetSync={() => setRefreshKeys((prev) => ({ ...prev, budget: prev.budget + 1 }))}>
    <div className="app-page">
      <div className="app-frame">
      <ConnectProvider coupleId={coupleId} role={role} isGuest={isGuest} onShowSignIn={onShowSignIn}>
        <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
          {isGuest && <StorageBlockedNotice onSignIn={onShowSignIn} />}
          {!isGuest && <VendorSyncNotice />}
          {isGuest && <SaveBanner onSignIn={onShowSignIn} />}
          {/* bốn màn cùng mount (giữ state); màn không xem ẩn bằng display nên không chiếm chiều cao cuộn, không nhận chạm/focus */}
          <div style={{ flex: 1, position: 'relative', display: 'flex', flexDirection: 'column' }}>
            {screens.map((screen, i) => screen && (
              <div key={i} style={{ display: tab === i ? 'flex' : 'none', flexDirection: 'column', flex: 1 }}>
                {screen}
              </div>
            ))}
          </div>
          {/* dính đáy vùng nhìn thấy: khối gợi ý cài (nếu có) ngay trên thanh tab */}
          <VVDebug gap={vvGap} />
          <div ref={setBottomDock} style={{ position: 'sticky', bottom: 'var(--vv-bottom, 0px)', zIndex: 40 }}>
            <InstallHint suppressed={obOpen} scrollHidden={hintHidden} />
            <BottomTabBar active={tab} onSelect={navigate} />
          </div>
          <AIChatModal
            open={aiOpen}
            onClose={() => setAiOpen(false)}
            ctxId={aiCtx}
            coupleId={coupleId}
            chatSession={chatSession}
            onAction={handleAction}
            onConversationChange={() => loadConversations(coupleId)}
            onConversationUpdated={() => loadConversations(coupleId)}
            vendorSeed={vendorSeed}
          />
        </div>

        <Drawer
          open={drawer}
          onClose={() => setDrawer(false)}
          onNav={navigate}
          onNewChat={startNewConversation}
          conversations={conversations}
          onOpenConversation={openConversation}
          couple={couple}
          onLogout={isGuest ? undefined : onLogout}
        />

        <Onboarding open={obOpen} start={obStart} onDone={handleObDone} />
      </ConnectProvider>
      </div>
    </div>
    </VendorProvider>
  );
}
