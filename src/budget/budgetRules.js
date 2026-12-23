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
const undrawnKey = (coupleId) => `th_hm_undrawn_${coupleId}`;
export function readUndrawn(coupleId) {
  if (!coupleId) return 0;
  try { return Math.max(0, Number(localStorage.getItem(undrawnKey(coupleId))) || 0); } catch { return 0; }
}
export function writeUndrawn(coupleId, n) {
  if (!coupleId) return;
  try {
    if (n > 0) localStorage.setItem(undrawnKey(coupleId), String(n));
    else localStorage.removeItem(undrawnKey(coupleId));
  } catch { /* storage bị chặn: coi như N = 0 */ }
}

// H5: tiền mừng dự kiến. Tỷ lệ tới, hai mức và danh sách thành phố do Capu giữ (ADR-214).
const ATTEND_RATE = 0.75;
const BIG_CITIES = ['TP.HCM', 'TP HCM', 'HCM', 'Hồ Chí Minh', 'TP. Hồ Chí Minh', 'TP Hồ Chí Minh', 'Thành phố Hồ Chí Minh', 'Sài Gòn', 'Hà Nội']
  .map((c) => c.toLowerCase());
export function giftEstimate(guests, city) {
  const perGuest = BIG_CITIES.includes(String(city || '').normalize('NFC').trim().toLowerCase()) ? 1 : 0.5;
  return Math.floor(guests * ATTEND_RATE * perGuest + 0.5 + 1e-9);
}
