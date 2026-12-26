import {
  ClerkProvider,
  SignedIn,
  SignedOut,
  SignIn,
  SignUp,
  useAuth,
  useUser,
  useClerk,
} from '@clerk/clerk-react';
import { viVN } from '@clerk/localizations';
import { useCallback, useEffect, useRef, useState } from 'react';
import App from './App.jsx';
import { setTokenProvider, clearGuestToken, peekGuestToken, api } from './api.js';
import { prepareSignOut, observeAuth, setNoticeFlag } from './signout.js';
import { LogoutDialog, SignOutFailedNotice, GuestDropNotice } from './ui/LogoutDialog.jsx';
import { canMakeUuid } from './uuid.js';
import { identify } from './analytics.js';
import { useStepLayer } from './nav.js';
import { useOutsideFrameDismiss } from './ui/useOutsideFrameDismiss.js';
import { setOwner as setChatOwner } from './unanswered.js';


const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

export function AuthGate() {
  return (
    <ClerkProvider publishableKey={PUBLISHABLE_KEY} afterSignOutUrl="/" localization={viVN}>
      <AuthRouter />
    </ClerkProvider>
  );
}

function AuthRouter() {
  const [showSignIn, setShowSignIn] = useState(false);
  const [guestOk] = useState(() => canMakeUuid());
  // Trở về từ Google (OAuth) ở <app>#/sso-callback: hoàn tất đăng nhập TRƯỚC khi App/nav.js dựng (nav.js đổi hash lạ về #/trang-chu).
  // Chụp ở lần render đầu, trước mọi con.
  const [ssoPending, setSsoPending] = useState(() => /^#\/sso-callback/.test(window.location.hash));
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();

  // Sự kiện đăng xuất (nút ở trang này, tab khác, phiên hết hạn/thu hồi): trang chuyển từ đã đăng nhập sang chưa đăng nhập.
  // Làm ngay trong lúc render, TRƯỚC khi cây khách dựng lần đầu, để khách không thấy/không ghi lại dữ liệu tài khoản cũ.
  // Clerk 5 ở trang đã bấm không bao giờ qua đây (đã dọn ở bước bấm); các trang khác thì chỉ qua đây.
  observeAuth(isLoaded, isSignedIn);
  // T-315: câu chưa trả lời thuộc về đúng một người (tài khoản hoặc khách); chạy trước khi cây của người đó dựng.
  if (isLoaded && !isSignedIn) setChatOwner(null);
  else if (isLoaded && user) setChatOwner(user.id);

  // Dòng báo "dữ liệu dùng thử chưa gộp được" thuộc về lượt đăng xuất vừa rồi: người khác đăng nhập (dòng báo bị gỡ) thì xoá cờ,
  // để phiên sau hết hạn không làm nó hiện lại. Tải lại trang không qua đây (lúc đó vẫn chưa đăng nhập) nên cờ và mốc hẹn giờ được giữ.
  useEffect(() => {
    if (isLoaded && isSignedIn) setNoticeFlag(false);
  }, [isLoaded, isSignedIn]);

  if (ssoPending) return <SsoCallback onDone={() => setSsoPending(false)} />;

  return (
    <>
      <SignedIn>
        <AuthedApp onShowSignIn={() => setShowSignIn(true)} />
      </SignedIn>
      <SignedOut>
        {/* Guest mode — App chạy bình thường với guest token.
            Không sinh nổi UUID v4 (thiếu cả randomUUID lẫn getRandomValues): không vào chế độ khách, buộc đăng nhập. */}
        {guestOk && <GuestApp onShowSignIn={() => setShowSignIn(true)} />}
        {guestOk && <GuestDropNotice />}
        {!guestOk && <SignInOverlay onClose={() => {}} forced />}
        {guestOk && showSignIn && (
          <SignInOverlay onClose={() => setShowSignIn(false)} />
        )}
      </SignedOut>
    </>
  );
}

function SsoCallback({ onDone }) {
  const { handleRedirectCallback } = useClerk();
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const finish = () => {
      // Không hoàn tất được: về trang chủ ở chế độ khách (hash lạ không còn).
      if (/^#\/sso-callback/.test(window.location.hash)) window.history.replaceState(null, '', window.location.pathname + window.location.search + '#/trang-chu');
      onDone();
    };
    Promise.resolve(handleRedirectCallback({
      signInUrl: '/#/', signUpUrl: '/#/',
      signInFallbackRedirectUrl: '/', signUpFallbackRedirectUrl: '/',
      signInForceRedirectUrl: '/', signUpForceRedirectUrl: '/',
    }, (to) => {
      // Điều hướng của Clerk sau khi xong: chỉ trong app, không reload cứng.
      if (typeof to === 'string' && to.startsWith('/') && !to.startsWith('//')) window.history.replaceState(null, '', to);
      finish();
    })).then(() => { if (/^#\/sso-callback/.test(window.location.hash)) finish(); }).catch(finish);
  }, [handleRedirectCallback, onDone]);
  return null;
}

function SignInOverlay({ onClose, forced = false }) {
  // Lối vào "Đăng ký" do app vẽ; form Clerk dùng routing="hash" để #/sso-callback nằm trên trang app.
  // Hash cũng là địa chỉ màn của app (#/trang-chu), Clerk đọc nó thì không vẽ gì (T-345): chỉ dựng form khi địa chỉ đã bỏ tên màn.
  const [mode, setMode] = useState('in');
  // Đăng nhập xong: Clerk tự tải lại app, lúc gỡ modal không được lùi lịch sử (sẽ huỷ lần tải đó).
  // clerk.user: null = chưa đăng nhập; undefined = đang chuyển phiên (setActive); object = đã đăng nhập.
  const clerk = useClerk();
  const { ready, restart } = useStepLayer(onClose, { history: !forced, leaving: () => clerk.user !== null });
  // Chạm vào modal (nằm ngoài khung app) không được đóng tờ đang mở phía dưới.
  useOutsideFrameDismiss(() => {});
  const tab = (m, label) => (
    <button
      type="button"
      onClick={() => { if (m !== mode) restart(() => setMode(m)); }}
      aria-pressed={mode === m}
      style={{
        flex: 1, padding: '10px 12px', cursor: 'pointer', border: 'none',
        borderRadius: 10, fontSize: 14, fontWeight: 600,
        background: mode === m ? 'var(--card)' : 'transparent',
        color: mode === m ? 'var(--ink-900, #222)' : 'var(--ink-600)',
      }}
    >{label}</button>
  );
  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)',
        // Form Clerk cao hơn màn thấp: cuộn được, vừa màn thì vẫn nằm giữa (margin auto ở khối trong).
        display: 'flex', justifyContent: 'center', padding: 24, overflowY: 'auto', overscrollBehavior: 'contain',
      }}
    >
      <div style={{ position: 'relative', margin: 'auto 0' }}>
        <button
          onClick={onClose}
          aria-label="Đóng"
          style={{
            position: 'absolute', top: -12, right: -12, zIndex: 1,
            width: 28, height: 28, borderRadius: '50%',
            background: 'var(--card)', border: '1px solid var(--line-200)',
            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 14, color: 'var(--ink-600)',
          }}
        >✕</button>
        <div style={{ display: 'flex', gap: 4, padding: 4, marginBottom: 8, borderRadius: 12, background: 'rgba(255,255,255,0.6)' }}>
          {tab('in', 'Đăng nhập')}
          {tab('up', 'Đăng ký')}
        </div>
        {ready && (mode === 'up'
          ? <SignUp routing="hash" appearance={{ elements: { footerAction: { display: "none" } } }} />
          : <SignIn routing="hash" appearance={{ elements: { footerAction: { display: 'none' } } }} />)}
      </div>
    </div>
  );
}

