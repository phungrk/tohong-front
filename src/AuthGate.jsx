import {
  ClerkProvider,
  SignedIn,
  SignedOut,
  useAuth,
  useUser,
  useClerk,
} from '@clerk/clerk-react';
import { viVN } from '@clerk/localizations';
import { useCallback, useEffect, useRef, useState } from 'react';
import App from './App.jsx';
import { setTokenProvider, clearGuestToken, peekGuestToken, probeStorage, api } from './api.js';
import { prepareSignOut, observeAuth, setNoticeFlag } from './signout.js';
import { resume as resumeVendorSync } from './vendorSync.js';
import { LogoutDialog, SignOutFailedNotice, GuestDropNotice } from './ui/LogoutDialog.jsx';
import { canMakeUuid } from './uuid.js';
import { identify } from './analytics.js';
import { leavePage } from './nav.js';
import { AuthSheet } from './ui/AuthSheet.jsx';
import { AuthDone } from './ui/AuthDone.jsx';
import { ClaimWarning } from './ui/ClaimWarning.jsx';
import { watchSignInTurns, noteSocialReturn, dropDone } from './ui/authDone.js';
import { setOwner as setChatOwner } from './unanswered.js';


const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

// Chuyển trang cùng nguồn của Clerk: như mặc định, trừ khi modal đăng nhập còn trong lịch sử thì dọn trước (T-348).
// Trình duyệt chặn lưu trữ: đăng nhập xong thì ở lại trang, vì tải lại là mất token khách và vendor đã lưu (T-354).
// Không tự lùi lịch sử ở đây: đổi địa chỉ khi form Clerk còn dựng thì form tự chuyển sang trang đăng nhập của Clerk.
// Sheet tự gỡ khi đã đăng nhập và lớp của nó lùi lịch sử lúc đó.
// Đăng xuất cũng đi qua đây nhưng lúc đó không còn phiên nào đang hoạt động: vẫn chuyển trang như cũ.
const clerkNavigate = (to, { windowNavigate }) => {
  const signedIn = !!window.Clerk?.client?.sessions?.some((s) => s.status === 'active');
  if (signedIn && probeStorage()) {
    const at = new URL(to, window.location.href);
    if (at.origin === window.location.origin && at.pathname === window.location.pathname && !at.hash) return Promise.resolve();
  }
  return leavePage(to, windowNavigate);
};

// Gói chữ tiếng Việt, chỉnh vài câu theo sheet Tơ Hồng (T-350).
const SOCIAL_LABEL = 'Tiếp tục với {{provider|titleize}}';
const localization = {
  ...viVN,
  dividerText: 'hoặc dùng email',
  socialButtonsBlockButton: SOCIAL_LABEL,
  socialButtonsBlockButtonManyInView: SOCIAL_LABEL,
  formFieldLabel__emailAddress: 'Email',
  formFieldInputPlaceholder__emailAddress: 'ban@email.com',
};

export function AuthGate() {
  return (
    <ClerkProvider publishableKey={PUBLISHABLE_KEY} afterSignOutUrl="/" localization={localization} routerPush={clerkNavigate} routerReplace={clerkNavigate}>
      <AuthRouter />
    </ClerkProvider>
  );
}

function AuthRouter() {
  // null: đóng. tab: 'up' | 'in' theo lối vào; opener: link đã bấm, để trả focus khi đóng.
  const [signIn, setSignIn] = useState(null);
  const showSignIn = useCallback((tab = 'in', opener = null) => setSignIn({ tab, opener }), []);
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

  // Đăng nhập xong thì sheet coi như đã đóng. Khi trang không tải lại (T-354), giữ state này sẽ làm sheet tự mở lại lúc phiên hết.
  if (isSignedIn && signIn) setSignIn(null);

  // Dòng báo "dữ liệu dùng thử chưa gộp được" thuộc về lượt đăng xuất vừa rồi: người khác đăng nhập (dòng báo bị gỡ) thì xoá cờ,
  // để phiên sau hết hạn không làm nó hiện lại. Tải lại trang không qua đây (lúc đó vẫn chưa đăng nhập) nên cờ và mốc hẹn giờ được giữ.
  useEffect(() => {
    if (isLoaded && isSignedIn) setNoticeFlag(false);
  }, [isLoaded, isSignedIn]);

  // T-353: nhớ lượt đăng nhập nào do chính tab này làm xong, để hiện màn "xong" (kể cả sau khi trang tự tải lại).
  useEffect(() => {
    if (isLoaded) watchSignInTurns(window.Clerk);
  }, [isLoaded]);

  if (ssoPending) return <SsoCallback onDone={() => setSsoPending(false)} />;

  return (
    <>
      <SignedIn>
        <AuthedApp onShowSignIn={showSignIn} />
      </SignedIn>
      <SignedOut>
        {/* Guest mode — App chạy bình thường với guest token.
            Không sinh nổi UUID v4 (thiếu cả randomUUID lẫn getRandomValues): không vào chế độ khách, buộc đăng nhập. */}
        {guestOk && <GuestApp onShowSignIn={showSignIn} />}
        {guestOk && <GuestDropNotice />}
        {!guestOk && <AuthSheet onClose={() => {}} forced />}
        {guestOk && signIn && (
          <AuthSheet initialTab={signIn.tab} opener={signIn.opener} onClose={() => setSignIn(null)} />
        )}
      </SignedOut>
    </>
  );
}

function SsoCallback({ onDone }) {
  const { handleRedirectCallback } = useClerk();
  const { isLoaded } = useAuth();
  const ran = useRef(false);
  useEffect(() => {
    if (!isLoaded || ran.current) return;
    ran.current = true;
    watchSignInTurns(window.Clerk);
    noteSocialReturn(window.Clerk);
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
  }, [handleRedirectCallback, onDone, isLoaded]);
  return null;
}

function GuestApp({ onShowSignIn }) {
  // Guest dùng token mặc định (đã set trong api.js)
  return <App isGuest onShowSignIn={onShowSignIn} />;
}

function AuthedApp({ onShowSignIn }) {
  const { getToken, sessionId } = useAuth();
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
  const [claimFailed, setClaimFailed] = useState(false);
  const [warnLost, setWarnLost] = useState(false); // gộp lỗi trên trình duyệt chặn lưu trữ: dữ liệu khách chỉ còn trong trang (T-354)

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
      // Trang tải lại giữa chừng huỷ yêu cầu: đó không phải gộp lỗi, lần tải sau gộp tiếp và vẫn hiện màn "xong".
      let unloading = false;
      const onUnload = () => { unloading = true; };
      window.addEventListener('beforeunload', onUnload);
      api.claimGuest(guestToken)
        .then(() => clearGuestToken())
        .catch((e) => { // claim thất bại không block app; chưa lưu được thì không có màn "xong"
          if (e?.status || !unloading) dropDone();
          setClaimFailed(true);
          setWarnLost(probeStorage());
        })
        .finally(() => {
          window.removeEventListener('beforeunload', onUnload);
          setClaiming(false);
        });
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
      resumeVendorSync();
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
      {warnLost && <ClaimWarning />}
      <App isGuest={false} onShowSignIn={onShowSignIn} onLogout={() => { setSignOutFailed(false); setConfirmOpen(true); }} />
      {confirmOpen && (
        <LogoutDialog busy={signingOut} onConfirm={confirmSignOut} onCancel={() => { if (!busyRef.current) setConfirmOpen(false); }} />
      )}
      {signOutFailed && <SignOutFailedNotice onClose={closeFailed} />}
      {!claimFailed && <AuthDone sessionId={sessionId} />}
    </>
  );
}
