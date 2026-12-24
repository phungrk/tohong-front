/* Thao tác ghi lên kế hoạch (T-320): hàm thuần. */

const byTime = (a, b) => String(a.time ?? '').localeCompare(String(b.time ?? ''));

// Một thao tác (thêm, sửa, xoá, tick) trên một danh sách: list 'task' (trong giai đoạn phId) hoặc 'run' (mốc ngày cưới).
export function applyOp(doc, op) {
  const change = (rows) => {
    if (op.type === 'add') return [...rows, op.item];
    if (op.type === 'delete') return rows.filter((r) => r.id !== op.id);
    return rows.map((r) => (r.id === op.id ? { ...r, ...op.patch } : r));
  };
  if (op.list === 'run') {
    const rundown = change(doc.rundown);
    if (op.type === 'add' || op.patch?.time !== undefined) rundown.sort(byTime);
    return { ...doc, rundown };
  }
  return { ...doc, phases: doc.phases.map((p) => (p.id === op.phId ? { ...p, tasks: change(p.tasks || []) } : p)) };
}
