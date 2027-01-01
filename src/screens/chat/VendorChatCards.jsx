import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../ui/Icon.jsx';
import { useShowAfter, SkelRegion, Bar } from '../../ui/Skel.jsx';
import { Avatar } from '../../ui/atoms.jsx';
import { VENDOR_CATEGORIES, useVendorCtx } from '../VendorCtx.jsx';
import { api } from '../../api.js';
import { track } from '../../analytics.js';
import { priceBand } from '../../journey.js';
import { CardShell, CardHead, CardAction, GhostBtn } from './cards.jsx';
import { ConnectAction } from './ConnectAction.jsx';
import { fmtTr, vendorPriceText, withEstimate, isEstimateBasis, ESTIMATE_SUFFIX } from '../../ui/priceText.js';
import { CAT_FALLBACK_GRAD, GENERIC_FALLBACK_GRAD, cssBg, usablePhotos } from '../../vendorImageUrls.js';
import { PhotoCredit } from '../../ui/PhotoCredit.jsx';
import { readSavedSig, sameSig, sigLabel } from '../../budget/savedBudgetSig.js';
import { useVendorBackgrounds } from '../../vendorImages.js';
import { topAllOver, mixedSummary } from './listHead.js';
import { VendorIllustration } from '../../vendorIllustrations.jsx';

const VCMP_MAX = 5; // anchor + tối đa 4 vendor khác trong bảng so sánh

export const ChatActionsCtx = createContext({ pushUser: () => {}, pushAI: () => {} });
export const useChatActions = () => useContext(ChatActionsCtx);

/* Map vendor từ API (/api/vendors/match) → shape mà các card + luồng save/budget dùng. */
function adaptVendor(bv, catId) {
  const bk = bv.match?.scoreBreakdown || {};
  // Ảnh Google phải kèm tên tác giả (T-156): ảnh Google thiếu tên không vào gallery; tên đi cùng từng ảnh (photoCredits, cùng chỉ số).
  const usable = usablePhotos(bv.photos);
  const photoUrls = usable.map((p) => p.url);
  const fallbackGrad = CAT_FALLBACK_GRAD[catId] || GENERIC_FALLBACK_GRAD;
  const gallery = photoUrls.length
    ? photoUrls.map(cssBg)
    : [fallbackGrad];
  const spec = bv.spec || (bv.tags || []).slice(0, 2).join(' · ');
  const out = {
    id: bv.id,
    name: bv.name,
    priceTotal: bv.priceMin ?? bv.price ?? 0,   // dùng giá "từ" làm ước lượng cho budget
    priceShown: bv.priceMin ?? bv.price ?? null, // T-193: giá "từ" nguyên gốc để HIỂN THỊ (null/"" = chưa có giá; priceTotal ép null thành 0 cho phép tính)
    priceMax: bv.priceMax ?? null,
    priceSource: bv.price_source || null,       // 'verified' | 'estimated' (backend overlay)
    priceLabel: bv.price_label || null,         // nhãn giá nguyên văn từ back (T-164); thiếu => nhãn dự phòng theo priceSource
    perTable: catId === 'venue' && !!bv.price_basis, // nhà hàng có nguồn giá: giá theo bàn
    priceBasis: bv.price_basis || null,         // T-312: giá đoán thì chữ giá kèm "(ước tính)"; lưu cùng vendor
    hidden: bv.hidden === true,
    priceUnit: spec,
    rating: bv.rating ?? 0,
    rv: bv.reviewCount ?? 0,
    match: bv.match?.totalScore ?? 0,           // 0–100
    spec,
    location: bv.city || '',
    capacity: bv.capacity?.max ?? bv.capacity?.min ?? null,
    gallery,                                    // ≥1 background-shorthand strings (real photo(s) or gradient fallback)
    grad: gallery[0],
    reasons: (bv.match?.reasons || []).map((r) => (typeof r === 'string' ? r : r.label)),
    why: bv.match?.whyThisVendor || '',
    // T-167: dòng phép so ngân sách nguyên văn từ back (front không tự tính); back cũ không có trường => rỗng, không hiện gì.
    budgetBasisText: typeof bv.match?.budgetBasis?.text === 'string' ? bv.match.budgetBasis.text : '',
    over: bv.match?.overBudget === true,        // T-312: back báo đầu thấp của giá vượt dự toán hạng mục (front không tự tính)
    includes: bv.tags || [],
    breakdown: {
      budget: Math.round((bk.budget ?? 0.5) * 100),
      style:  Math.round((bk.style ?? 0.5) * 100),
      avail:  Math.round((bk.availability ?? 0.5) * 100),
      // T-300: chỉ back báo "confirmed" mới hiện thanh lịch; thiếu/null/giá trị lạ = chưa xác nhận.
      availConfirmed: bv.match?.availabilityStatus === 'confirmed',
    },
    // Google Maps text reviews — real, but only scraped for a minority of vendors
    // (see tools/generate-vendor-pool.js). A handful of quotes, not a full sample.
    reviews: (bv.reviews || [])
      .filter((r) => r.text)
      .map((r) => ({ name: r.author || 'Khách trên Google Maps', rating: r.rating || Math.round(bv.rating || 5), text: r.text })),
    description: bv.description || '',
  };
  // Không liệt kê (không lưu vào máy cùng vendor đã lưu): tên tác giả chỉ để hiện ghi công trong phiên này.
  Object.defineProperty(out, 'photoCredits', { value: usable.map((p) => p.credit), enumerable: false });
  return out;
}

/* Bản sao vendor với trường mới. `photoCredits` không liệt kê nên spread `{ ...v }` làm mất tên tác giả ảnh (T-189): luôn đi qua hàm này. */
function withFields(v, extra) {
  const out = { ...v, ...extra };
  if (v && v.photoCredits) Object.defineProperty(out, 'photoCredits', { value: v.photoCredits, enumerable: false });
  return out;
}

/* ── SaveFlash ─────────────────────────────────────────────── */
function SaveFlash({ visible, name }) {
  if (!visible) return null;
  return (
    <div style={{ position: 'fixed', bottom: 90, left: '50%', transform: 'translateX(-50%)',
      zIndex: 9999, pointerEvents: 'none', boxSizing: 'border-box', width: 'max-content',
      maxWidth: 'calc(min(100%, var(--app-max)) - 32px)', whiteSpace: 'nowrap', // 100% không tính thanh cuộn, khớp khung app
      background: 'var(--sage-500)', color: '#fff', borderRadius: 'var(--r-pill)',
      padding: '9px 18px', display: 'flex', alignItems: 'center', gap: 8,
      fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600,
      boxShadow: '0 4px 20px rgba(0,0,0,0.25)' }}>
      <Icon name="heart" size={15} color="#fff" sw={2.5} style={{ flexShrink: 0 }} />
      {/* chỉ phần tên bị cắt "…"; hai đầu câu giữ nguyên */}
      <span style={{ display: 'flex', minWidth: 0 }}>
        <span style={{ flexShrink: 0, whiteSpace: 'pre' }}>Đã lưu </span>
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
        <span style={{ flexShrink: 0, whiteSpace: 'pre' }}> vào Vendors</span>
      </span>
    </div>
  );
}

/* ── Match badge ─────────────────────────────────────────────── */
function MatchBadge({ pct }) {
  const color = pct >= 90 ? 'var(--son-500)' : pct >= 80 ? 'var(--kim-500,#c69b2a)' : 'var(--ink-400)';
  return (
    <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700,
      color, background: 'var(--card)', border: `1.5px solid ${color}`,
      borderRadius: 999, padding: '2px 8px', flexShrink: 0 }}>
      {pct}%
    </span>
  );
}

/* T-312: vendor vượt dự toán không mang điểm % hay nhãn "phù hợp". */
function OverBudgetBadge() {
  return (
    <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, lineHeight: 1.3, color: 'var(--ink-500)',
      background: 'var(--card)', border: '1.5px solid var(--line-200)', borderRadius: 999, padding: '2px 8px', flexShrink: 0 }}>
      Vượt dự toán
    </span>
  );
}

