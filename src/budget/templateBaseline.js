// T-303: "Ban đầu" và đích của Reset = phân bổ mẫu của tổng hiện hành. Front KHÔNG giữ bảng tỷ lệ riêng:
// `templatePct` ({ id: pct }) lấy từ GET /budget (back là nguồn duy nhất, BUDGET_TEMPLATE). Phép tính giống back
// (allocateTemplate): phần nguyên + phần dư lớn nhất, hoà thì hạng mục đứng trước trong template thắng. Tổng luôn = T.
export function templateBaselines(templatePct, total) {
  const ids = Object.keys(templatePct || {});
  const T = Math.max(0, Number(total) || 0);
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  const parts = ids.map((id, i) => {
    const exact = r6(T * (Number(templatePct[id]) || 0) / 100);
    const base = Math.floor(exact + 1e-9);
    return { id, i, base, frac: r6(exact - base) };
  });
  // Tổng không nguyên: số triệu nguyên theo phần lẻ lớn nhất, phần lẻ cuối (<1tr) vào hạng mục kế tiếp (như back).
  let left = r6(T - parts.reduce((s, p) => s + p.base, 0));
  [...parts].sort((x, y) => y.frac - x.frac || x.i - y.i).forEach((p) => {
    if (left >= 1 - 1e-9) { p.base += 1; left = r6(left - 1); }
    else if (left > 1e-9) { p.base = r6(p.base + left); left = 0; }
  });
  return Object.fromEntries(parts.map((p) => [p.id, p.base]));
}

export function getCategoryBaseline(catId, budgetTarget, templatePct) {
  const basePct = Number(templatePct?.[catId]) || 0;
  const base = budgetTarget > 0 ? (templateBaselines(templatePct, budgetTarget)[catId] ?? 0) : 0;
  return { basePct, base };
}
