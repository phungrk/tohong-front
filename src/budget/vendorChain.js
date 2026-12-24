/* T-334: các lần bấm chốt / huỷ chốt / bỏ của một hạng mục đã có trả lời hết. Màn = bản đã lưu trước lần bấm đầu + chỉ những lần ghi được
 * ("chốt X" thay vendor đang chốt; "huỷ/bỏ X" chỉ gỡ của chính X). Câu báo theo lần bấm cuối còn việc phải ghi. */
export function settleChain({ base, presses }) {
  let confirmed = base;
  let counted = [];
  for (const p of presses) {
    if (p.add) {
      counted.push(p);
      if (p.ok) confirmed = p.add;
      continue;
    }
    const stored = confirmed?.id === p.id;
    if (p.active && stored) counted.push(p);
    else if (p.active) counted = counted.filter((x) => !x.add); // tự rút lần chốt chưa lưu được: không còn gì để báo
    if (p.ok && stored) confirmed = null;
  }
  const last = counted[counted.length - 1];
  return { confirmed, failed: last && !last.ok ? last : null };
}

/* Đưa danh sách trên màn về kết quả đó: vendor máy chủ còn giữ khoản thì hiện lại (đúng chỗ cũ) và là đã chốt. */
export function settledCat(cur, baseList, confirmed) {
  const list = [...cur.shortlisted];
  if (!confirmed) return { ...cur, shortlisted: list, confirmed: null };
  if (!list.some((v) => v.id === confirmed.id)) {
    const i = baseList.findIndex((v) => v.id === confirmed.id);
    list.splice(i < 0 ? list.length : Math.min(i, list.length), 0, confirmed);
  }
  return { ...cur, shortlisted: list, confirmed: list.find((v) => v.id === confirmed.id) };
}