/* T-312: chữ giá ở đầu thẻ chi tiết; "(ước tính)" nhỏ hơn và không bị ngắt giữa chừng khi xuống dòng. */
function HeadPrice({ v }) {
  const text = vendorPriceText(v);
  if (!isEstimateBasis(v.priceBasis) || !text.endsWith(ESTIMATE_SUFFIX)) return text;
  return <>{text.slice(0, -ESTIMATE_SUFFIX.length)}<span style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>{ESTIMATE_SUFFIX}</span></>;
}

/* Màu + nhãn định tính suy ra từ điểm match (dùng chung cho pill/nhãn). */
function vMatchColor(pct) {
  return pct >= 90 ? 'var(--son-500)' : pct >= 80 ? 'var(--kim-600,#b8860b)' : 'var(--ink-400)';
}
function vMatchLabel(pct) {
  return pct >= 90 ? 'Rất phù hợp' : pct >= 80 ? 'Khá phù hợp' : 'Phù hợp';
}

/* ── Trạng thái nhỏ trong card (loading / error / empty) ───────── */
/* Một dòng cho khối điểm của thẻ chi tiết: đang lấy / lấy lỗi / không có điểm (T-171, T-182). */
function ScoreStaleNote({ stale, onRetry, bare }) {
  if (!stale) return null;
  const body = stale === 'updating'
    ? 'Đang cập nhật điểm…'
    : stale === 'none'
    ? 'Chưa có điểm cho vendor này' // 2xx nhưng vendor không có điểm (không qua lọc cứng/ẩn): không phải lỗi, không có nút Thử lại
    : <>Chưa cập nhật được điểm. <button type="button" onClick={onRetry} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', font: 'inherit', fontWeight: 700, color: 'var(--son-600)' }}>Thử lại</button></>;
  if (bare) return <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--ink-500)' }}>{body}</div>;
  return <CardNote icon={stale === 'error' ? 'triangle-alert' : 'sparkles'}>{body}</CardNote>;
}

function CardNote({ icon, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '16px 14px',
      fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--ink-500)' }}>
      <Icon name={icon} size={15} color="var(--ink-400)" sw={1.8} />
      {children}
    </div>
  );
}

/* ── VPickerChatCard ─────────────────────────────────────────── */
export function VPickerChatCard() {
  const { getCatStatus, getCatBudget } = useVendorCtx();
  const { pushUser, pushAI, findList } = useChatActions();

  const pick = (cat) => {
    pushUser(`Tôi muốn xem ${cat.name}`);
    if (findList) findList(cat.id); else pushAI(VMatchChatCard, { catId: cat.id }); // T-182: chọn hạng mục áp luật "đọc số đã lưu rồi in hoặc không in"

  };

  return (
    <CardShell gold>
      <CardHead icon="store" kicker="Tơ Hồng gợi ý" title="Chọn danh mục vendor" />
      <div style={{ padding: '6px 0 2px' }}>
        {VENDOR_CATEGORIES.map((cat) => {
          const status = getCatStatus(cat.id);
          return (
            <button key={cat.id} type="button" onClick={() => pick(cat)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12,
                padding: '11px 14px', background: 'transparent', border: 'none', cursor: 'pointer',
                borderBottom: '1px solid var(--line-100)', textAlign: 'left' }}>
              <span style={{ width: 36, height: 36, borderRadius: 'var(--r-sm)', flexShrink: 0,
                background: 'var(--son-50)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={cat.icon} size={18} color={cat.color} sw={1.8} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 600, color: 'var(--ink-900)' }}>{cat.name}</div>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)', marginTop: 1 }}>Budget ~{fmtTr(getCatBudget(cat.id))}tr</div>
              </span>
              {status === 'confirmed' && (
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--sage-500)', flexShrink: 0 }} />
              )}
              {status === 'shortlisted' && (
                <Icon name="bookmark" size={14} color="var(--kim-500,#c69b2a)" sw={2} />
              )}
              <Icon name="chevron-right" size={16} color="var(--ink-300)" sw={1.8} />
            </button>
          );
        })}
      </div>
    </CardShell>
  );
}

/* ── Typewriter ─────────────────────────────────────────────────
   Gõ intro từng chữ kiểu chat. Bấm để hiện ngay (skip). text ổn định
   trong vòng đời card nên effect chỉ chạy 1 lần khi mount. */
function Typewriter({ text, speed = 12, onDone, borderBottom, style: styleProp }) {
  const [len, setLen] = useState(0);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; });

  const markDone = () => {
    if (!doneRef.current) { doneRef.current = true; onDoneRef.current?.(); }
  };

  useEffect(() => {
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setLen(i);
      if (i >= text.length) { clearInterval(id); markDone(); }
    }, speed);
    return () => clearInterval(id);
  }, [text, speed]);

  const typing = len < text.length;
  const finish = () => { setLen(text.length); markDone(); };

  return (
    <div onClick={typing ? finish : undefined}
      style={{ padding: '11px 14px 12px', fontFamily: 'var(--font-body)', fontSize: 14,
        lineHeight: 1.6, color: 'var(--ink-700)', cursor: typing ? 'pointer' : 'default',
        borderBottom: borderBottom ? '1px solid var(--line-100)' : 'none',
        ...styleProp }}>
      {text.slice(0, len)}
      {typing && <span className="vm-caret">▌</span>}
    </div>
  );
}

