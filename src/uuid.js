// Bộ sinh UUID v4 dùng chung (T-256, ADR-171 phụ lục 1).
// Ưu tiên crypto.randomUUID; trang http/ngữ cảnh không an toàn thì dựng từ getRandomValues đúng chuẩn v4.
// Không sinh nổi (thiếu cả hai) thì trả null; không bao giờ dùng Math.random cho token khách.
const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

export function uuidV4() {
  const c = typeof crypto !== 'undefined' ? crypto : null;
  if (c && typeof c.randomUUID === 'function') {
    try { return c.randomUUID(); } catch { /* rơi xuống getRandomValues */ }
  }
  if (c && typeof c.getRandomValues === 'function') {
    try {
      const b = c.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      const h = Array.from(b, (x) => HEX[x]);
      return `${h.slice(0, 4).join('')}-${h.slice(4, 6).join('')}-${h.slice(6, 8).join('')}-${h.slice(8, 10).join('')}-${h.slice(10, 16).join('')}`;
    } catch { /* null */ }
  }
  return null;
}

export function canMakeUuid() {
  return uuidV4() !== null;
}

// Cho id không phải danh tính (analytics, mã yêu cầu): luôn trả chuỗi, không ném lỗi.
export function looseId() {
  return uuidV4() || `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}
