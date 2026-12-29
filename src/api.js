// API client cho Workers backend (edge/). Dev: trỏ thẳng localhost:8787 (CORS đã bật).
// Token: dev bypass ("Bearer dev"). Khi gắn Clerk thật, thay getToken() bằng token Clerk.

const BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8787';
const DEV_TOKEN = import.meta.env.VITE_DEV_TOKEN || 'dev';

// ── Guest token ──────────────────────────────────────────────────────────────
// Token khách hợp lệ = "guest_" + UUID v4 chữ thường (T-256). Backend từ chối mọi dạng khác (401).
// localStorage dùng được: lưu ở th_guest_token (chỉ ghi khi chưa có token hợp lệ).
// localStorage không dùng được: token ngẫu nhiên trong bộ nhớ cho phiên trang, mất khi tải lại.
// Không bao giờ có token cố định/dùng chung.
import { uuidV4 } from './uuid.js';
import { saveBegin, saveEnd } from './pendingWrites.js';

// T-336: nghe mọi lần đọc được ngân sách (để đối chiếu lần bấm vendor còn dở từ lần mở trước).
const budgetReaders = new Set();
export const onBudgetRead = (fn) => { budgetReaders.add(fn); return () => budgetReaders.delete(fn); };

const GUEST_TOKEN_KEY = 'th_guest_token';
const GUEST_RE = /^guest_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const isValidGuestToken = (t) => typeof t === 'string' && GUEST_RE.test(t);

let memToken = null;       // token trong bộ nhớ khi localStorage không dùng được
let storageBlocked = false;
const listeners = new Set();
function setBlocked() {
  if (storageBlocked) return;
  storageBlocked = true;
  listeners.forEach((f) => f());
}

// Trả token khách hợp lệ, hoặc null nếu không sinh nổi UUID v4 (khi đó không được gửi token khách).
export function getGuestToken() {
  if (memToken) return memToken;
  let stored = null;
  try {
    stored = localStorage.getItem(GUEST_TOKEN_KEY);
  } catch {
    setBlocked();
  }
  if (isValidGuestToken(stored)) return stored;
  const id = uuidV4();
  if (!id) return null;
  const t = 'guest_' + id;
  if (storageBlocked) { memToken = t; return t; }
  try {
    localStorage.setItem(GUEST_TOKEN_KEY, t);
  } catch {
    setBlocked();
    memToken = t;
  }
  return t;
}

// Token khách đang dùng để claim sau đăng nhập; không sinh token mới. Null nếu không có token hợp lệ.
export function peekGuestToken() {
  if (memToken) return memToken;
  try {
    const s = localStorage.getItem(GUEST_TOKEN_KEY);
    return isValidGuestToken(s) ? s : null;
  } catch {
    return null;
  }
}

export function clearGuestToken() {
  memToken = null;
  try { localStorage.removeItem(GUEST_TOKEN_KEY); } catch { /* noop */ }
}