/* ── VMatchChatCard ─────────────────────────────────────────── */
export function VMatchChatCard({ catId, sig }) {
  const { coupleId, saved, saveVendor } = useVendorCtx();
  const { pushUser, pushAI } = useChatActions();
  const [flash, setFlash] = useState(null);
  const [vendors, setVendors] = useState(null);  // null = đang tải
  const [total, setTotal] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [whyThoseVendors, setWhyThoseVendors] = useState('');
  const [noFit, setNoFit] = useState(null);      // T-312: { budgetTr, minPriceTr } khi mọi vendor của cả hạng mục đều vượt dự toán
  const [phase, setPhase] = useState('loading');  // loading → cards
  const loadedRef = useRef(false);   // đã từng có danh sách
  const countRef = useRef(0);        // số hàng đang có
  // T-182: danh sách đóng băng sau khi hiện (không lấy lại điểm khi số đổi); `sig` = số đã lưu mà danh sách này dùng, ghi thành nhãn.
  const [moreBlocked, setMoreBlocked] = useState(false);  // "Xem thêm" khi số đã đổi: câu cố định, ẩn nút
  const [moreErr, setMoreErr] = useState(false);          // "Xem thêm" mà đọc dự toán lỗi
  const pageRef = useRef(0);          // số trang danh sách đã hiện (đo vendor_list_viewed)
  const listTrackedRef = useRef(false);
  const showSk = useShowAfter(vendors === null && !error); // skeleton sau ~150ms (T-061)

  const cat = VENDOR_CATEGORIES.find((c) => c.id === catId);
  const { bgOf, stateOf, creditOf } = useVendorBackgrounds(vendors, catId); // ảnh hỏng không hiện: thay bằng ảnh tốt khác hoặc ảnh mặc định

  useEffect(() => {
    let alive = true;
    api.matchVendors(coupleId, { category: catId, limit: Math.max(5, countRef.current) })
      .then((res) => {
        if (!alive) return;
        const list = (res?.vendors || []).map((v) => adaptVendor(v, catId));
        // Một lần mỗi lần hiện thẻ (kể cả 0 kết quả); fetch lại do đổi coupleId không bắn lại.
        if (!listTrackedRef.current) {
          listTrackedRef.current = true;
          pageRef.current = 1;
          track('vendor_list_viewed', { journey: 'vendor', category: catId, page: 1, result_count: list.length });
        }
        countRef.current = list.length;
        loadedRef.current = true;
        setVendors(list);
        setTotal(res?.total ?? list.length);
        setWhyThoseVendors(res?.whyThoseVendors || '');
        setNoFit(res?.noFit || null);
        setError(false);
        setPhase('cards');
      })
      .catch(() => {
        if (!alive) return;
        if (!loadedRef.current) setError(true);
      });
    return () => { alive = false; };
  }, [catId, coupleId]);

  const loadMore = () => {
    if (loadingMore || !vendors) return;
    // Already have extra vendors cached — just expand
    if (vendors.length > 5) { setExpanded(true); return; }
    setLoadingMore(true);
    // H5: chỉ thêm hàng khi số đã lưu hiện tại bằng số danh sách này đã dùng (không trộn hai số).
    const check = sig === undefined ? Promise.resolve(true) : readSavedSig(coupleId, catId).then((now) => {
      if (now === null) { setMoreErr(true); return false; }
      setMoreErr(false);
      if (sameSig(now, sig)) return true;
      setMoreBlocked(true);
      return false;
    });
    check
      .then((ok) => (ok ? api.matchVendors(coupleId, { category: catId, limit: 5, offset: vendors.length }) : null))
      .then((res) => {
        if (!res) return;
        const more = (res?.vendors || []).map((v) => adaptVendor(v, catId));
        pageRef.current += 1;
        track('vendor_list_viewed', { journey: 'vendor', category: catId, page: pageRef.current, result_count: more.length });
        countRef.current += more.length;
        setVendors((prev) => [...prev, ...more]);
        setTotal(res?.total ?? total);
        setExpanded(true);
      })
      .catch(() => {})
      .finally(() => setLoadingMore(false));
  };

  if (!cat) return null;

  const showCards = phase === 'cards';
  const hasMore = vendors !== null && vendors.length < total;
  const visibleVendors = vendors ? (expanded ? vendors : vendors.slice(0, 5)) : [];
  const bestIdx = visibleVendors.findIndex((v) => !v.over); // dải "PHÙ HỢP NHẤT": nơi không vượt đầu tiên
  const topOver = !noFit && topAllOver(vendors); // T-329: 5 hàng đầu đều vượt => không gọi danh sách là "phù hợp"
  const summaryText = mixedSummary(vendors) ?? whyThoseVendors; // T-341
  const showExpandBtn = showCards && !moreBlocked && vendors !== null && !expanded && (hasMore || vendors.length > 5);
  const showCollapseBtn = showCards && expanded;

  const savedIds = (saved[catId]?.shortlisted || []).map((v) => v.id);

  const onSave = (e, v) => {
    e.preventDefault();
    e.stopPropagation();
    saveVendor(catId, v, 'list');
    setFlash(v.name);
    setTimeout(() => setFlash(null), 1900);
  };

  const onDetail = (v) => {
    pushUser(`Xem chi tiết ${v.name}`);
    pushAI(VDetailChatCard, { catId, vendor: v }); // chi tiết luôn chấm theo số đã lưu tại lúc mở, không theo số của danh sách này
  };

  return (
    <>
      <SaveFlash visible={!!flash} name={flash} />
      <CardShell gold>
        <CardHead icon={cat.icon}
          kicker={noFit || topOver ? 'Để tham khảo' : vendors ? 'Gợi ý phù hợp' : 'Tơ Hồng đang tìm…'}
          title={cat.name} />
        {sigLabel(sig) && (
          <div style={{ padding: '0 14px 4px', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-500)' }}>{sigLabel(sig)}</div>
        )}

        {vendors === null && !error && showSk && (
          // Khớp hàng thật: ảnh bìa 100x100 + 3 dòng chữ, padding hàng 11px 14px
          <SkelRegion style={{ padding: '4px 0 2px' }}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ display: 'flex', gap: 11, padding: '11px 14px', borderBottom: i < 2 ? '1px solid var(--line-100)' : 'none' }}>
                <Bar h={100} w={100} />
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 2 }}>
                  <Bar h={14} w="80%" /><Bar h={12} w="50%" /><Bar h={12} w="65%" />
                </div>
              </div>
            ))}
          </SkelRegion>
        )}
        {error && (
          <CardNote icon="triangle-alert">Không tải được gợi ý. Thử lại sau giúp Tơ Hồng nhé.</CardNote>
        )}
        {moreErr && !moreBlocked && (
          <div style={{ padding: '6px 14px', fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--ink-500)' }}>
            Chưa đọc được dự toán.{' '}
            <button type="button" onClick={loadMore} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', font: 'inherit', fontWeight: 700, color: 'var(--son-600)' }}>Thử lại</button>
          </div>
        )}
        {moreBlocked && (
          <div style={{ padding: '6px 14px', fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--ink-500)' }}>
            Dự toán đã đổi, không thêm được vendor vào danh sách này. Mở lại Tìm vendor để xem danh sách mới.
          </div>
        )}
        {vendors !== null && !error && vendors.length === 0 && (
          <CardNote icon="search-x">Chưa tìm thấy vendor phù hợp cho danh mục này.</CardNote>
        )}

        {noFit && showCards && (
          <div style={{ padding: '6px 14px 4px', fontFamily: 'var(--font-body)', fontSize: 14, lineHeight: 1.5, color: 'var(--ink-900)' }}>
            <div>Chưa tìm thấy vendor phù hợp với dự toán {fmtTr(noFit.budgetTr)}tr cho hạng mục này.</div>
            <div>Giá thấp nhất hiện có từ {withEstimate(`${fmtTr(noFit.minPriceTr)}tr`, noFit.minPriceEstimated ? 'estimate_default' : null)}. Bạn thử tăng dự toán hạng mục lên ít nhất {fmtTr(noFit.minPriceTr)}tr.</div>
          </div>
        )}

        {/* whyThoseVendors is shown below the list now (moved out of the list) */}

        {visibleVendors.length > 0 && showCards && (
          <div style={{ padding: '4px 0 2px' }}>
            {visibleVendors.map((v, i) => {
              const rank = i + 1;
              const isSaved = savedIds.includes(v.id);
              const mc = vMatchColor(v.match);
              const info = [v.location, v.spec].filter(Boolean).join(' · ');
              return (
                <a key={v.id} href="#" onClick={(e) => { e.preventDefault(); onDetail(v); }}
                  className="vm-card-in"
                  style={{ display: 'block', textDecoration: 'none', padding: '11px 14px',
                    animationDelay: `${i * 80}ms`,
                    borderBottom: i < visibleVendors.length - 1 ? '1px solid var(--line-100)' : 'none' }}>
                  <div style={{ display: 'flex', gap: 11, alignItems: 'stretch' }}>
                    {/* thumbnail — tim nổi góc phải-trên, thứ hạng góc trái-trên */}
                    <div style={{ width: 100, alignSelf: 'stretch', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <div style={{ flex: 1, minHeight: 100,
                      borderRadius: 'var(--r-sm)', background: bgOf(v), position: 'relative', overflow: 'hidden' }}>
                      {stateOf(v) === 'bad' && <VendorIllustration catId={catId} large />}
                      <span style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(43,36,32,0.6)',
                        color: '#fff', fontSize: 12, fontWeight: 700, borderRadius: 999, padding: '1px 7px',
                        fontFamily: 'var(--font-ui)' }}>#{rank}</span>
                      <button type="button" onClick={(e) => onSave(e, v)}
                        style={{ position: 'absolute', top: 5, right: 5, width: 28, height: 28, borderRadius: '50%',
                          border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: isSaved ? 'var(--son-500)' : 'rgba(255,255,255,0.85)',
                          boxShadow: '0 1px 4px rgba(0,0,0,0.22)' }}>
                        <Icon name="heart" size={15} color={isSaved ? '#fff' : 'var(--ink-500)'}
                          fill={isSaved ? '#fff' : 'none'} sw={isSaved ? 2.5 : 1.9} />
                      </button>
                      {i === bestIdx && (
                        <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, background: 'var(--son-500)',
                          color: '#fff', fontSize: 12, fontWeight: 700, letterSpacing: '0.04em', textAlign: 'center',
                          padding: '3px 0', fontFamily: 'var(--font-ui)' }}>
                          PHÙ HỢP NHẤT
                        </span>
                      )}
                    </div>
                    </div>
                    {/* info — thứ tự listing */}
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                      <div style={{ fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 600, color: 'var(--ink-900)',
                        overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere' }}>{v.name}</div>
                      {/* match pill + nhãn định tính */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                        {v.over ? <OverBudgetBadge /> : (<>
                        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: '#fff',
                          background: mc, borderRadius: 6, padding: '2px 6px' }}>{v.match}%</span>
                        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: mc }}>
                          {vMatchLabel(v.match)}
                        </span>
                        </>)}
                      </div>
                      {/* sao + điểm + (review) */}
                      {v.rating > 0 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 3, marginTop: 4 }}>
                          <Icon name="star" size={12} color="var(--kim-500,#c69b2a)" fill="var(--kim-500,#c69b2a)" sw={1.5} />
                          <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--ink-700)' }}>{v.rating}</span>
                          {v.rv > 0 && <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)' }}>({v.rv})</span>}
                        </div>
                      )}
                      {/* vị trí · spec */}
                      {info && (
                        <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-500)', marginTop: 4,
                          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{info}</div>
                      )}
                      {/* giá trọn gói — đẩy xuống đáy */}
                      <div style={{ marginTop: 'auto', paddingTop: 5, fontFamily: 'var(--font-ui)', fontSize: 13.5,
                        fontWeight: 700, color: 'var(--ink-900)' }}>
                        {vendorPriceText(v)}
                      </div>
                    </div>
                  </div>
                  {/* ghi công ảnh (T-156): dưới cả hàng, hết bề ngang, để không bóp ô ảnh */}
                  <PhotoCredit credit={creditOf(v)} style={{ marginTop: 4 }} />
                  {/* dải "Tơ Hồng gợi ý" — full-width, AI-first */}
                  {v.reasons.length > 0 && (
                    <div style={{ marginTop: 9, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                      <Icon name="sparkles" size={13} color="var(--son-400)" sw={1.8} style={{ flexShrink: 0, marginTop: 1 }} />
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {v.reasons.slice(0, 2).map((r) => (
                          <span key={r} style={{ fontSize: 12, fontWeight: 600, color: 'var(--sage-600,#4d7a59)',
                            background: 'var(--sage-50,#edf7ee)', border: '1px solid var(--sage-200,#b8d9be)',
                            borderRadius: 999, padding: '2px 7px' }}>{r}</span>
                        ))}
                      </div>
                    </div>
                  )}
                </a>
              );
            })}
            <div style={{ textAlign: 'center', padding: '8px 14px 2px', fontFamily: 'var(--font-ui)',
              fontSize: 12, color: 'var(--ink-300)' }}>
              Chạm card để xem chi tiết
            </div>
          </div>
        )}

        {/* moved intro: show whyThoseVendors under the vendor list */}
        {summaryText && !noFit && !topOver && vendors?.length > 0 && (
          <Typewriter text={summaryText} borderBottom={false}
            onDone={() => { /* no-op: already showing cards */ }} />
        )}

        {(showExpandBtn || showCollapseBtn) && (
          <div style={{ padding: '10px 14px 4px', borderTop: '1px solid var(--line-100)' }}>
            {showExpandBtn && (
              <button type="button" onClick={loadMore} disabled={loadingMore}
                style={{ width: '100%', padding: '9px 0', borderRadius: 'var(--r-pill)',
                  border: '1.5px solid var(--son-300)', background: 'transparent',
                  cursor: loadingMore ? 'default' : 'pointer', opacity: loadingMore ? 0.6 : 1,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 600, color: 'var(--son-600)' }}>
                {loadingMore
                  ? <><Icon name="loader" size={14} color="var(--son-500)" sw={2} /> Đang tải…</>
                  : <><Icon name="chevron-down" size={14} color="var(--son-500)" sw={2} /> Xem thêm {Math.min(5, total - vendors.length)} vendor</>
                }
              </button>
            )}
            {showCollapseBtn && (
              <button type="button" onClick={() => setExpanded(false)}
                style={{ width: '100%', padding: '9px 0', borderRadius: 'var(--r-pill)',
                  border: '1.5px solid var(--line-200)', background: 'transparent',
                  cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 600, color: 'var(--ink-500)' }}>
                <Icon name="chevron-up" size={14} color="var(--ink-400)" sw={2} /> Thu gọn
              </button>
            )}
          </div>
        )}
      </CardShell>
    </>
  );
}

