// Dấu nhớ "tab này vừa đăng nhập xong trong sheet" cho màn "xong" (T-353).
// Ở sessionStorage: riêng từng tab, còn sau lần trang tự tải lại, đăng xuất xoá cùng các khoá th_.
// Chỉ chứa mã phiên và loại lượt, không bao giờ có email hay mật khẩu. Trình duyệt chặn lưu trữ: không có dấu, không có màn.
export const AUTH_DIALOG_NAME = 'Đăng ký hoặc đăng nhập Tơ Hồng';
const KEY = 'th_auth_done';

export function readDone() {
  try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; }
}

export function dropDone() {
  try { sessionStorage.removeItem(KEY); } catch { /* không có gì để xoá */ }
}

// up: lượt này TẠO ra tài khoản. Theo việc đã xảy ra, không theo tab đang chọn hay tuổi tài khoản.
function writeDone(id, up) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ id, up })); } catch { /* bị chặn: không có màn xong */ }
}

// Nghe câu trả lời cho các yêu cầu đăng nhập/đăng ký của CHÍNH tab này: lượt nào "complete" thì ghi phiên nó vừa tạo.
// Phiên đến từ tab khác không đi qua đây. API này của clerk-js không có thì chỉ mất màn xong, không nói sai gì.
const watched = new WeakSet();
export function watchSignInTurns(clerk) {
  if (!clerk?.__unstable__onAfterResponse || watched.has(clerk)) return;
  watched.add(clerk);
  clerk.__unstable__onAfterResponse((_request, response) => {
    const a = response?.payload?.response;
    if (a?.status !== 'complete' || !a.created_session_id) return;
    if (a.object === 'sign_up_attempt') writeDone(a.created_session_id, true);
    else if (a.object === 'sign_in_attempt') writeDone(a.created_session_id, false);
  });
}

// Trở về từ Google/Facebook: lượt đã xong ở phía Clerk trước khi trang này tải, nên đọc từ client.
export function noteSocialReturn(clerk) {
  const client = clerk?.client;
  if (!client) return;
  // Phiên đã đăng xuất có thể còn nằm trong client (status "ended"…): chỉ phiên đang hoạt động mới là của lượt này.
  const live = new Set((client.sessions || []).filter((s) => s.status === 'active').map((s) => s.id));
  for (const [attempt, up] of [[client.signIn, false], [client.signUp, true]]) {
    if (attempt?.status === 'complete' && live.has(attempt.createdSessionId)) writeDone(attempt.createdSessionId, up);
  }
}
