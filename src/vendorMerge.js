// T-355: phần thuần của việc đồng bộ vendor đã lưu (không đụng mạng, không đụng máy).

const EMPTY = { shortlisted: [], confirmed: null };
// Ghi chú đi theo mục trên tài khoản, không đi theo lần lưu hay chốt.
const bare = (vendor) => { const out = { ...vendor }; delete out.note; return out; };

/* Phủ các thay đổi còn chờ gửi lên bản của tài khoản, theo đúng luật máy chủ áp (H3, H4), để màn giữ đúng thay đổi đã bấm (H5).
 * items = [{ cat, vendor, confirmed }]. Trả { catId: { shortlisted, confirmed } }. */
export function overlay(items, ops) {
  const map = new Map(items.map((e) => [`${e.cat}/${e.vendor.id}`, e]));
  const unconfirmCat = (cat) => map.forEach((e, k) => { if (e.cat === cat) map.set(k, { ...e, confirmed: false }); });
  for (const op of ops) {
    const key = `${op.cat}/${op.vendor?.id ?? op.id}`;
    const cur = map.get(key);
    if (op.op === 'add') {
      if (!cur) map.set(key, { cat: op.cat, vendor: bare(op.vendor), confirmed: false });
    } else if (op.op === 'remove') {
      map.delete(key);
    } else if (op.op === 'note') {
      if (cur) map.set(key, { ...cur, vendor: { ...cur.vendor, note: op.note } });
    } else if (op.op === 'confirm') {
      unconfirmCat(op.cat);
      map.set(key, { cat: op.cat, vendor: cur?.vendor || bare(op.vendor), confirmed: true });
    } else if (op.op === 'unconfirm') {
      if (cur) map.set(key, { ...cur, confirmed: false });
    } else if (op.op === 'merge') {
      const mine = cur?.vendor.note || '';
      const theirs = op.vendor.note || '';
      let vendor = cur ? cur.vendor : op.vendor;
      if (cur && theirs && theirs !== mine && !mine.endsWith(`\n${theirs}`)) vendor = { ...vendor, note: mine ? `${mine}\n${theirs}` : theirs };
      const taken = [...map.values()].some((e) => e.cat === op.cat && e.confirmed);
      map.set(key, { cat: op.cat, vendor, confirmed: !!cur?.confirmed || (op.confirmed === true && !taken) });
    }
  }
  const out = {};
  map.forEach((e) => {
    const c = out[e.cat] || (out[e.cat] = { shortlisted: [], confirmed: null });
    c.shortlisted.push(e.vendor);
    if (e.confirmed) c.confirmed = e.vendor;
  });
  return out;
}

/* Đưa danh sách trên màn về bản của tài khoản (đã phủ thay đổi chờ). Giữ thứ tự đang hiện.
 * busy = Map(catId → Set id đang chờ bỏ): hạng mục còn lần bấm chờ ghi ngân sách thì "Đã chốt" theo màn (T-334),
 * và vendor vừa bấm bỏ không hiện lại. */
export function mergeRemote(prev, remote, busy = new Map()) {
  const out = {};
  for (const catId of new Set([...Object.keys(prev), ...Object.keys(remote)])) {
    const p = prev[catId] || EMPTY;
    const r = remote[catId] || EMPTY;
    const byId = new Map(r.shortlisted.map((v) => [v.id, v]));
    const list = p.shortlisted.filter((v) => byId.has(v.id)).map((v) => byId.get(v.id));
    for (const v of r.shortlisted) if (!list.includes(v)) list.push(v);
    const dropping = busy.get(catId);
    if (!dropping) {
      out[catId] = { shortlisted: list, confirmed: r.confirmed };
      continue;
    }
    const shown = new Set(p.shortlisted.map((v) => v.id));
    const kept = list.filter((v) => !dropping.has(v.id) || shown.has(v.id));
    let confirmed = null;
    if (p.confirmed) {
      confirmed = kept.find((v) => v.id === p.confirmed.id) || p.confirmed;
      if (!kept.includes(confirmed)) kept.push(confirmed);
    }
    out[catId] = { shortlisted: kept, confirmed };
  }
  return out;
}