/* ── VReviewsBlock ─────────────────────────────────────────────
   Vài trích đoạn đánh giá thật (Google Maps) khi có — chỉ ~1 phần nhỏ vendor
   có dữ liệu này (xem adaptVendor). Không claim "đủ N đánh giá": chỉ nói
   "nổi bật" vì đây là mẫu, không phải toàn bộ rv lượt đánh giá. */
function VReviewsBlock({ vendor }) {
  const [open, setOpen] = useState(false);
  const reviews = vendor.reviews || [];
  if (reviews.length === 0) return null;
  const preview = reviews[0];
  return (
    <div style={{ padding: '2px 15px 12px' }}>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 600, color: 'var(--ink-900)', marginBottom: 8 }}>
        Đánh giá nổi bật
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        {(open ? reviews : [preview]).map((r, i) => (
          <div key={i} style={{ padding: '9px 11px', background: 'var(--sand)', border: '1px solid var(--line-100)', borderRadius: 'var(--r-md)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--dao-100)', display: 'flex',
                alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700,
                color: 'var(--son-600)', flexShrink: 0 }}>{r.name.charAt(0)}</span>
              <span style={{ flex: 1, minWidth: 0, fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--ink-900)',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0, fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--kim-700)' }}>
                <Icon name="star" size={10} color="var(--kim-500,#c69b2a)" sw={2} /> {r.rating}
              </span>
            </div>
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--ink-700)', lineHeight: 1.5 }}>{r.text}</div>
          </div>
        ))}
      </div>
      {reviews.length > 1 && (
        <button type="button" onClick={() => setOpen((o) => !o)} style={{ width: '100%', marginTop: 8, background: 'none',
          border: '1px solid var(--line-200)', borderRadius: 999, padding: '7px 0', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
          fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--ink-700)' }}>
          {open ? 'Thu gọn' : `Xem ${reviews.length} đánh giá nổi bật`}
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={12} color="var(--ink-500)" />
        </button>
      )}
    </div>
  );
}

