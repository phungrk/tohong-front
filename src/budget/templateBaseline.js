// T-303: "Ban đầu" và đích của Reset = phân bổ mẫu của tổng hiện hành. Front KHÔNG giữ bảng tỷ lệ riêng:
// `templatePct` ({ id: pct }) lấy từ GET /budget (back là nguồn duy nhất, BUDGET_TEMPLATE). Phép tính giống back
// (allocateTemplate): phần nguyên + phần dư lớn nhất, hoà thì hạng mục đứng trước trong template thắng. Tổng luôn = T.
export function templateBaselines(templatePct, total) {
  const ids = Object.keys(templatePct || {});
  const T = Math.max(0, Math.round(Number(total) || 0));
  const parts = ids.map((id, i) => {
    const num = T * (Number(templatePct[id]) || 0);
    return { id, i, base: Math.floor(num / 100), frac: num % 100 };
  });
  let left = T - parts.reduce((s, p) => s + p.base, 0);
  [...parts].sort((x, y) => y.frac - x.frac || x.i - y.i).forEach((p) => { if (left > 0) { p.base += 1; left -= 1; } });
  return Object.fromEntries(parts.map((p) => [p.id, p.base]));
}

export function getCategoryBaseline(catId, budgetTarget, templatePct) {
  const basePct = Number(templatePct?.[catId]) || 0;
  const base = budgetTarget > 0 ? (templateBaselines(templatePct, budgetTarget)[catId] ?? 0) : 0;
  return { basePct, base };
}