function GuestApp({ onShowSignIn }) {
  // Guest dùng token mặc định (đã set trong api.js)
  return <App isGuest onShowSignIn={onShowSignIn} />;
}

function AuthedApp({ onShowSignIn }) {
  const { getToken } = useAuth();
  const { isLoaded, user } = useUser();
  const { signOut } = useClerk();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const busyRef = useRef(false);
  const droppedRef = useRef(false); // token khách chưa gộp đã bị bỏ ở lần thử trước (Clerk lỗi): lần thử lại vẫn báo

  setTokenProvider(() => getToken());

  // Còn th_guest_token chờ gộp: chưa dựng App (App sẽ gọi /api/me và có thể mở onboarding) cho tới khi gộp xong, thành công hay thất bại (T-255).
  const [claiming, setClaiming] = useState(() => !!peekGuestToken());

  const claimedFor = useRef(null);

  useEffect(() => {
    if (!isLoaded || !user) return;

    identify(user.id, {
      email: user.primaryEmailAddress?.emailAddress,
      name: user.fullName,
    });

    // Di trú dữ liệu guest → Clerk account: tối đa một claim mỗi lần đăng nhập, với đúng token khách
    // đang dùng (đã lưu hợp lệ, hoặc token bộ nhớ); không bao giờ claim giá trị sai dạng.
    // Lỗi thì im lặng, giữ token, không thử lại; chỉ xoá khi thành công.
    if (claimedFor.current === user.id) return;
    claimedFor.current = user.id;
    const guestToken = peekGuestToken();
    if (guestToken) {
      api.claimGuest(guestToken)
        .then(() => clearGuestToken())
        .catch(() => {}) // claim thất bại không block app
        .finally(() => setClaiming(false));
    } else {
      setClaiming(false);
    }
  }, [isLoaded, user]);

  const closeFailed = useCallback(() => setSignOutFailed(false), []);

  const confirmSignOut = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setSigningOut(true);
    setSignOutFailed(false);
    try {
      // a-d: ghi bền xong hết TRƯỚC khi gọi Clerk (Clerk 5 điều hướng cứng, không phát "chưa đăng nhập" ở trang này).
      const { dropped } = await prepareSignOut((t) => api.claimGuest(t));
      if (dropped) droppedRef.current = true;
      setNoticeFlag(droppedRef.current);
      await signOut();
    } catch {
      // Clerk lỗi: vẫn đăng nhập, token Clerk giữ nguyên (nhà cung cấp token chỉ đổi ở sự kiện đăng xuất); gỡ cờ để dòng báo
      // không hiện nhầm khi phiên hết hạn sau đó (cờ được ghi lại nếu bấm thử lại).
      setNoticeFlag(false);
      if (user) identify(user.id, { email: user.primaryEmailAddress?.emailAddress, name: user.fullName });
      busyRef.current = false;
      setSigningOut(false);
      setConfirmOpen(false);
      setSignOutFailed(true);
    }
  };

  if (!isLoaded || claiming) return null;

  return (
    <>
      <App isGuest={false} onShowSignIn={onShowSignIn} onLogout={() => { setSignOutFailed(false); setConfirmOpen(true); }} />
      {confirmOpen && (
        <LogoutDialog busy={signingOut} onConfirm={confirmSignOut} onCancel={() => { if (!busyRef.current) setConfirmOpen(false); }} />
      )}
      {signOutFailed && <SignOutFailedNotice onClose={closeFailed} />}
    </>
  );
}