// Cho thông báo "trình duyệt chặn lưu trữ" (useSyncExternalStore).
export function subscribeStorageBlocked(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
// Thăm dò mà không sinh token khách (T-354: dùng khi đã đăng nhập, sinh token ở đó là thêm một lượt gộp thừa).
export function probeStorage() {
  if (storageBlocked) return true;
  try {
    localStorage.setItem('th_probe', '1');
    localStorage.removeItem('th_probe');
  } catch {
    setBlocked();
  }
  return storageBlocked;
}
export function isStorageBlocked() {
  getGuestToken(); // đảm bảo đã thăm dò localStorage
  return storageBlocked;
}

// Mặc định: dùng guest token; khi Clerk đăng nhập, ghi đè bằng setTokenProvider
let tokenProvider = () => getGuestToken();
export function setTokenProvider(fn) {
  tokenProvider = fn;
}
export function resetTokenProvider() {
  tokenProvider = () => getGuestToken();
}

async function authHeaders(extra = {}) {
  let token = await tokenProvider();
  // Clerk sometimes returns null on first call — retry once after a short wait
  if (!token) {
    await new Promise((r) => setTimeout(r, 300));
    token = await tokenProvider();
  }
  if (!token) throw new Error('Phiên đăng nhập chưa sẵn sàng. Vui lòng tải lại trang.');
  return { Authorization: `Bearer ${token}`, ...extra };
}

// Lỗi API: giữ message cũ (data.error || "HTTP n"), thêm err.status và err.code (= data.error).
async function apiError(res) {
  const data = await res.json().catch(() => ({}));
  const err = new Error(data.error || `HTTP ${res.status}`);
  err.status = res.status;
  err.code = typeof data.error === 'string' ? data.error : null;
  return err;
}

async function reqRaw(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: await authHeaders(
      body ? { 'Content-Type': 'application/json' } : {},
    ),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw await apiError(res);
  return res.json();
}

// Mọi lần ghi (không phải GET) được đếm là "đang chờ" tới khi có phản hồi, để Trang chủ tải số liệu sau khi lần ghi vừa xong (T-290).
function req(method, path, body) {
  if (method === 'GET') return reqRaw(method, path, body);
  saveBegin();
  return reqRaw(method, path, body).finally(saveEnd);
}

// Returns null on 404 instead of throwing — for resources that may not yet exist.
async function reqOrNull(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: await authHeaders(body ? { 'Content-Type': 'application/json' } : {}),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw await apiError(res);
  return res.json();
}

export const api = {
  getMe: () => req('GET', '/api/me'),

  createCouple: (input) => req('POST', '/api/couples', input),

  getProfile: (coupleId) => req('GET', `/api/couples/${coupleId}`),

  updateProfile: (coupleId, patch) => req('PATCH', `/api/couples/${coupleId}`, patch),

  listConversations: (coupleId, limit = 20) =>
    req('GET', `/api/couples/${coupleId}/conversations?limit=${limit}`),

  async getMessages(coupleId, conversationId) {
    const messages = [];
    let after = null;
    let conversation;

    do {
      const query = after ? `?after=${encodeURIComponent(after)}&limit=50` : '?limit=50';
      const page = await req(
        'GET',
        `/api/couples/${coupleId}/conversations/${conversationId}/messages${query}`,
      );
      conversation = page.conversation;
      messages.push(...(page.messages || []));
      after = page.next_cursor || null;
    } while (after);

    return { conversation, messages, next_cursor: null };
  },

  // ── Thành viên / lời mời (API có sẵn, không đổi) ──────────────────────────
  // GET → { members, invites (pending) }; POST body { email, role: member|viewer|owner } → { ok: true }
  listMembers: (coupleId) => req('GET', `/api/couples/${coupleId}/members`),
  inviteMember: (coupleId, { email, role }) =>
    req('POST', `/api/couples/${coupleId}/members`, { email, role }),

  // ── Summary ────────────────────────────────────────────────────────────────
  getSummary: (coupleId) => req('GET', `/api/couples/${coupleId}/summary`),

  // ── Budget ─────────────────────────────────────────────────────────────────
  getBudget: (coupleId) => reqOrNull('GET', `/api/couples/${coupleId}/budget`).then((doc) => {
    if (doc?.categories) budgetReaders.forEach((fn) => { try { fn(coupleId, doc); } catch (e) { console.error(e); } });
    return doc;
  }),
  // T-319: lần ghi ngân sách không mang số khách. Số khách chỉ ghi qua hồ sơ (onboarding, tab Khách mời); nếu gửi kèm, một lần ghi tới muộn
  // hay một màn cũ sẽ được máy chủ coi là đổi số khách và đè số mới. Thiếu `guests` thì máy chủ đọc số khách từ hồ sơ.
  putBudget: (coupleId, body) => req('PUT', `/api/couples/${coupleId}/budget`, { ...body, guests: undefined }),

  // ── Timeline ───────────────────────────────────────────────────────────────
  getTimeline: (coupleId) => reqOrNull('GET', `/api/couples/${coupleId}/timeline`),
  putTimeline: (coupleId, body) => req('PUT', `/api/couples/${coupleId}/timeline`, body),

  // ── Guests ─────────────────────────────────────────────────────────────────
  getGuests: (coupleId) => req('GET', `/api/couples/${coupleId}/guests`),
  addGuest: (coupleId, body) => req('POST', `/api/couples/${coupleId}/guests`, body),
  updateGuest: (coupleId, gid, patch) => req('PATCH', `/api/couples/${coupleId}/guests/${gid}`, patch),
  deleteGuest: (coupleId, gid) => req('DELETE', `/api/couples/${coupleId}/guests/${gid}`),

  // ── Guest claim ────────────────────────────────────────────────────────────
  // Gọi sau khi user đăng ký/đăng nhập Clerk để di trú dữ liệu guest → account
  claimGuest: (guestToken) => req('POST', '/api/claim', { guestToken }),

  // ── Subscription ───────────────────────────────────────────────────────────
  getSubscription: (coupleId) => req('GET', `/api/couples/${coupleId}/subscription`),
  extendTrial: (coupleId) => req('POST', `/api/couples/${coupleId}/subscription/trial`),

  // ── Nâng cấp gói: chỉ tạo yêu cầu, Tơ Hồng kích hoạt thủ công sau khi nhận chuyển khoản ──
  requestUpgrade: (coupleId, plan, contact) =>
    req('POST', `/api/couples/${coupleId}/upgrade-request`, { plan, ...(contact ? { contact } : {}) }),
  getUpgradeRequest: (coupleId) => req('GET', `/api/couples/${coupleId}/upgrade-request`),

  // ── Nhờ Tơ Hồng kết nối vendor ─────────────────────────────────────────────
  createConnectRequest: (coupleId, body) =>
    req('POST', `/api/couples/${coupleId}/connect-requests`, body),
  listConnectRequests: (coupleId) => req('GET', `/api/couples/${coupleId}/connect-requests`),
  // ids ≤ 50 → { vendors: { [id]: { hidden, price_source, priceMin, priceMax } | null } }
  getVendorStatuses: (ids) => req('POST', '/api/vendors/status', { ids }),

  // ── AI features ────────────────────────────────────────────────────────────
  getBriefing: (coupleId) => reqOrNull('GET', `/api/couples/${coupleId}/briefing`),
  getBudgetProposal: (coupleId) => reqOrNull('GET', `/api/couples/${coupleId}/budget/proposal`),
  getTimelineSuggestions: (coupleId) => reqOrNull('GET', `/api/couples/${coupleId}/timeline/suggestions`),

  // ── Vendor matching ────────────────────────────────────────────────────────
  matchVendors: (coupleId, { category, limit, offset, minScore, ids } = {}) => {
    const params = new URLSearchParams({ coupleId: coupleId || '' });
    if (ids) params.set('ids', ids.join(',')); // điểm cho đúng các id (tối đa 50), không LLM; không áp category/limit/offset/minScore
    if (category) params.set('category', category);
    if (limit != null) params.set('limit', limit);
    if (offset != null) params.set('offset', offset);
    if (minScore != null) params.set('minScore', minScore);
    return req('GET', `/api/vendors/match?${params}`);
  },

  getVendorCategories: (coupleId) =>
    req('GET', `/api/vendors/categories?coupleId=${coupleId || ''}`),

  getVendorDetail: (vendorId, coupleId) =>
    req('GET', `/api/vendors/${vendorId}?coupleId=${coupleId || ''}`),

  // Tra một vendor trong pool hiện tại để lấy ảnh (vendor đã lưu từ trước). KHÔNG gửi coupleId:
  // có coupleId thì backend tính lại phần ghép và gọi LLM trả phí cho từng vendor.
  getVendorPhotos: (vendorId) =>
    req('GET', `/api/vendors/${encodeURIComponent(vendorId)}`),

  // T-355: từng thay đổi của vendor đã lưu. Không tính vào "đang chờ ghi" (T-290): yêu cầu treo không được giữ Trang chủ.
  saveVendorOps: (coupleId, ops) => reqRaw('POST', `/api/couples/${coupleId}/shortlist`, { ops }),

  addToShortlist: (coupleId, vendorId) =>
    req('POST', `/api/couples/${coupleId}/shortlist`, { vendorId }),

  removeFromShortlist: (coupleId, vendorId) =>
    req('DELETE', `/api/couples/${coupleId}/shortlist/${vendorId}`),

  dismissVendor: (coupleId, vendorId) =>
    req('POST', `/api/couples/${coupleId}/dismiss`, { vendorId }),

  getVendorPrefs: (coupleId) =>
    reqOrNull('GET', `/api/couples/${coupleId}/shortlist`),

  // ── Admin (chỉ ADMIN_USER_IDS; còn lại 403 forbidden) ─────────────────────
  adminMe: () => req('GET', '/api/admin/me'),
  adminMembersSummary: ({ refresh } = {}) =>
    req('GET', `/api/admin/members-summary${refresh ? '?refresh=1' : ''}`),
  // Danh sách thành viên (T-043): POST để từ khoá nằm trong thân, không vào URL. Vẫn là thao tác chỉ đọc.
  adminMembersList: ({ page, size, q }) =>
    req('POST', '/api/admin/members-list', { page, size, q }),
  adminAudit: ({ action, cursor, limit } = {}) => {
    const q = new URLSearchParams();
    if (action) q.set('action', action);
    if (cursor) q.set('cursor', cursor);
    if (limit) q.set('limit', limit);
    return req('GET', `/api/admin/audit?${q}`);
  },
  adminConnectList: (status = 'open') =>
    req('GET', `/api/admin/connect-requests?status=${encodeURIComponent(status)}`),
  adminConnectGet: (id) => req('GET', `/api/admin/connect-requests/${id}`),
  adminConnectPatch: (id, body) => req('PATCH', `/api/admin/connect-requests/${id}`, body),
  adminUpgradeList: (status = 'pending') =>
    req('GET', `/api/admin/upgrade-requests?status=${encodeURIComponent(status)}`),
  adminUpgradeActivate: (coupleId, note) =>
    req('POST', `/api/admin/upgrade-requests/${coupleId}/activate`, { note: note || '' }),
  adminUpgradeReject: (coupleId, note) =>
    req('POST', `/api/admin/upgrade-requests/${coupleId}/reject`, { note }),
  adminLegacyList: () => req('GET', '/api/admin/legacy-subscriptions'),
  adminLegacyRevoke: (coupleId) =>
    req('POST', `/api/admin/couples/${coupleId}/subscription/revoke`, { note: '' }),
  adminLegacyKeep: (coupleId) =>
    req('POST', `/api/admin/couples/${coupleId}/subscription/keep`, { note: '' }),
  adminVendors: ({ category, label, q, offset, limit } = {}) => {
    const p = new URLSearchParams();
    if (category) p.set('category', category);
    if (label) p.set('label', label);
    if (q) p.set('q', q);
    if (offset) p.set('offset', offset);
    if (limit) p.set('limit', limit);
    return req('GET', `/api/admin/vendors?${p}`);
  },
  // Bảng enrich vendor (T-124): Approve / Sửa thủ công chỉ ghi review chờ áp dụng.
  adminEnrichList: ({ filter, status, category, q, offset, limit } = {}) => {
    const p = new URLSearchParams();
    if (filter && filter !== 'all') p.set('filter', filter);
    if (status && status !== 'all') p.set('status', status);
    if (category) p.set('category', category);
    if (q) p.set('q', q);
    if (offset) p.set('offset', offset);
    if (limit) p.set('limit', limit);
    return req('GET', `/api/admin/vendor-enrich?${p}`);
  },
  adminEnrichReview: (id, body) =>
    req('PUT', `/api/admin/vendor-enrich/${encodeURIComponent(id)}/review`, body),
  adminEnrichDetail: (id) => req('GET', `/api/admin/vendor-enrich/${encodeURIComponent(id)}/detail`),
  adminEnrichWithdraw: (id) =>
    req('DELETE', `/api/admin/vendor-enrich/${encodeURIComponent(id)}/review`),
  adminVendorGet: (id) => req('GET', `/api/admin/vendors/${encodeURIComponent(id)}`),
  adminVendorPut: (id, body) =>
    req('PUT', `/api/admin/vendors/${encodeURIComponent(id)}/override`, body),
  adminVendorDelete: (id, expectedVersion, reason) =>
    req('POST', `/api/admin/vendors/${encodeURIComponent(id)}/delete`, { expected_version: expectedVersion, reason }),
  adminVendorRestore: (id, expectedVersion) =>
    req('POST', `/api/admin/vendors/${encodeURIComponent(id)}/restore`, { expected_version: expectedVersion }),
  adminVendorClear: (id, expectedVersion) =>
    req('DELETE', `/api/admin/vendors/${encodeURIComponent(id)}/override`, { expected_version: expectedVersion }),

  /**
   * Stream chat (SSE). handlers: { onAccepted, onConversation, onChunk, onMeta, onIntent, onAction, onDone, onError }
   * Trả về Promise resolve khi stream kết thúc.
   */
  async streamChat(coupleId, { conversationId, message, context }, handlers = {}) {
    const res = await fetch(`${BASE}/api/couples/${coupleId}/chat`, {
      method: 'POST',
      headers: await authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ conversationId, message, ...(context != null ? { context } : {}) }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(data.error || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    handlers.onAccepted?.(); // server đã nhận tin (T-315)

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const dispatch = (eventName, dataStr) => {
      let data;
      try {
        data = JSON.parse(dataStr);
      } catch {
        return;
      }
      if (eventName === 'conversation') handlers.onConversation?.(data);
      else if (eventName === 'chunk') handlers.onChunk?.(data.text || '');
      else if (eventName === 'intent') handlers.onIntent?.(data);
      else if (eventName === 'meta') handlers.onMeta?.(data);
      else if (eventName === 'action') handlers.onAction?.(data);
      else if (eventName === 'done') handlers.onDone?.();
      else if (eventName === 'error')
        handlers.onError?.(data.message || 'Lỗi không xác định', data);
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // SSE: các block ngăn bằng "\n\n"
      let sep;
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);

        let eventName = 'message';
        let dataStr = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event: ')) eventName = line.slice(7).trim();
          else if (line.startsWith('data: ')) dataStr += line.slice(6);
        }
        if (dataStr) dispatch(eventName, dataStr);
      }
    }
  },
};