/* ── VDetailChatCard ─────────────────────────────────────────── */
export function VDetailChatCard({ catId, vendor: vendor0 }) {
  const { coupleId, saved, saveVendor, getCatBudget, guests, budgetReady } = useVendorCtx();
  // T-182 (spec T-179 H4): mỗi thẻ chi tiết MỚI chấm theo số đã lưu tại lúc mở (phản hồi chi tiết mang cả điểm), không theo số của danh sách chứa hàng đã bấm; rồi đóng băng.
  const [live, setLive] = useState(null);           // { match, over, breakdown, reasons, budgetBasisText } hoặc { none: true } (2xx không có điểm)
  const [failed, setFailed] = useState(false);
  const [retryN, setRetryN] = useState(0);
  const stale = !vendor0 || !coupleId ? null : live ? (live.none ? 'none' : null) : failed ? 'error' : 'updating';
  const skelWait = stale === 'updating';           // T-185: chờ điểm -> skeleton (sau ~150ms), không số tạm, không chữ chờ
  const showSkel = useShowAfter(skelWait, 150);
  const vendor = useMemo(() => {
    if (!vendor0 || !live || live.none) return vendor0;
    return withFields(vendor0, { match: live.match, over: live.over, breakdown: live.breakdown, reasons: live.reasons, budgetBasisText: live.budgetBasisText });
  }, [vendor0, live]);
  const aiSeenRef = useRef(false);
  const { pushUser, pushAI } = useChatActions();
  const [flash, setFlash] = useState(false);
  const [galIdx, setGalIdx] = useState(0);
  const [descOpen, setDescOpen] = useState(false);
  // why: câu template từ list; swap → bản AI khi về.
  const [why, setWhy] = useState(vendor?.why || '');
  // typing=true khi AI text về và khác template → chạy Typewriter animation.
  const [typing, setTyping] = useState(false);
  const [hidden, setHidden] = useState(false); // admin vừa ẩn vendor này → "không còn nhận đặt"
  const { galleryOf, stateOf, creditsOf } = useVendorBackgrounds([vendor], catId);

  const cat = VENDOR_CATEGORIES.find((c) => c.id === catId);
  const isSaved = (saved[catId]?.shortlisted || []).some((v) => v.id === vendor?.id);

  // vendor_viewed: một lần mỗi lần mở chi tiết. Chờ ngân sách tải xong để nhóm giá không bị 'unknown' oan.
  const viewTrackedRef = useRef(false);
  const budgetForCat = getCatBudget(catId); // MỘT SỐ (triệu); 0 = thiếu
  useEffect(() => {
    if (viewTrackedRef.current || !vendor?.id || (coupleId && !budgetReady)) return;
    viewTrackedRef.current = true;
    track('vendor_viewed', {
      journey: 'vendor',
      vendor_id: vendor.id,
      category: catId,
      price_band: priceBand({ catId, vendor, allocatedTr: budgetForCat, guestCount: guests }),
      price_verified: vendor.priceSource === 'verified',
      source: 'chat',
    });
  }, [vendor, catId, coupleId, budgetReady, budgetForCat, guests]);

  // Lazy: bấm xem chi tiết mới gọi AI (backend cache theo profile-hash).
  useEffect(() => {
    if (!vendor?.id || !coupleId) return;
    let alive = true;
    api.getVendorDetail(vendor.id, coupleId)
      .then((res) => {
        if (!alive) return;
        if (res?.vendor?.hidden) setHidden(true);
        const aiText = res?.match?.whyThisVendor;
        if (aiText) {
          setWhy(aiText);
          // Chỉ chạy Typewriter khi AI sinh câu khác template, và chỉ ở lần mở đầu (lấy lại điểm không gõ lại câu).
          if (!aiSeenRef.current && aiText !== (vendor?.why || '')) setTyping(true);
          aiSeenRef.current = true;
        }
        if (!res?.match) { setLive({ none: true }); return; } // 2xx mà không có điểm: "Chưa có điểm cho vendor này", không kẹt lỗi
        const a = adaptVendor({ ...(res.vendor || {}), id: vendor.id, match: res.match }, catId);
        setLive({ match: a.match, over: a.over, breakdown: a.breakdown, reasons: a.reasons, budgetBasisText: a.budgetBasisText });
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [vendor?.id, coupleId, retryN]);

  if (!cat || !vendor) return null;
  const over = !stale && vendor.over; // T-312: trước khi phản hồi điểm về thì không nói gì về vượt dự toán

  const gallery = galleryOf(vendor); // chỉ ảnh tải được; hết ảnh thì 1 ảnh mặc định (không chấm chuyển ảnh)
  const galShow = Math.min(galIdx, gallery.length - 1);
  const galCredit = creditsOf(vendor)[galShow] || null; // tác giả của CHÍNH ảnh đang xem

  const onSave = () => {
    saveVendor(catId, vendor, 'detail');
    setFlash(true);
    setTimeout(() => setFlash(false), 1900);
  };

  const onCompare = () => {
    pushUser(`So sánh ${vendor.name} với vendor khác`);
    pushAI(VPickerMultiChatCard, { catId, anchor: live?.none ? withFields(vendor, { noScore: true, match: 0, over: false, reasons: [], budgetBasisText: '' }) : vendor });
  };

  return (
    <>
      <SaveFlash visible={flash} name={vendor.name} />
      <CardShell gold>
        <CardHead icon={cat.icon} kicker="Chi tiết vendor" title={vendor.name} />

        {/* 1. Gallery — ảnh thật (1–4 ảnh tuỳ vendor) hoặc gradient fallback */}
        <div style={{ height: 150, position: 'relative', flexShrink: 0, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', inset: 0, background: gallery[galShow], transition: 'background .25s ease' }} />
          {stateOf(vendor) === 'bad' && <VendorIllustration catId={catId} large />}
          <PhotoCredit credit={galCredit} overlay left={9} bottom={gallery.length > 1 ? 22 : 9} />
          <button type="button" onClick={onSave} disabled={isSaved} style={{ position: 'absolute', top: 9, right: 9,
            width: 32, height: 32, borderRadius: '50%', border: 'none', cursor: isSaved ? 'default' : 'pointer',
            background: isSaved ? 'var(--son-500)' : 'rgba(0,0,0,0.32)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="heart" size={15} color="#fff" sw={isSaved ? 2.4 : 1.8} fill={isSaved ? '#fff' : 'none'} />
          </button>
          {gallery.length > 1 && (
            <div style={{ position: 'absolute', bottom: 9, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 5 }}>
              {gallery.map((_, i) => (
                <button key={i} type="button" onClick={() => setGalIdx(i)} style={{ height: 6, borderRadius: 999, border: 'none',
                  cursor: 'pointer', padding: 0, width: i === galShow ? 20 : 6,
                  background: i === galShow ? '#fff' : 'rgba(255,255,255,0.5)', transition: 'width .2s ease' }} />
              ))}
            </div>
          )}
        </div>

        {/* 2. Định danh — tên, sao, địa điểm, giá */}
        <div style={{ padding: '12px 15px', borderBottom: '1px solid var(--line-100)', display: 'flex',
          alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 600, color: 'var(--ink-900)', lineHeight: 1.2 }}>{vendor.name}</div>
            {vendor.rating > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
                <Icon name="star" size={12} color="var(--kim-500,#c69b2a)" sw={2} />
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--kim-700)' }}>{vendor.rating}</span>
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)' }}>({vendor.rv})</span>
              </div>
            )}
            {(vendor.location || vendor.spec) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                <Icon name="map-pin" size={11} color="var(--ink-400)" />
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-500)' }}>
                  {[vendor.location, vendor.spec].filter(Boolean).join(' · ')}
                </span>
              </div>
            )}
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0, maxWidth: '55%' }}>
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 18, fontWeight: 700, color: 'var(--son-600)', lineHeight: 1.15, fontVariantNumeric: 'tabular-nums' }}>
              <HeadPrice v={vendor} />
            </div>
            {vendor.priceUnit && <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)', marginTop: 2 }}>{vendor.priceUnit}</div>}
          </div>
        </div>

        {/* 3. Phân tích AI — bars + lý do, gộp trong khối kim-50. Chờ điểm: skeleton (T-185). */}
        {(() => {
          const hid = { visibility: showSkel ? 'visible' : 'hidden' }; // chưa tới mốc: giữ đúng chỗ, không vẽ
          const Wrap = skelWait && showSkel ? SkelRegion : 'div';
          return (
        <Wrap style={{ padding: '11px 14px', background: 'var(--kim-50)', borderBottom: '1px solid var(--kim-100)' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--kim-700)', textTransform: 'uppercase',
            letterSpacing: '0.07em', marginBottom: 9, fontFamily: 'var(--font-ui)', display: skelWait ? 'flex' : undefined, alignItems: 'center', gap: 8, minHeight: 15 }}>
            {stale ? 'Phân tích AI' : over ? 'Phân tích AI · Vượt dự toán' : `Phân tích AI · ${vendor.match}% phù hợp`}
            {skelWait && <Bar h={11} w={92} style={hid} />}
          </div>
          {stale && !skelWait && <div style={{ marginBottom: 7 }}><ScoreStaleNote stale={stale} bare onRetry={() => { setFailed(false); setRetryN((n) => n + 1); }} /></div>}
          {skelWait ? ['Ngân sách', 'Phong cách', 'Lịch trống'].map((label) => (
            <div key={label} style={{ marginBottom: 7 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3,
                fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--ink-600)' }}>
                <span>{label}</span>
                <Bar h={10} w={26} style={hid} />
              </div>
              <Bar h={5} w="100%" r={999} style={hid} />
              {label === 'Ngân sách' && <Bar h={10} w="72%" mt={5} style={hid} />}
            </div>
          )) : (stale ? [] : [['Ngân sách', vendor.breakdown.budget, 'var(--sage-500)'],
            ['Phong cách', vendor.breakdown.style, 'var(--kim-400)'],
            ...(vendor.breakdown.availConfirmed ? [['Lịch trống', vendor.breakdown.avail, 'var(--son-500)']] : [['Chưa xác nhận lịch', null, null]])]).map(([label, pct, color]) => (
            pct == null ? (
            <div key={label} style={{ marginBottom: 7, fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--ink-600)' }}>{label}</div>
            ) : (
            <div key={label} style={{ marginBottom: 7 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3,
                fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--ink-600)' }}>
                <span>{label}</span>
                <span style={{ color }}>{pct}%</span>
              </div>
              <div style={{ height: 5, borderRadius: 999, background: 'var(--line-100)', overflow: 'hidden' }}>
                <div style={{ width: pct + '%', height: '100%', background: color, borderRadius: 999 }} />
              </div>
              {label === 'Ngân sách' && vendor.budgetBasisText && (
                <div style={{ marginTop: 3, fontFamily: 'var(--font-ui)', fontSize: 11, lineHeight: 1.4, color: 'var(--ink-500)', overflowWrap: 'anywhere' }}>
                  {vendor.budgetBasisText}
                </div>
              )}
            </div>
            )
          ))}
          {/* câu AI: chờ điểm -> hai dòng skeleton (không câu mẫu mờ, không caret); điểm về mà không có câu AI -> câu mẫu của hàng (nếu có); câu AI về -> Typewriter như cũ */}
          {skelWait ? (
            <div style={{ display: 'flex', gap: 8, marginTop: 9, padding: '8px 10px', background: 'var(--card)',
              border: '1px solid var(--kim-100)', borderRadius: 'var(--r-md)', ...hid }}>
              <Avatar size={20} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <Bar h={13} w="100%" style={hid} />
                <Bar h={13} w="64%" mt={6} style={hid} />
              </div>
            </div>
          ) : why && !over && (
            <div style={{ display: 'flex', gap: 8, marginTop: 9, padding: '8px 10px', background: 'var(--card)',
              border: '1px solid var(--kim-100)', borderRadius: 'var(--r-md)' }}>
              <Avatar size={20} />
              {typing ? (
                <Typewriter text={why} speed={14} onDone={() => setTyping(false)} style={{ padding: 0, flex: 1, fontSize: 14 }} />
              ) : (
                <span style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--ink-900)', lineHeight: 1.45, flex: 1 }}>{why}</span>
              )}
            </div>
          )}
        </Wrap>
          );
        })()}

        {/* 4. Giới thiệu — mô tả vendor thật, thu gọn 3 dòng + mở rộng inline */}
        {vendor.description && (
          <div style={{ padding: '11px 14px 4px' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--kim-700)', textTransform: 'uppercase',
              letterSpacing: '0.07em', marginBottom: 7, fontFamily: 'var(--font-ui)' }}>Giới thiệu</div>
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 12.5, color: 'var(--ink-700)', lineHeight: 1.55,
              ...(descOpen ? {} : { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>
              {vendor.description}
            </div>
            <button type="button" onClick={() => setDescOpen((o) => !o)} style={{ marginTop: 5, display: 'flex',
              alignItems: 'center', gap: 3, background: 'none', border: 'none', cursor: 'pointer', padding: 0,
              fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--son-600)' }}>
              {descOpen ? 'Thu gọn' : 'Xem thêm'}
              <Icon name={descOpen ? 'chevron-up' : 'chevron-down'} size={12} color="var(--son-500)" />
            </button>
          </div>
        )}

        {/* 5. Dịch vụ bao gồm */}
        {vendor.includes?.length > 0 && (
          <div style={{ padding: '10px 14px 12px' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--kim-700)', textTransform: 'uppercase',
              letterSpacing: '0.07em', marginBottom: 7, fontFamily: 'var(--font-ui)' }}>Đặc điểm</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px 10px' }}>
              {vendor.includes.map((item) => (
                <div key={item} style={{ display: 'flex', alignItems: 'center', gap: 5,
                  fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-700)' }}>
                  <Icon name="check" size={12} color="var(--sage-500)" sw={2.5} /> {item}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 6. Đánh giá — chỉ hiện khi có dữ liệu thật */}
        <VReviewsBlock vendor={vendor} />

        {/* 7. Nhờ Tơ Hồng kết nối (ẩn với viewer; hiện trạng thái khi đã gửi) */}
        <div style={{ padding: '10px 13px 12px' }}>
          <ConnectAction vendor={{ ...vendor, hidden: vendor.hidden || hidden }} catId={catId} source="chat" />
        </div>

        {/* 8. CTA */}
        <CardAction>
          <GhostBtn icon="columns-2" onClick={onCompare}>So sánh</GhostBtn>
          {isSaved ? (
            <span style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--sage-600)', fontWeight: 600 }}>
              <Icon name="check" size={15} color="var(--sage-500)" sw={2.5} /> Đã lưu
            </span>
          ) : (
            <button type="button" onClick={onSave} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
              gap: 6, fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700, color: '#fff', background: 'var(--son-500)',
              border: 'none', borderRadius: 'var(--r-pill)', padding: '9px 0', cursor: 'pointer', boxShadow: 'var(--shadow-rose)' }}>
              <Icon name="heart" size={13} color="#fff" sw={2} /> Lưu
            </button>
          )}
        </CardAction>
      </CardShell>
    </>
  );
}

/* ── VPickerMultiChatCard ─────────────────────────────────────────
   Chọn tối đa VCMP_MAX vendor để so sánh. Vendor đang xem (anchor) được ghim
   sẵn dòng đầu, không thể bỏ chọn — phần còn lại tải từ cùng danh mục. */
export function VPickerMultiChatCard({ catId, anchor }) {
  const { coupleId } = useVendorCtx();
  const { pushUser, pushAI } = useChatActions();
  const cat = VENDOR_CATEGORIES.find((c) => c.id === catId);
  const [others, setOthers] = useState(null); // null = đang tải
  const [error, setError] = useState(false);
  const [sel, setSel] = useState([]);
  const [done, setDone] = useState(false);
  const { bgOf, stateOf, creditOf } = useVendorBackgrounds([anchor, ...(others || [])], catId);
  const showSk = useShowAfter(others === null && !error);

  useEffect(() => {
    let alive = true;
    api.matchVendors(coupleId, { category: catId, limit: 20 })
      .then((res) => {
        if (!alive) return;
        const list = (res?.vendors || [])
          .map((v) => adaptVendor(v, catId))
          .filter((v) => v.id !== anchor.id);
        setOthers(list);
      })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [catId, coupleId, anchor.id]);

  if (!cat) return null;

  const full = sel.length >= VCMP_MAX - 1;
  const toggle = (id) => {
    if (done) return;
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : (s.length < VCMP_MAX - 1 ? [...s, id] : s)));
  };
  const go = () => {
    if (done || sel.length === 0 || !others) return;
    const chosen = others.filter((v) => sel.includes(v.id));
    setDone(true);
    pushUser(`So sánh ${anchor.name} với ${chosen.map((v) => v.name).join(', ')}`);
    pushAI(VCompareTableChatCard, { catId, vendors: [anchor, ...chosen] });
  };

  return (
    <CardShell gold>
      <CardHead icon="columns-2" kicker={`So sánh · ${cat.name}`} title={`Chọn tối đa ${VCMP_MAX} vendor`} />
      <div style={{ padding: '10px 12px 0', display: 'flex', flexDirection: 'column', gap: 7 }}>
        {/* anchor ghim sẵn */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', background: 'var(--son-50)',
          border: '1px solid var(--son-200)', borderRadius: 'var(--r-md)' }}>
          <span style={{ width: 40, height: 40, borderRadius: 'var(--r-sm)', background: bgOf(anchor), flexShrink: 0, position: 'relative', overflow: 'hidden' }}>
            {stateOf(anchor) === 'bad' && <VendorIllustration catId={catId} />}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 16, fontWeight: 600, color: 'var(--ink-900)',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{anchor.name}</div>
            <PhotoCredit credit={creditOf(anchor)} />
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--son-600)', marginTop: 2, fontWeight: 600 }}>
              Đang xem — luôn trong bảng so sánh
            </div>
          </div>
          <span style={{ width: 20, height: 20, borderRadius: 6, background: 'var(--son-500)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Icon name="check" size={12} color="#fff" sw={3} />
          </span>
        </div>

        {others === null && !error && showSk && (
          <SkelRegion style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px' }}>
                <Bar h={40} w={40} />
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}><Bar h={14} w="70%" /><Bar h={12} w="45%" /></div>
              </div>
            ))}
          </SkelRegion>
        )}
        {error && <CardNote icon="triangle-alert">Không tải được danh sách. Thử lại sau giúp Tơ Hồng nhé.</CardNote>}
        {others?.length === 0 && <CardNote icon="search-x">Chưa có vendor khác trong danh mục này để so sánh.</CardNote>}

        {others?.map((v) => {
          const on = sel.includes(v.id);
          const disabled = done || (!on && full);
          return (
            <button key={v.id} type="button" onClick={() => toggle(v.id)} disabled={disabled}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', textAlign: 'left',
                background: on ? 'var(--son-50)' : 'var(--bg-1)',
                border: `1px solid ${on ? 'var(--son-200)' : 'var(--line-100)'}`,
                borderRadius: 'var(--r-md)', cursor: disabled ? 'default' : 'pointer',
                opacity: disabled && !on ? 0.45 : 1, transition: 'all .18s ease' }}>
              <span style={{ width: 40, height: 40, borderRadius: 'var(--r-sm)', background: bgOf(v), flexShrink: 0, position: 'relative', overflow: 'hidden' }}>
                {stateOf(v) === 'bad' && <VendorIllustration catId={catId} />}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-body)', fontSize: 16, fontWeight: 600, color: 'var(--ink-900)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.name}</div>
                <PhotoCredit credit={creditOf(v)} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                  <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--son-600)', fontVariantNumeric: 'tabular-nums' }}>{vendorPriceText(v)}</span>
                  {v.spec && <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)' }}>· {v.spec}</span>}
                </div>
              </div>
              {v.over ? <OverBudgetBadge /> : <MatchBadge pct={v.match} />}
              <span style={{ width: 20, height: 20, borderRadius: 6, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: on ? 'var(--son-500)' : 'var(--card)', border: on ? 'none' : '1.5px solid var(--line-300,#D8CFC4)' }}>
                {on && <Icon name="check" size={12} color="#fff" sw={3} />}
              </span>
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px 12px' }}>
        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, flexShrink: 0,
          color: full ? 'var(--son-600)' : 'var(--ink-400)' }}>
          {sel.length + 1}/{VCMP_MAX}{full ? ' — tối đa' : ''}
        </span>
        <button type="button" onClick={go} disabled={done || sel.length === 0}
          style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 0',
            borderRadius: 'var(--r-pill)', border: 'none', cursor: done || sel.length === 0 ? 'default' : 'pointer',
            fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700,
            color: done ? 'var(--sage-600)' : sel.length === 0 ? 'var(--ink-300)' : '#fff',
            background: done ? 'var(--sage-50)' : sel.length === 0 ? 'var(--bg-1)' : 'var(--son-500)',
            boxShadow: done || sel.length === 0 ? 'none' : 'var(--shadow-rose)' }}>
          <Icon name={done ? 'check' : 'columns-2'} size={13} color={done ? 'var(--sage-600)' : sel.length === 0 ? 'var(--ink-300)' : '#fff'} sw={2} />
          {done ? 'Đã tạo bảng so sánh' : `So sánh ${sel.length + 1} vendor`}
        </button>
      </div>
    </CardShell>
  );
}

