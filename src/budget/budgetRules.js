// T-316: luật tính của màn Ngân sách (spec products/T-316-sua-ngan-sach-uat3.md, ADR-214). Hàm thuần, trừ chỗ nhớ N.

// Mục con tự nhập = mục con không phải khoản vendor (khoản sinh ra khi chốt vendor).
const isVendorItem = (it) => !!it.vendor || String(it.id || '').startsWith('vendor_');
export const ownItemsSum = (items) => Math.round((items || []).reduce((s, it) => s + (isVendorItem(it) ? 0 : Number(it.amt) || 0), 0) * 1e6) / 1e6;

// H2, luật L = B: tiền mục con tự nhập đổi thì Dự toán = số lớn hơn giữa Dự toán cũ và tổng mới. Tổng không đổi thì giữ nguyên.
export function withItems(cat, items) {
  const before = ownItemsSum(cat.items);
  const after = ownItemsSum(items);
  if (after === before) return { ...cat, items };
  return { ...cat, items, allocated_tr: Math.max(Number(cat.allocated_tr) || 0, after) };
}

// H4: Tuần trăng mật đi từ `from` tới `to`. r = Dự phòng đang có, n = phần tăng chưa rút được từ Dự phòng.
export function honeymoonShift({ from, to, r, n }) {
  let undrawn = Math.min(Math.max(0, n), from);
  let reserve = r;
  const d = to - from;
  if (d > 0) {
    const x = Math.min(d, Math.max(0, r));
    undrawn += d - x;
    reserve = r - x;
  } else if (d < 0) {
    const y = Math.min(-d, undrawn);
    undrawn -= y;
    reserve = r + (-d - y);
  }
  return { reserve: Math.max(0, reserve), undrawn: Math.min(undrawn, to) };
}

// N nhớ trên máy theo cặp đôi; tiền tố th_ nên đăng xuất xoá được (planner/front/auth INV-004).
// N đi cùng số Tuần trăng mật đã lưu (v), không ghi lúc kéo: `sent` ghi ngay trước khi gửi, thành `ok` khi máy chủ nhận.
// Nhờ vậy lưu lỗi rồi tải lại thì N về theo số đã lưu; tải lại lúc đang gửi mà máy chủ đã nhận thì nhận ra qua v.
const undrawnKey = (coupleId) => `th_hm_undrawn_${coupleId}`;
function readRecord(coupleId) {
  try { return JSON.parse(localStorage.getItem(undrawnKey(coupleId))) || null; } catch { return null; }
}
function writeRecord(coupleId, rec) {
  try { localStorage.setItem(undrawnKey(coupleId), JSON.stringify(rec)); } catch { /* storage bị chặn: coi như N = 0 */ }
}
export function sendUndrawn(coupleId, v, n) {
  writeRecord(coupleId, { ...readRecord(coupleId), sent: { v, n } });
}
// Bản ghi đã bị xoá giữa chừng (đăng xuất) thì không tạo lại.
export function commitUndrawn(coupleId) {
  const rec = readRecord(coupleId);
  if (rec?.sent) writeRecord(coupleId, { ok: rec.sent });
}
// N ứng với số Tuần trăng mật máy chủ đang giữ.
export function savedUndrawn(coupleId, v) {
  const rec = readRecord(coupleId);
  if (rec?.sent && rec.sent.v === v && rec.ok?.v !== v) {
    commitUndrawn(coupleId);
    return Math.max(0, Number(rec.sent.n) || 0);
  }
  return Math.max(0, Number(rec?.ok?.n) || 0);
}

// H5: tiền mừng dự kiến. Tỷ lệ tới, hai mức do Capu giữ (ADR-214).
const ATTEND_RATE = 0.75;
// Cùng bộ nhận thành phố với back (lib/vendorMatcher.js normaliseCity, T-169), chỉ phần TP.HCM và Hà Nội.
// Khác back có chủ ý: hồ sơ không có thành phố là mức nhỏ (spec H5).
const BIG_CITY_CODES = ['hcmc', 'tphcm', 'hcm', 'sg', 'hn', 'han'];
const BIG_CITY_NAMES = ['hcmc', 'tphcm', 'hồchíminh', 'hochiminh', 'saigon', 'sàigòn', 'hanoi', 'hànội'];
const isBigCity = (city) => {
  const c = String(city || '').normalize('NFC').toLowerCase().replace(/[.\s]+/g, '');
  return BIG_CITY_CODES.includes(c) || BIG_CITY_NAMES.some((name) => c.includes(name));
};
export function giftEstimate(guests, city) {
  const perGuest = isBigCity(city) ? 1 : 0.5;
  return Math.floor(guests * ATTEND_RATE * perGuest + 0.5 + 1e-9);
}
