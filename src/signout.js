// Đăng xuất sạch dữ liệu tài khoản trên máy (T-287 / T-292).
// Mọi việc ghi bền phải xong TRƯỚC khi gọi signOut của Clerk: Clerk 5 điều hướng cứng và không phát "chưa đăng nhập" ở trang đã bấm.
import { peekGuestToken, clearGuestToken, resetTokenProvider } from './api.js';
import { reset as resetAnalytics } from './analytics.js';
import { reset as resetUnanswered } from './unanswered.js';
import { resetSaved } from './vendorMemory.js';
import { reset as resetVendorSync } from './vendorSync.js';

// Khoá của thiết bị (chỉ ở localStorage): không thuộc tài khoản, không bị xoá.
const DEVICE_KEYS = ['th_guest_token', 'th_anon_id', 'th_install_hint_off'];
const ACCOUNT_PREFIX = 'th_';
export const CLAIM_TIMEOUT_MS = 5000;

// Dòng báo "dữ liệu dùng thử chưa gộp được đã bị xoá": cờ ở sessionStorage, khoá KHÔNG có tiền tố th_.
// Giá trị: 'pending' (chưa hiện lần nào) hoặc mốc thời gian (ms) của lần hiện đầu tiên.
export const NOTICE_KEY = 'notice_guest_dropped';
export const NOTICE_MS = 10000; // trong khoảng 8-12 giây kể từ lần hiện đầu

function wipe(store, keepDevice) {
  try {
    const keys = [];
    for (let i = 0; i < store.length; i++) keys.push(store.key(i));
    for (const k of keys) {
      if (k && k.startsWith(ACCOUNT_PREFIX) && !(keepDevice && DEVICE_KEYS.includes(k))) store.removeItem(k);
    }
  } catch { /* storage không dùng được: không có gì để xoá */ }
}

// Xoá mọi khoá tiền tố th_ ở localStorage và sessionStorage, trừ khoá thiết bị. Khoá không có tiền tố th_ không bao giờ bị đụng.
export function clearAccountKeys() {
  wipe(localStorage, true);
  wipe(sessionStorage, false);
  resetVendorSync(); // hàng chờ vendor trong bộ nhớ; yêu cầu đang bay không được ghi lại (T-355)
  resetUnanswered(); // bản trong bộ nhớ app và các yêu cầu đang chờ
  resetSaved(); // vendor giữ trong trang khi bị chặn lưu trữ (T-354)
}

export function setNoticeFlag(on) {
  try {
    if (on) sessionStorage.setItem(NOTICE_KEY, 'pending');
    else sessionStorage.removeItem(NOTICE_KEY);
  } catch { /* ignore */ }
}

function claimWithin(claim, token, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('claim timeout')), ms);
    Promise.resolve().then(() => claim(token)).then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

// Điều 3a-d của spec: thử gộp token khách một lần (tối đa 5 giây), bỏ token khách, xoá khoá tài khoản,
// reset analytics, ghi cờ dòng báo. Trả { dropped } = token khách chưa gộp được đã bị bỏ.
export async function prepareSignOut(claim) {
  const token = peekGuestToken();
  let dropped = false;
  if (token) {
    try { await claimWithin(claim, token, CLAIM_TIMEOUT_MS); } catch { dropped = true; }
    clearGuestToken();
  }
  clearAccountKeys();
  resetAnalytics();
  return { dropped };
}

// Điều 4: xử lý sự kiện "đăng xuất" (bất kỳ lý do nào) ở trang này. Idempotent. Không bao giờ gọi /api/claim.
// seenGuestToken = token khách trang này thấy lúc đăng nhập: chỉ bỏ token nếu còn đúng giá trị đó.
function handleSignedOutEvent(seenGuestToken) {
  clearAccountKeys();
  resetAnalytics();
  if (seenGuestToken && peekGuestToken() === seenGuestToken) clearGuestToken();
  resetTokenProvider(); // chỉ ở đây, không lúc bấm: Clerk lỗi thì người dùng vẫn đăng nhập và phải dùng token Clerk của mình
}

// Theo dõi chuyển trạng thái đăng nhập của trang (một AuthGate mỗi trang). Gọi trong lúc render của cổng đăng nhập để việc dọn
// xong TRƯỚC khi cây khách dựng lần đầu (khách không thấy và không ghi lại dữ liệu tài khoản cũ).
// Clerk 5 ở trang đã bấm không bao giờ phát "chưa đăng nhập" (đã dọn ở bước bấm); các trang khác chỉ có lối này.
const watch = { signedIn: false, guestToken: null };
export function observeAuth(isLoaded, isSignedIn) {
  if (!isLoaded) return;
  if (isSignedIn && !watch.signedIn) {
    watch.signedIn = true;
    watch.guestToken = peekGuestToken();
  } else if (!isSignedIn && watch.signedIn) {
    const seen = watch.guestToken;
    watch.signedIn = false;
    watch.guestToken = null;
    handleSignedOutEvent(seen);
  }
}