/* ── VCompareTableChatCard ─────────────────────────────────────────
   Bảng N cột (2–5) cuộn ngang, cột tiêu chí ghim trái. Mỗi cột có nút Lưu
   độc lập — lưu thẳng vào Shortlist, không tự "chốt". */
export function VCompareTableChatCard({ catId, vendors: vendors0 = [] }) {
  const { coupleId, saved, saveVendor } = useVendorCtx();
  const [flash, setFlash] = useState(null);
  // T-182 (spec T-179 H4, T-171 H8): lúc tạo, bảng chấm TẤT CẢ vendor theo số đã lưu bằng MỘT lần gọi match?ids= (không gọi chi tiết từng vendor: mỗi lần sinh câu AI tốn LLM), rồi đóng băng.
  const [liveMap, setLiveMap] = useState(null);     // null = đang lấy; id -> { match, over, breakdown, reasons, budgetBasisText } hoặc { none: true }
  const [failed, setFailed] = useState(false);
  const [retryN, setRetryN] = useState(0);
  const stale = !coupleId ? null : liveMap ? null : failed ? 'error' : 'updating';
  const vendors = useMemo(() => vendors0.map((v) => {
    const l = liveMap?.[v.id];
    if (!l) return v;
    if (l.none) return withFields(v, { noScore: true, match: 0, over: false, reasons: [], budgetBasisText: '' }); // vendor không có điểm: hiện "—", không là lỗi
    return withFields(v, { noScore: false, match: l.match, over: l.over, breakdown: l.breakdown, reasons: l.reasons, budgetBasisText: l.budgetBasisText });
  }), [vendors0, liveMap]);
  useEffect(() => {
    if (!coupleId) return undefined;
    let alive = true;
    const ids = vendors0.map((v) => v.id);
    api.matchVendors(coupleId, { ids }).then((res) => {
      if (!alive) return;
      const got = new Map((res?.vendors || []).map((bv) => [bv.id, bv])); // thứ tự không bảo đảm: tra theo id
      const next = {};
      for (const id of ids) {
        const bv = got.get(id);
        if (!bv?.match) { next[id] = { none: true }; continue; }
        const a = adaptVendor(bv, catId);
        next[id] = { match: a.match, over: a.over, breakdown: a.breakdown, reasons: a.reasons, budgetBasisText: a.budgetBasisText };
      }
      setLiveMap(next);
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupleId, catId, retryN]);
  const cat = VENDOR_CATEGORIES.find((c) => c.id === catId);

  // vendor_compared: một lần khi bảng so sánh hiện (≥ 2 vendor). Hook đặt TRƯỚC return null sớm.
  const { bgOf, stateOf, creditOf } = useVendorBackgrounds(vendors, catId);
  const compareTrackedRef = useRef(false);
  const compareCount = vendors.length;
  const compareValid = !!cat && compareCount >= 2;
  useEffect(() => {
    if (!compareValid || compareTrackedRef.current) return;
    compareTrackedRef.current = true;
    track('vendor_compared', { journey: 'vendor', category: catId, vendor_count: Math.min(compareCount, VCMP_MAX) });
  }, [compareValid, catId, compareCount]);

  if (!cat || vendors.length < 2) return null;

  const savedIds = (saved[catId]?.shortlisted || []).map((v) => v.id);
  const onSave = (v) => {
    if (savedIds.includes(v.id)) return;
    saveVendor(catId, v, 'compare');
    setFlash(v.name);
    setTimeout(() => setFlash(null), 1900);
  };

  const scoreOf = (v) => v.match;
  const ratingOf = (v) => (v.rating > 0 ? v.rating : -1); // -1 = chưa có đánh giá
  const bestMask = (fn, dir = 'max') => {
    // T-312: ô điểm của vendor vượt dự toán (hay không có điểm) không bao giờ mang dấu cao nhất.
    const vals = vendors.map((v) => (fn === scoreOf && (v.noScore || v.over) ? -1 : fn(v)));
    const target = dir === 'min' ? Math.min(...vals) : Math.max(...vals);
    return vendors.map((_, i) => vals[i] === target && !((fn === scoreOf || fn === ratingOf) && vals[i] === -1));
  };
  const allOver = !stale && vendors.every((v) => v.over);
  const noWin = vendors.map(() => false);
  const rows = [
    { label: 'Giá', val: (v) => (
        <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center' }}>
          <span>{vendorPriceText(v)}</span>
        </span>
      ), win: bestMask((v) => v.priceTotal, 'min') },
    ...(stale || allOver ? [] : [{ label: 'Phù hợp', val: (v) => (v.noScore ? '—' : v.over ? 'Vượt dự toán' : `${v.match}%`), win: bestMask(scoreOf, 'max') }]),
    { label: 'Đánh giá', val: (v) => (v.rating > 0 ? `★${v.rating}` : 'Chưa có'), win: bestMask(ratingOf, 'max') },
    ...(vendors.every((v) => v.capacity) ? [{ label: 'Sức chứa', val: (v) => `${v.capacity} khách`, win: bestMask((v) => v.capacity, 'max') }] : []),
    { label: 'Đặc trưng', val: (v) => v.spec || '—', win: noWin, wrap: true },
  ];

  const LABEL_W = 70, COL_W = 86;
  const ranked = vendors.filter((v) => !v.noScore && !v.over).sort((a, b) => b.match - a.match);
  const fitting = vendors.filter((v) => !v.over);
  const cheapest = fitting.reduce((m, v) => (v.priceTotal < m.priceTotal ? v : m), fitting[0]);

  return (
    <>
      <SaveFlash visible={!!flash} name={flash} />
      <CardShell gold>
        <CardHead icon="columns-2" kicker={`So sánh · ${cat.name}`} title={`${vendors.length} vendor đặt cạnh nhau`} />

        <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <div style={{ minWidth: LABEL_W + vendors.length * COL_W }}>
            {/* head */}
            <div style={{ display: 'flex', borderBottom: '1px solid var(--line-100)' }}>
              <div style={{ width: LABEL_W, flexShrink: 0, position: 'sticky', left: 0, background: 'var(--card)', zIndex: 2,
                borderRight: '1px solid var(--line-100)', display: 'flex', alignItems: 'flex-end', padding: '0 8px 8px' }}>
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--ink-300)',
                  textTransform: 'uppercase', letterSpacing: '0.04em' }}>Tiêu chí</span>
              </div>
              {vendors.map((v, i) => (
                <div key={v.id} style={{ width: COL_W, flexShrink: 0, padding: '9px 6px 8px', textAlign: 'center',
                  borderRight: i < vendors.length - 1 ? '1px solid var(--line-100)' : 'none',
                  background: i === 0 ? 'var(--son-50)' : 'transparent' }}>
                  <div style={{ height: 30, borderRadius: 'var(--r-sm)', background: bgOf(v), marginBottom: 5, position: 'relative', overflow: 'hidden' }}>
                    {stateOf(v) === 'bad' && <VendorIllustration catId={catId} />}
                  </div>
                  <PhotoCredit credit={creditOf(v)} style={{ marginBottom: 4 }} />
                  <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--ink-900)', lineHeight: 1.2,
                    overflowWrap: 'anywhere' }}>{v.name}</div>
                  {!stale && !v.noScore && <span style={{ display: 'inline-block', marginTop: 3 }}>{v.over ? <OverBudgetBadge /> : <MatchBadge pct={v.match} />}</span>}
                </div>
              ))}
            </div>
            {/* rows */}
            {rows.map((r, ri) => (
              <div key={ri} style={{ display: 'flex', borderBottom: '1px solid var(--line-100)' }}>
                <div style={{ width: LABEL_W, flexShrink: 0, position: 'sticky', left: 0, background: 'var(--card)', zIndex: 2,
                  borderRight: '1px solid var(--line-100)', display: 'flex', alignItems: 'center', padding: '0 8px' }}>
                  <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--ink-300)',
                    textTransform: 'uppercase', letterSpacing: '0.04em', lineHeight: 1.3 }}>{r.label}</span>
                </div>
                {vendors.map((v, i) => (
                  <div key={v.id} style={{ width: COL_W, flexShrink: 0, padding: r.wrap ? '7px 5px' : '8px 5px',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3, textAlign: 'center',
                    fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: r.win[i] ? 700 : 500, lineHeight: 1.3,
                    color: r.win[i] ? 'var(--sage-500)' : r.wrap ? 'var(--ink-700)' : 'var(--ink-400)',
                    background: r.win[i] ? 'var(--sage-50)' : i === 0 ? 'rgba(158,42,60,0.035)' : 'transparent',
                    borderRight: i < vendors.length - 1 ? '1px solid var(--line-100)' : 'none' }}>
                    {r.win[i] && <Icon name="check" size={9} color="var(--sage-500)" sw={2.5} />}{r.val(v)}
                  </div>
                ))}
              </div>
            ))}
            {/* save row */}
            <div style={{ display: 'flex' }}>
              <div style={{ width: LABEL_W, flexShrink: 0, position: 'sticky', left: 0, background: 'var(--card)', zIndex: 2,
                borderRight: '1px solid var(--line-100)', display: 'flex', alignItems: 'center', padding: '0 8px' }}>
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--ink-300)',
                  textTransform: 'uppercase', letterSpacing: '0.04em' }}>Chọn</span>
              </div>
              {vendors.map((v, i) => {
                const sv = savedIds.includes(v.id);
                return (
                  <div key={v.id} style={{ width: COL_W, flexShrink: 0, padding: '8px 5px', display: 'flex', justifyContent: 'center',
                    borderRight: i < vendors.length - 1 ? '1px solid var(--line-100)' : 'none' }}>
                    <button type="button" onClick={() => onSave(v)} disabled={sv} style={{ display: 'flex', alignItems: 'center',
                      justifyContent: 'center', gap: 3, width: '100%', padding: '6px 2px', borderRadius: 'var(--r-pill)',
                      fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700,
                      color: sv ? 'var(--sage-600)' : '#fff', background: sv ? 'var(--sage-50)' : 'var(--son-500)',
                      border: sv ? '1px solid var(--sage-500)' : 'none', cursor: sv ? 'default' : 'pointer',
                      boxShadow: sv ? 'none' : 'var(--shadow-rose)' }}>
                      <Icon name={sv ? 'check' : 'heart'} size={10} color={sv ? 'var(--sage-600)' : '#fff'} sw={2} />
                      {sv ? 'Đã lưu' : 'Lưu'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {vendors.length > 3 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '6px 0', borderTop: '1px solid var(--line-100)' }}>
            <Icon name="move-horizontal" size={11} color="var(--ink-300)" />
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-300)' }}>Vuốt ngang để xem đủ {vendors.length} cột</span>
          </div>
        )}

        <ScoreStaleNote stale={stale} onRetry={() => { setFailed(false); setRetryN((n) => n + 1); }} />

        {/* AI tư vấn — xếp hạng theo % phù hợp, suy ra trực tiếp từ dữ liệu match, không gọi thêm LLM */}
        {!stale && ranked.length > 0 && <div style={{ padding: '11px 13px', background: 'var(--kim-50)', borderTop: '1px solid var(--kim-100)', display: 'flex', gap: 8 }}>
          <Avatar size={24} />
          <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--kim-700)',
              letterSpacing: '0.07em', textTransform: 'uppercase', marginBottom: 3 }}>Tơ Hồng tư vấn</div>
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--ink-900)', lineHeight: 1.5 }}>
              Xếp theo độ phù hợp: {ranked.map((v, i) => (
                <span key={v.id}>{i > 0 && ' › '}<b>{v.name} {v.match}%</b></span>
              ))}.{' '}
              <b>{ranked[0].name}</b> dẫn đầu — {(ranked[0].reasons?.[0] || ranked[0].why || 'điểm phù hợp cao nhất').toLowerCase()}.
              {cheapest.id !== ranked[0].id && <> Nếu ưu tiên tiết kiệm, <b>{cheapest.name}</b> ({vendorPriceText(cheapest)}) đáng cân nhắc nhất.</>}
            </div>
          </div>
        </div>}
      </CardShell>
    </>
  );
}
