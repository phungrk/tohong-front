/* Hiển thị cặp đôi và đếm ngày (T-290, spec T-285). Mọi thứ tính từ hồ sơ; ngày theo lịch Việt Nam (UTC+7), không theo múi giờ thiết bị. */

const VN_OFFSET_MS = 7 * 3600 * 1000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;

/** Hôm nay theo lịch giờ Việt Nam: { y, m, d } (m từ 1). */
export function todayVN(now = Date.now()) {
  const t = new Date(now + VN_OFFSET_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

/** Ngày lịch (m từ 1) đứng trước hôm nay giờ VN; đúng hôm nay thì không (T-319). */
export function isPastDay(y, m, d, now = Date.now()) {
  const t = todayVN(now);
  return Date.UTC(y, m - 1, d) < Date.UTC(t.y, t.m - 1, t.d);
}

/** Số ngày lịch từ hôm nay (giờ VN) đến ngày cưới `YYYY-MM-DD`; âm nếu đã qua; không có ngày thì null. */
export function daysDiffVN(iso, now = Date.now()) {
  const m = DATE_RE.exec(String(iso || ''));
  if (!m) return null;
  const wed = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const t = new Date(now + VN_OFFSET_MS);
  const today = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
  return Math.round((wed - today) / 86400000);
}

/** Như `daysDiffVN` nhưng ngày cưới đã qua thì 0 (thẻ đếm ngược, đầu màn Kế hoạch). */
export function daysUntilVN(iso, now = Date.now()) {
  const d = daysDiffVN(iso, now);
  return d == null ? null : Math.max(0, d);
}

/** `YYYY-MM-DD` -> `dd·mm·yyyy` (menu trái); không hợp lệ -> null. */
export function dotDate(iso) {
  const m = DATE_RE.exec(String(iso || ''));
  return m ? `${m[3]}·${m[2]}·${m[1]}` : null;
}

/** `YYYY-MM-DD` -> `dd.mm` (đầu màn Kế hoạch); không hợp lệ -> null. */
export function dayMonth(iso) {
  const m = DATE_RE.exec(String(iso || ''));
  return m ? `${m[3]}.${m[2]}` : null;
}

const lastInitial = (name) => {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  return (Array.from(words[words.length - 1])[0] || '').toLocaleUpperCase('vi');
};

/** Khối cặp đôi của menu trái từ hồ sơ; thiếu dữ liệu thì chữ trung tính, không bao giờ có tên giả. */
export function coupleLabel({ bride, groom, date } = {}) {
  const b = String(bride || '').trim(), g = String(groom || '').trim();
  const bi = lastInitial(b), gi = lastInitial(g);
  const d = dotDate(date);
  return {
    names: `${b || 'Cô dâu'} & ${g || 'Chú rể'}`,
    initials: bi && gi ? `${bi}&${gi}` : '&',
    date: d ? `Cưới · ${d}` : 'Chưa chọn ngày cưới',
  };
}
