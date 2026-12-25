// T-187: một khuôn cho mọi số tiền (triệu đồng) cặp đôi thấy: |x| làm tròn một lần 1 chữ số (nửa đúng lên),
// dấu phẩy thập phân, bỏ ",0", không phân cách nghìn; r = 0 thì "0" không dấu. Thiếu giá trị thì chuỗi rỗng.
// fmtTr(x) -> "4,6" | fmtTr(-3.75) -> "-3,8" | fmtTr(1.15, { plus: true }) -> "+1,2" | fmtTr(-3.75, { minus: '−' }) -> "−3,8"
export function fmtTr(x, { plus = false, minus = '-' } = {}) {
  if (x == null || x === '') return '';
  const n = Number(x);
  if (!Number.isFinite(n)) return '';
  const r = Math.round(Math.abs(n) * 10) / 10;
  const body = String(r).replace('.', ',');
  if (r === 0) return '0';
  return n < 0 ? `${minus}${body}` : plus ? `+${body}` : body;
}

// T-193: giá rỗng = bỏ khuyết, null, chuỗi rỗng (hoặc không phải số); số 0 là giá thật.
const emptyPrice = (x) => x == null || x === '' || !Number.isFinite(Number(x));

// "4tr–4,6tr" (hạng mục theo gói) hoặc "4tr–4,6tr/bàn" (nhà hàng có nguồn giá). Hai đầu cùng chữ thì một số.
// Chỗ MỘT giá (range = false): "4tr"; rỗng -> "Chưa có giá".
// Chỗ KHOẢNG (range = true): đầu dưới rỗng -> "Đến 5tr"; đầu trên rỗng -> "Từ 4tr"; cả hai rỗng -> "Chưa có giá".
export function priceText(min, max, perTable = false, range = false) {
  const unit = perTable ? '/bàn' : '';
  const noMin = emptyPrice(min);
  const b = max && !emptyPrice(max) ? fmtTr(max) : '';
  if (noMin && !(range && b)) return 'Chưa có giá';
  if (noMin) return `Đến ${b}tr${unit}`;
  const a = fmtTr(min);
  if (range && emptyPrice(max)) return `Từ ${a}tr${unit}`;
  return `${a}tr${b && b !== a ? `–${b}tr` : ''}${unit}`;
}

// "4,3–4,8tr" / "25–27tr" / "4,2tr" (câu "Giá hiện tại trên Tơ Hồng: …", một chữ "tr" ở cuối)
export function rangeTr(min, max) {
  const a = fmtTr(min);
  const b = max != null ? fmtTr(max) : '';
  return `${a}${b && b !== a ? `–${b}` : ''}tr`;
}

// T-193: giá "từ" để hiển thị của một vendor: adaptVendor giữ giá nguyên gốc ở priceShown (null = chưa có giá);
// vendor đã lưu từ trước không có trường này thì dùng priceTotal.
export const shownMin = (v) => (v && 'priceShown' in v ? v.priceShown : (v?.priceTotal ?? v?.price));

// T-312: giá đoán (back đánh dấu price_basis) luôn kèm "(ước tính)"; "Chưa có giá" thì không.
export const ESTIMATE_SUFFIX = '(ước tính)';
export const isEstimateBasis = (basis) => basis === 'estimate_category' || basis === 'estimate_default';
export const withEstimate = (text, basis) => (isEstimateBasis(basis) ? `${text} ${ESTIMATE_SUFFIX}` : text);

// Loại giá của vendor đã lưu: theo lúc lưu; bản ghi lưu từ trước (không có trường priceBasis) thì theo loại giá hiện tại của back (info).
export const savedPriceBasis = (v, info) => (v && 'priceBasis' in v ? v.priceBasis : info?.price_basis);

// T-301: MỘT chữ giá cho một vendor ở mọi chỗ cặp đôi thấy giá riêng của vendor đó.
// "5tr–16,2tr" | "4tr" (hai đầu cùng chữ) | "Đến 7tr" (chỉ đầu trên) | "Từ 3tr" (chỉ đầu dưới) | "Chưa có giá"; nhà hàng theo bàn thêm "/bàn" ở cuối.
export function vendorPriceText(v, perTable = !!v?.perTable, basis = v?.priceBasis) {
  const a = shownMin(v);
  const b = v?.priceMax;
  const noA = emptyPrice(a);
  const noB = emptyPrice(b);
  if (noA && noB) return 'Chưa có giá';
  const unit = perTable ? '/bàn' : '';
  if (noA) return withEstimate(`Đến ${fmtTr(b)}tr${unit}`, basis);
  if (noB) return withEstimate(`Từ ${fmtTr(a)}tr${unit}`, basis);
  const fa = fmtTr(a);
  const fb = fmtTr(b);
  return withEstimate(fa === fb ? `${fa}tr${unit}` : `${fa}tr–${fb}tr${unit}`, basis);
}

// T-301: số tiền ghi vào khoản khi chốt vendor không phải nhà hàng: trung điểm của khoảng giá, làm tròn một lần
// một chữ số lẻ (nửa đúng lên); chỉ một đầu thì chính đầu đó; không đầu nào thì 0.
export function vendorAmount(v) {
  const a = shownMin(v);
  const b = v?.priceMax;
  const noA = emptyPrice(a);
  const noB = emptyPrice(b);
  const r1 = (x) => Math.round(x * 10) / 10;
  if (noA && noB) return 0;
  if (noA) return r1(Number(b));
  if (noB) return r1(Number(a));
  return r1((Number(a) + Number(b)) / 2);
}
