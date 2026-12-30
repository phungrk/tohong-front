import { useState, useEffect, useRef } from 'react';
import { Icon } from '../ui/Icon.jsx';
import { useShowAfter, SkelRegion, SkelHold, Bar, LoadError } from '../ui/Skel.jsx';
import { AIButton } from '../ui/AIButton.jsx';
import { EditName, AllocSlider } from '../ui/atoms.jsx';
import { BaselineSlider } from '../components/BaselineSlider.jsx';
import { useBudget, getCategoryBaseline, amtOf } from '../budget/useBudget.js';
import { ownItemsSum, giftEstimate } from '../budget/budgetRules.js';
import { api } from '../api.js';
import { useVendorCtx, VENDOR_CATEGORIES } from './VendorCtx.jsx';
import { track } from '../analytics.js';
import { priceBand, venueCost } from '../journey.js';
import { fmtTr, rangeTr, vendorPriceText, vendorAmount, withEstimate, savedPriceBasis } from '../ui/priceText.js';
import { ConnectAction } from './chat/ConnectAction.jsx';
import { useConnect } from './connectContext.js';
import { useOutsideFrameDismiss } from '../ui/useOutsideFrameDismiss.js';
import { useHistoryLayer } from '../nav.js';
import { VFlowOverview, VendorFlowSheet } from './VendorFlowSheet.jsx';
import { useSavedVendorPhoto } from '../vendorImages.js';
import { PhotoCredit } from '../ui/PhotoCredit.jsx';
import { VendorIllustration } from '../vendorIllustrations.jsx';

// T-297: 11 hạng mục mẫu nhận theo id (không theo tên): không xoá được vì GET /budget luôn bù lại chúng (muốn bỏ thì đặt số phân bổ về 0).
const TEMPLATE_CAT_IDS = ['venue', 'ceremony', 'photography', 'jewelry', 'attire', 'decor', 'makeup', 'transport', 'stationery', 'honeymoon', 'reserve'];

/* ── ItemRow (unchanged from original) ─────────────────────── */
function ItemRow({ it, onAmt, onName, onRemove, venueItem = false, venueCalc = null }) {
  const [amtStr, setAmtStr] = useState(String(it.amt || 0));
  const amtRef = useRef(null);
  useEffect(() => { setAmtStr(String(it.amt || 0)); }, [it.amt]);

  const commitAmt = () => {
    if (amtStr === String(it.amt || 0)) return; // T-301: chạm ô rồi rời đi mà không đổi gì thì giữ nguyên số (10,6 không thành 10)
    const n = parseInt(amtStr, 10);
    onAmt(isNaN(n) || n < 0 ? 0 : n);
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '7px 0' }}>
      <span style={{ width: 18, height: 18, borderRadius: 'var(--r-xs)', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: it.vendor ? 'var(--son-50)' : 'var(--sand)', border: '1px solid var(--line-200)' }}>
        <Icon name={it.vendor ? 'store' : 'circle-small'} size={it.vendor ? 10 : 13} color={it.vendor ? 'var(--son-500)' : 'var(--ink-400)'} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <EditName
          value={it.name}
          onChange={onName}
          onCommit={() => amtRef.current?.focus()}
          size={13}
          weight={500}
          focusNew={it.isNew}
        />
        {it.vendor && it.status !== 'confirmed' && (
          <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--kim-600)', marginLeft: 7 }}>đang xem</span>
        )}
        {venueItem && (
          <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)' }}>tính theo số bàn</div>
        )}
      </div>
      {venueItem ? (
        // Khoản vendor nhà hàng: tiền chi do công thức số bàn quyết định, chỉ đọc.
        venueCalc && venueCalc.status !== 'ok' ? (
          <span style={{ fontFamily: 'var(--font-ui)', fontWeight: 600, fontSize: 12, color: 'var(--ink-500)', textAlign: 'right', maxWidth: '45%', flexShrink: 1 }}>{venueCalc.reason}</span>
        ) : (
          <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 1, flexShrink: 0 }}>
            <span style={{ fontFamily: 'var(--font-ui)', fontWeight: 600, fontSize: 12, color: 'var(--ink-700)', fontVariantNumeric: 'tabular-nums' }}>
              {fmtTr(venueCalc ? venueCalc.amt : (it.amt || 0))}
            </span>
            <span style={{ fontFamily: 'var(--font-ui)', fontWeight: 600, fontSize: 13, color: 'var(--ink-500)' }}>tr</span>
          </span>
        )
      ) : (
      <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 1, flexShrink: 0 }}>
        <input
          ref={amtRef}
          value={amtStr}
          inputMode="numeric"
          autoComplete="off"
          onChange={(e) => setAmtStr(e.target.value.replace(/\D/g, ''))}
          onBlur={commitAmt}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          style={{
            width: `${Math.max(2, amtStr.length) + 0.5}ch`,
            fontFamily: 'var(--font-ui)', fontWeight: 600, fontSize: 12,
            color: 'var(--ink-700)', textAlign: 'right',
            border: 'none', borderBottom: '1px dashed var(--line-200)', outline: 'none',
            background: 'transparent', padding: '1px 2px',
            fontVariantNumeric: 'tabular-nums',
          }}
        />
        <span style={{ fontFamily: 'var(--font-ui)', fontWeight: 600, fontSize: 13, color: 'var(--ink-500)' }}>tr</span>
      </span>
      )}
      <button onClick={onRemove} title="Bỏ" style={{ width: 22, height: 22, borderRadius: 6, flexShrink: 0, cursor: 'pointer',
        background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.55 }}>
        <Icon name="x" size={13} color="var(--ink-400)" />
      </button>
    </div>
  );
}

/* Hỏi lại trước khi bỏ vendor khỏi danh sách (nút X trên thẻ và trong chi tiết vendor). */
function RemoveVendorConfirm({ name, onCancel, onConfirm }) {
  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--ink-700)', marginBottom: 14, overflowWrap: 'anywhere' }}>
        Bỏ <strong>{name}</strong> khỏi danh sách?
      </div>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
        <button onClick={onCancel} style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, padding: '9px 20px', borderRadius: 999, background: 'var(--sand)', border: '1px solid var(--line-200)', cursor: 'pointer', color: 'var(--ink-700)' }}>Huỷ</button>
        <button onClick={onConfirm} style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, padding: '9px 20px', borderRadius: 999, background: 'var(--danger-500)', border: 'none', cursor: 'pointer', color: '#fff' }}>Xác nhận xóa</button>
      </div>
    </div>
  );
}

const NOTE_MAX = 2000; // H1: ô không cho gõ thêm quá số này; ghi chú đã dài hơn vẫn hiện đủ

/* ── VendorDetailSheet ───────────────────────────────────────── */
function VendorDetailSheet({ vendor, catId, catAllocated, spend, open, onClose, onConfirm, onUnconfirm, onRemove, onNoteChange }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Chữ đang gõ (null = chưa gõ): ô luôn theo ghi chú đang lưu, kể cả khi bản của tài khoản về lúc tờ đang mở (T-355).
  const [draft, setDraft] = useState(null);
  const startYRef = useRef(null);
  const { vendorInfoFor } = useConnect();
  const { guests, budgetReady } = useVendorCtx();
  // Ảnh theo pool hiện tại (tra theo id); không có ảnh dùng được thì nền sage/sand như trước. Dữ liệu đã lưu không bị sửa.
  const { bg: photoBg, state: photoState, credit: photoCredit } = useSavedVendorPhoto(vendor);

  useEffect(() => { setDraft(null); }, [vendor?.id]);

  // vendor_viewed (source 'budget'): một lần mỗi lần sheet mở (open false → true).
  // Ngân sách hạng mục lấy từ catAllocated (một số, triệu); 0 = thiếu → price_band 'unknown'.
  const viewedRef = useRef(null);
  const viewId = open && vendor ? vendor.id : null;
  const liveSource = vendorInfoFor(vendor?.id)?.price_source;
  useEffect(() => {
    if (!viewId) { viewedRef.current = null; return; }
    if (viewedRef.current === viewId) return;
    if (catId === 'venue' && !budgetReady) return; // chờ số khách để quy đổi giá theo bàn
    viewedRef.current = viewId;
    track('vendor_viewed', {
      journey: 'vendor',
      vendor_id: viewId,
      category: catId,
      price_band: priceBand({ catId, vendor, allocatedTr: catAllocated, guestCount: guests }),
      price_verified: (liveSource || vendor.priceSource) === 'verified',
      source: 'budget',
    });
  }, [viewId, vendor, catId, catAllocated, guests, budgetReady, liveSource]);

  useEffect(() => {
    if (!open) setConfirmDelete(false);
  }, [open]);

  useOutsideFrameDismiss(onClose, open);

  const handleTouchStart = (e) => { startYRef.current = e.touches[0].clientY; };
  const handleTouchEnd = (e) => {
    if (startYRef.current == null) return;
    const delta = e.changedTouches[0].clientY - startYRef.current;
    if (delta > 60) onClose();
    startYRef.current = null;
  };

  if (!vendor) return null;

  const price = vendor.priceTotal ?? vendor.price ?? 0;
  // T-301: số tiền so dự toán là số của khoản đã chốt (hoặc số sẽ ghi nếu chốt); null = không có khoản thì không có số.
  const diff = catAllocated > 0 && spend > 0 ? spend - catAllocated : null;
  const isConfirmed = vendor.status === 'confirmed';
  // Trạng thái hiện tại từ backend (giá ghi đè của admin, vendor bị ẩn); vendor lưu từ trước chỉ có bản chụp giá cũ.
  const info = vendorInfoFor(vendor.id);
  const liveMin = info?.priceMin;
  const priceChanged = info && liveMin != null && liveMin !== price;
  const perTable = catId === 'venue' && !!info?.price_basis; // nhà hàng có nguồn giá: giá theo bàn

  return (
    <div className="ov-fixed" style={{ zIndex: 499, pointerEvents: 'none' }}>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'absolute', inset: 0, zIndex: 499,
          background: open ? 'rgba(43,36,32,0.38)' : 'transparent',
          opacity: open ? 1 : 0,
          transition: 'opacity .22s, background-color .22s',
          pointerEvents: open ? 'auto' : 'none',
        }}
      />
      {/* Sheet */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        style={{
          position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 500, pointerEvents: open ? 'auto' : 'none',
          background: 'var(--paper)',
          borderRadius: '22px 22px 0 0',
          maxHeight: '85vh',
          overflowY: 'auto',
          transform: open ? 'translateY(0)' : 'translateY(105%)',
          transition: 'transform .3s cubic-bezier(.2,.7,.3,1)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        {/* Grabber */}
        <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 0 4px' }}>
          <div style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--line-300)' }} />
        </div>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px 12px' }}>
          <div style={{
            width: 56, height: 56, borderRadius: 'var(--r-sm)', flexShrink: 0,
            background: photoBg || (isConfirmed ? 'linear-gradient(135deg,var(--sage-100),var(--sage-200))' : 'var(--sand)'),
            display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden',
          }}>
            {photoState === 'bad'
              ? <VendorIllustration catId={catId} />
              : <Icon name="store" size={22} color={isConfirmed ? 'var(--sage-600)' : 'var(--ink-400)'} />}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 600, color: 'var(--ink-900)' }}>{vendor.name}</div>
            <PhotoCredit credit={photoCredit} />
            {vendor.spec && <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-500)', marginTop: 2 }}>{vendor.spec}</div>}
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 6, display: 'flex', flexShrink: 0 }}>
            <Icon name="x" size={20} color="var(--ink-500)" />
          </button>
        </div>

        <div style={{ padding: '0 16px 16px' }}>
          {/* Price + status */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 600, color: 'var(--ink-900)', fontVariantNumeric: 'tabular-nums' }}>
              {vendorPriceText(vendor, perTable, savedPriceBasis(vendor, info))}
            </span>
            {isConfirmed && (
              <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--sage-600)', background: 'var(--sage-100)', borderRadius: 999, padding: '3px 10px' }}>Đã chốt</span>
            )}
          </div>
          {priceChanged && (
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-500)', marginBottom: 8, lineHeight: 1.5 }}>
              Bạn đã lưu lúc {fmtTr(price)}tr. Giá hiện tại trên Tơ Hồng: {withEstimate(`${rangeTr(liveMin, info.priceMax)}${perTable ? '/bàn' : ''}`, info.price_basis)}
            </div>
          )}

          {/* Rating */}
          {vendor.rating != null && (
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--ink-600)', marginBottom: 8 }}>
              ★ {vendor.rating.toFixed(1)}{vendor.rv ? ` (${vendor.rv} lượt review)` : ''}
            </div>
          )}

          <div style={{ height: 1, background: 'var(--line-100)', margin: '12px 0' }} />

          {/* Note */}
          <textarea
            value={draft ?? vendor.note ?? ''}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => { if (draft !== null) onNoteChange(draft); setDraft(null); }}
            maxLength={NOTE_MAX}
            placeholder="Thêm ghi chú…"
            rows={3}
            style={{
              width: '100%', boxSizing: 'border-box',
              fontFamily: 'var(--font-body)', fontSize: 16, color: 'var(--ink-800)',
              background: 'var(--sand)', border: '1px solid var(--line-100)',
              borderRadius: 'var(--r-sm)', padding: '10px 12px', resize: 'none', outline: 'none',
            }}
          />

          {/* Compare */}
          {diff !== null && (
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-500)', marginTop: 8 }}>
              Dự toán: {fmtTr(catAllocated)}tr ·{' '}
              <span style={{ color: diff > 0 ? 'var(--danger-500)' : 'var(--sage-600)', fontWeight: 600 }}>
                {fmtTr(diff, { plus: true })}tr
              </span>
            </div>
          )}

          <div style={{ height: 1, background: 'var(--line-100)', margin: '14px 0' }} />

          {/* Confirm delete sub-state */}
          {confirmDelete ? (
            <RemoveVendorConfirm name={vendor.name} onCancel={() => setConfirmDelete(false)} onConfirm={onRemove} />
          ) : (
            <>
              {/* Nhờ Tơ Hồng kết nối (ẩn với viewer; hiện trạng thái khi đã gửi) */}
              <div style={{ marginBottom: 10 }}>
                <ConnectAction vendor={vendor} catId={catId} source="vendor_tab" />
              </div>
              {/* Primary action */}
              <button
                onClick={isConfirmed ? onUnconfirm : onConfirm}
                style={{
                  width: '100%', padding: '13px 0', borderRadius: 999, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700,
                  background: isConfirmed ? 'var(--line-200)' : 'var(--sage-500)',
                  color: isConfirmed ? 'var(--ink-700)' : '#fff',
                  border: 'none', marginBottom: 10,
                }}>
                {isConfirmed ? 'Huỷ chốt' : 'Chốt vendor'}
              </button>
              {/* Remove */}
              <button
                onClick={() => setConfirmDelete(true)}
                style={{ display: 'block', width: '100%', textAlign: 'center', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--danger-500)', background: 'none', border: 'none', cursor: 'pointer', padding: '8px 0' }}>
                Bỏ khỏi danh sách
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* T-174: lần tự lưu dự toán lỗi → báo ngay cạnh số chưa lưu, còn tới khi một lần ghi thành công.
 * T-317: cùng câu báo cho huỷ chốt / bỏ vendor ghi lỗi; "Đóng" chỉ khi không còn số sửa tay chưa lưu.
 * T-334: lần "Chốt" ghi lỗi thêm một dòng nêu tên vendor. Khung nằm trong phần đầu dính của màn để cuộn tới đâu cũng thấy. */
function SaveErrorBanner({ bud }) {
  const vendorCtx = useVendorCtx();
  const failedOps = vendorCtx?.failedOps || [];
  /* Phần đầu dính cao thêm theo số dòng lỗi: chừa đúng chừng đó khi cuộn tới một nút/ô, để khung không che nó. */
  const [el, setEl] = useState(null);
  useEffect(() => {
    const stick = el?.parentElement;
    if (!stick) return;
    // Khung cuộn tuỳ bố cục (cả trang, hoặc một khung cha): đặt cho mọi nơi có thể cuộn.
    const scrollers = [document.documentElement];
    for (let p = stick.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) scrollers.push(p);
    const pad = (v) => scrollers.forEach((p) => { p.style.scrollPaddingTop = v; });
    const ro = new ResizeObserver(() => pad(`${stick.offsetHeight}px`));
    ro.observe(stick);
    return () => { ro.disconnect(); pad(''); };
  }, [el]);
  if (!bud.saveError && !failedOps.length) return null;
  return (
    <div ref={setEl} role="alert" style={{ margin: '8px 16px', padding: '10px 12px', borderRadius: 'var(--r-md)', background: 'var(--son-50)',
      display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 2, fontFamily: 'var(--font-ui)', fontSize: 13, lineHeight: 1.35, color: 'var(--ink-900)' }}>
      {/* Tên vendor chiếm cả bề ngang, nút nằm cùng hàng câu cuối: khung thấp, không che hạng mục khác ở màn hẹp. */}
      {failedOps.filter((op) => op.add).map((op) => <div key={op.catId} style={{ flexBasis: '100%', minWidth: 0, overflowWrap: 'anywhere' }}>Chưa chốt được {op.add.name}</div>)}
      <span style={{ flex: 1, minWidth: 0 }}>Chưa lưu được dự toán</span>
      <button type="button" onClick={() => { bud.retrySave(); vendorCtx?.retryFailed(); }}
        style={{ flexShrink: 0, border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--son-600)' }}>Thử lại</button>
      {!bud.saveError && (
        <button type="button" onClick={vendorCtx.dismissFailed}
          style={{ flexShrink: 0, border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--ink-500)' }}>Đóng</button>
      )}
    </div>
  );
}

/* T-316 H1: chạm tên hạng mục để đổi. Enter hoặc chạm ra ngoài thì lưu; Esc hoặc để trống giữ tên cũ. */
function CatName({ name, onRename }) {
  const [draft, setDraft] = useState(null); // null = không sửa
  const cancelled = useRef(false);
  const style = { fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 600, color: 'var(--ink-900)', flex: 1, minWidth: 0 };
  const commit = () => {
    const next = (draft || '').trim();
    setDraft(null);
    if (!cancelled.current && next && next !== name) onRename(next);
  };
  if (draft === null) {
    return (
      <span title="Đổi tên" onClick={() => { cancelled.current = false; setDraft(name); }}
        style={{ ...style, cursor: 'text', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
    );
  }
  return (
    <input
      autoFocus
      value={draft}
      maxLength={60}
      aria-label="Tên hạng mục"
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') { cancelled.current = true; setDraft(null); }
      }}
      style={{ ...style, border: 'none', borderBottom: '2px solid var(--son-400)', outline: 'none', background: 'var(--son-50)', borderRadius: '3px 3px 0 0', padding: '0 3px' }}
    />
  );
}

/* ── BudgetCatDetail ─────────────────────────────────────────── */
function BudgetCatDetail({ cat, bud, vendorCtx, onBack, onOpenVendorChat, onOpenAI }) {
  const [selectedVendorId, setSelectedVendorId] = useState(null);
  useHistoryLayer(!!selectedVendorId, () => setSelectedVendorId(null));
  const [flowOpen, setFlowOpen] = useState(false);
  const [askRemoveId, setAskRemoveId] = useState(null); // thẻ đang hỏi "Bỏ … khỏi danh sách?"
  const [askDeleteId, setAskDeleteId] = useState(null); // T-316 H3: hạng mục đang hỏi xoá
  const askDelete = askDeleteId === cat.id;
  useHistoryLayer(askDelete, () => setAskDeleteId(null)); // Back = Huỷ
  useEffect(() => {
    if (!askDelete) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setAskDeleteId(null); }; // Esc = Huỷ
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [askDelete]);
  const flowBtnRef = useRef(null);
  const { ensureVendorInfo, vendorInfoFor } = useConnect();
  const isVendorCat = VENDOR_CATEGORIES.some(vc => vc.id === cat.id);
  const catVendors = vendorCtx?.saved?.[cat.id] || { shortlisted: [], confirmed: null };
  const confirmedVendorId = catVendors.confirmed?.id;
  const allocated = amtOf(cat);
  const { basePct, base } = getCategoryBaseline(cat.id, bud.totalTarget || 0, bud.templatePct || Object.fromEntries((bud.cats || []).filter((c) => TEMPLATE_CAT_IDS.includes(c.id)).map((c) => [c.id, c.pct]))) // dự phòng khi back chưa trả template_pct: lấy `pct` từng hạng mục (cũng do back cấp);
  const pct = bud.totalTarget > 0 ? Math.round(allocated / bud.totalTarget * 100) : 0;
  // Nhà hàng tiệc cưới (mã `venue`): tiền chi theo số bàn của vendor đang chốt trên máy này.
  const isVenue = cat.id === 'venue';
  const venueCalc = isVenue && catVendors.confirmed ? venueCost(catVendors.confirmed, bud.guests) : null;
  const vendorStatus = isVendorCat ? vendorCtx?.getCatStatus?.(cat.id) : null;
  const items = cat.items || [];
  // T-316 H2: thanh trượt và Reset không xuống dưới tổng mục con tự nhập.
  const floor = Math.ceil(ownItemsSum(items));
  const resetTo = Math.max(base, floor);
  // T-301: khoản vendor đã chốt là nguồn số duy nhất; vendor "Đã chốt" mà không còn khoản thì không có số.
  const spendOfVendor = (vendor) => {
    if (vendor.id !== confirmedVendorId) return vendorAmount(vendor);
    const item = items.find((it) => it.id === `vendor_${vendor.id}`);
    return item ? (Number(item.amt) || 0) : 0;
  };

  // Lấy trạng thái mới nhất (ẩn / nhãn giá) của các vendor đã lưu trong hạng mục này.
  const shortlistedIds = catVendors.shortlisted.map((v) => v.id).join(',');
  useEffect(() => {
    if (shortlistedIds) ensureVendorInfo(shortlistedIds.split(','));
  }, [shortlistedIds, ensureVendorInfo]);

  return (
    <div style={{ padding: '0 16px 32px' }}>
      {/* Header */}
      <div style={{ margin: '0 -16px', position: 'sticky', top: 'var(--claim-h, 0px)', zIndex: 30, background: 'rgba(252,248,243,0.97)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 16px 12px' }}>
        <button onClick={onBack} aria-label="Quay lại" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex' }}>
          <Icon name="chevron-left" size={24} color="var(--ink-700)" />
        </button>
        <CatName key={cat.id} name={cat.name} onRename={(n) => bud.rename(cat.id, n)} />
        {isVendorCat && vendorStatus && vendorStatus !== 'none' && (
          <span style={{
            fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, flexShrink: 0,
            color: vendorStatus === 'confirmed' ? 'var(--sage-600)' : 'var(--kim-700)',
            background: vendorStatus === 'confirmed' ? 'var(--sage-100)' : 'var(--kim-50)',
            borderRadius: 999, padding: '3px 10px',
          }}>
            {vendorStatus === 'confirmed' ? 'Đã chốt' : 'Đang xem'}
          </span>
        )}
      </div>
      <SaveErrorBanner bud={bud} />
      </div>

      {/* Dự toán card */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--line-100)', borderRadius: 'var(--r-lg)', padding: '16px 18px', marginBottom: 14 }}>
        {/* Row 1: 2-column header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="ds-label" style={{ color: 'var(--kim-600)', marginBottom: 4 }}>Dự toán</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 600, color: 'var(--ink-900)', fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
              {fmtTr(allocated)}<span style={{ fontSize: 17 }}>tr</span>
            </div>
          </div>
          <div style={{ flexShrink: 0, textAlign: 'right' }}>
            <div className="ds-label" style={{ color: 'var(--ink-400)', marginBottom: 4 }}>Ngân sách cưới</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 600, color: 'var(--ink-500)', fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
              {bud.totalTarget ? fmtTr(bud.totalTarget) : '—'}{bud.totalTarget > 0 && <span style={{ fontSize: 17 }}>tr</span>}
            </div>
          </div>
        </div>

        {/* Row 2: BaselineSlider + Reset */}
        <div style={{ display: 'flex', alignItems: 'center', paddingLeft: 48, gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <BaselineSlider
              value={allocated}
              max={bud.totalTarget || 300}
              min={floor}
              base={base}
              step={base > 0 && base < 50 ? 1 : 5}
              onChange={(v) => bud.setAmt(cat.id, v)}
            />
          </div>
          <button
            onClick={() => { bud.setAmt(cat.id, resetTo); track('budget_category_reset', { category_id: cat.id, from: allocated, to: resetTo }); }}
            disabled={allocated === resetTo}
            style={{
              display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0,
              fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--son-600)',
              background: 'none', border: 'none', cursor: allocated === resetTo ? 'default' : 'pointer',
              padding: '4px 0', opacity: allocated === resetTo ? 0.35 : 1,
            }}
          >
            <Icon name="rotate-ccw" size={12} color="var(--son-600)" />
            Reset
          </button>
        </div>
      </div>

      {/* Cách hoạt động (T-048): chỉ hạng mục có mục Vendor đã lưu */}
      {isVendorCat && (
        <div style={{ marginBottom: 14 }}>
          <VFlowOverview buttonOnly triggerRef={flowBtnRef} onOpen={() => setFlowOpen(true)} />
          <VendorFlowSheet dialog open={flowOpen} onClose={() => setFlowOpen(false)} returnFocusRef={flowBtnRef} />
        </div>
      )}

      {/* Vendor section */}
      {isVendorCat && (
        <div style={{ marginBottom: 14 }}>
          <div className="ds-label" style={{ margin: '0 2px 10px' }}>Vendor đã lưu · {catVendors.shortlisted.length}</div>
          {venueCalc && (
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-500)', margin: '-4px 2px 10px' }}>{venueCalc.tablesNote}</div>
          )}
          {catVendors.shortlisted.length === 0 ? (
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--ink-400)', padding: '10px 0' }}>
              Chưa lưu vendor nào cho hạng mục này.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {catVendors.shortlisted.map((vendor) => {
                const isConfirmed = confirmedVendorId === vendor.id;
                const price = vendor.priceTotal ?? vendor.price ?? 0;
                // Vendor nhà hàng: so dự toán bằng tiền chi theo số bàn, không phải giá một bàn.
                const vCalc = isVenue ? venueCost(vendor, bud.guests) : null;
                // T-301: vendor đã chốt thì số là của khoản vendor_<id> (không có khoản thì không số); chưa chốt thì số sẽ ghi nếu chốt.
                const spend = vCalc ? (vCalc.status === 'ok' ? vCalc.amt : 0) : spendOfVendor(vendor);
                const diff = spend - allocated;
                const info = vendorInfoFor(vendor.id);
                return (
                  <div key={vendor.id} style={{ background: 'var(--card)', border: '1px solid var(--line-100)', borderRadius: 'var(--r-md)' }}>
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    {/* DETAIL_ZONE */}
                    <button
                      onClick={() => setSelectedVendorId(vendor.id)}
                      style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}>
                      <div style={{ width: 44, height: 44, borderRadius: 'var(--r-sm)', flexShrink: 0,
                        background: isConfirmed ? 'linear-gradient(135deg,var(--sage-100),var(--sage-200))' : 'var(--sand)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name={cat.icon || 'store'} size={18} color={isConfirmed ? 'var(--sage-600)' : 'var(--ink-400)'} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, color: 'var(--ink-900)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{vendor.name}</div>
                        <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-500)' }}>
                          {vendorPriceText(vendor, isVenue && !!info?.price_basis, savedPriceBasis(vendor, info))}{vendor.spec ? ` · ${vendor.spec}` : ''}
                          {price > 0 && info?.priceMin != null && info.priceMin !== price
                            && <> · <span style={{ color: 'var(--ink-400)' }}>giá đã cập nhật</span></>}
                        </div>
                        {info?.hidden && (
                          <div data-testid="vendor-unavailable" style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--danger-500)' }}>
                            Không còn nhận đặt
                          </div>
                        )}
                        {spend > 0 && allocated > 0 && (
                          <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: diff > 0 ? 'var(--danger-500)' : 'var(--sage-600)' }}>
                            {diff > 0 ? `Vượt ${fmtTr(diff)}tr so với dự toán` : diff < 0 ? `Còn dư ${fmtTr(Math.abs(diff))}tr` : 'Khớp dự toán'}
                          </div>
                        )}
                      </div>
                    </button>
                    {/* ACTION_ZONE */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '0 8px 0 0', flexShrink: 0 }}>
                      <button
                        onClick={() => isConfirmed ? vendorCtx.unconfirmVendor(cat.id) : vendorCtx.confirmVendor(cat.id, vendor.id)}
                        style={{
                          fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600,
                          padding: '5px 12px', borderRadius: 999, cursor: 'pointer', flexShrink: 0,
                          background: isConfirmed ? 'var(--sage-500)' : 'transparent',
                          color: isConfirmed ? '#fff' : 'var(--sage-600)',
                          border: isConfirmed ? 'none' : '1.5px solid var(--sage-200)',
                        }}>
                        Chốt
                      </button>
                      <button onClick={() => setAskRemoveId(vendor.id)} aria-label={`Bỏ ${vendor.name}`} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex' }}>
                        <Icon name="x" size={14} color="var(--ink-400)" />
                      </button>
                    </div>
                  </div>
                  {askRemoveId === vendor.id && (
                    <div style={{ padding: '10px 12px 12px', borderTop: '1px solid var(--line-100)' }}>
                      <RemoveVendorConfirm name={vendor.name} onCancel={() => setAskRemoveId(null)}
                        onConfirm={() => { setAskRemoveId(null); vendorCtx.unsaveVendor(cat.id, vendor.id); }} />
                    </div>
                  )}
                  </div>
                );
              })}
            </div>
          )}
          <button
            onClick={() => onOpenVendorChat(cat.id)}
            style={{ width: '100%', marginTop: 12, padding: '12px 14px', background: 'var(--son-50)', border: '1px solid var(--son-100)', borderRadius: 'var(--r-md)', cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 600, color: 'var(--son-600)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}>
            <span style={{ flexShrink: 0, display: 'flex' }}><Icon name="search" size={16} color="var(--son-600)" sw={2} /></span>
            {/* T-177: kèm dự toán đang hiện trên thanh (khuôn T-167); dưới 0,05tr coi là chưa phân bổ. Nhãn xuống dòng, không cắt. */}
            <span style={{ minWidth: 0, textAlign: 'center', overflowWrap: 'anywhere' }}>
              {(() => {
                const r = Math.round(allocated * 10) / 10;
                const name = cat.name.toLowerCase();
                return r > 0 ? `Tìm ${name} trong khoảng ${fmtTr(r)}tr` : `Tìm ${name}`;
              })()}
            </span>
          </button>
        </div>
      )}

      {/* Mục con */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--line-100)', borderRadius: 'var(--r-md)', padding: '12px 13px', marginBottom: 14 }}>
        <div className="ds-label" style={{ marginBottom: 8 }}>Mục con</div>
        {items.length === 0 ? (
          <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)', padding: '6px 0' }}>Chưa có hạng mục con nào.</div>
        ) : (
          items.map((it, i) => (
            <div key={it.id} style={{ borderBottom: i === items.length - 1 ? 'none' : '1px solid var(--line-100)' }}>
              <ItemRow
                it={it}
                venueItem={isVenue && !!it.vendor}
                venueCalc={isVenue && it.vendor && catVendors.confirmed && it.id === `vendor_${catVendors.confirmed.id}` ? venueCalc : null}
                onAmt={(v) => bud.setItemAmt(cat.id, it.id, v)}
                onName={(n) => bud.renameItem(cat.id, it.id, n)}
                onRemove={() => bud.removeItem(cat.id, it.id)}
              />
            </div>
          ))
        )}
        <div style={{ paddingTop: 9, borderTop: '1px dashed var(--line-200)', marginTop: 8 }}>
          <button onClick={() => bud.addItem(cat.id)} style={{ display: 'flex', alignItems: 'center', gap: 5, fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--son-600)', background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}>
            <Icon name="plus" size={13} color="var(--son-600)" /> Thêm mục con
          </button>
        </div>
      </div>

      {/* Delete */}
      {!isVendorCat && !TEMPLATE_CAT_IDS.includes(cat.id) && (
        <div style={{ textAlign: 'center', paddingTop: 8 }}>
          {askDelete ? (
            <>
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--ink-700)', marginBottom: 14, overflowWrap: 'anywhere' }}>
                Xoá hạng mục <strong>{cat.name}</strong>?
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                <button autoFocus onClick={() => setAskDeleteId(null)} style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, padding: '9px 20px', borderRadius: 999, background: 'var(--sand)', border: '1px solid var(--line-200)', cursor: 'pointer', color: 'var(--ink-700)' }}>Huỷ</button>
                <button onClick={() => { bud.remove(cat.id); onBack(); }} style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, padding: '9px 20px', borderRadius: 999, background: 'var(--danger-500)', border: 'none', cursor: 'pointer', color: '#fff' }}>Xác nhận xoá</button>
              </div>
            </>
          ) : (
            <button onClick={() => setAskDeleteId(cat.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--ink-400)', background: 'none', border: 'none', cursor: 'pointer' }}>
              <Icon name="trash-2" size={14} color="var(--ink-400)" /> Xoá hạng mục
            </button>
          )}
        </div>
      )}

      {/* Vendor Detail Sheet */}
      {isVendorCat && (() => {
        const selectedVendor = selectedVendorId
          ? catVendors.shortlisted.find((v) => v.id === selectedVendorId)
          : null;
        const isConfirmedVendor = catVendors.confirmed?.id === selectedVendorId;
        const vendorForSheet = selectedVendor
          ? { ...selectedVendor, status: isConfirmedVendor ? 'confirmed' : 'shortlisted' }
          : null;
        const sheetPrice = selectedVendor ? (selectedVendor.priceTotal ?? selectedVendor.price ?? 0) : 0;
        return (
          <VendorDetailSheet
            vendor={vendorForSheet}
            catId={cat.id}
            catAllocated={allocated}
            spend={selectedVendor ? (isVenue ? sheetPrice : spendOfVendor(selectedVendor)) : 0}
            open={!!selectedVendorId}
            onClose={() => setSelectedVendorId(null)}
            onConfirm={() => { vendorCtx.confirmVendor(cat.id, selectedVendorId); setSelectedVendorId(null); }}
            onUnconfirm={() => { vendorCtx.unconfirmVendor(cat.id); setSelectedVendorId(null); }}
            onRemove={() => { vendorCtx.unsaveVendor(cat.id, selectedVendorId); setSelectedVendorId(null); }}
            onNoteChange={(note) => vendorCtx.updateVendorNote(cat.id, selectedVendorId, note)}
          />
        );
      })()}
    </div>
  );
}

/* ── ScreenBudget ────────────────────────────────────────────── */
export function ScreenBudget({
  me = { status: 'ok' },
  coupleId = null,
  onMenuOpen = () => {},
  onOpenAI = () => {},
  openCatId = null,
  onOpenCat = () => {},
  onCatMissing = () => {},
  onOpenVendorChat = () => {},
  refreshKey = 0,
  savedGuests = null,
}) {
  const bud = useBudget(coupleId, [], refreshKey, savedGuests);
  // Đang chờ = còn chờ /api/me, hoặc đã có coupleId mà ngân sách chưa có phản hồi (404 tính là đã có phản hồi: trạng thái rỗng như cũ). Tải lại khi còn dữ liệu thì phase vẫn 'ready' nên không chèn skeleton (T-061).
  const failed = me.status !== 'error' && !!coupleId && bud.phase === 'error';
  const waiting = me.status !== 'error' && !failed && (me.status === 'loading' || (!!coupleId && bud.phase === 'loading'));
  const ready = me.status !== 'error' && !failed && !waiting;
  const showSk = useShowAfter(waiting);
  const retry = me.status === 'error' ? me.retry : bud.retry;
  const vendorCtx = useVendorCtx();
  // T-301: "Đã chốt" = tổng số của các khoản vendor đã chốt đang hiện ở các hạng mục (nhà hàng giữ công thức theo số bàn).
  const confirmedTotal = (bud.cats || []).reduce((sum, c) => {
    if (c.id === 'venue') {
      const v = vendorCtx?.saved?.venue?.confirmed;
      return sum + (v ? venueCost(v, bud.loaded ? bud.guests : vendorCtx?.guests).amt : 0);
    }
    return sum + (c.items || []).reduce((s, it) => s + (it.vendor && it.status === 'confirmed' ? (Number(it.amt) || 0) : 0), 0);
  }, 0);
  // T-316 H5: thành phố trong hồ sơ để ước tiền mừng. Chưa đọc được (đang tải, lỗi) thì chưa hiện dòng, không đoán.
  const [profileCity, setProfileCity] = useState(null); // { coupleId, city }
  useEffect(() => {
    if (!coupleId) return undefined;
    let cancelled = false;
    api.getSummary(coupleId)
      .then((s) => { if (!cancelled) setProfileCity({ coupleId, city: s?.profile?.city || '' }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [coupleId, refreshKey]);
  const [compact, setCompact] = useState(false);
  const totalCardRef = useRef(null);

  // Đổi số khách sau khi chốt nhà hàng: chỉ sửa `amt` của MỘT khoản đã có (id vendor_<id vendor đang chốt trên máy này>),
  // không thêm, không xoá, không đụng khoản khác. Đi qua setItemAmt nên bản trong bộ nhớ có amt mới trước lần tự lưu 800ms đầu tiên.
  // Thiếu số khách/giá (không có số tính được) thì không ghi gì.
  const venueConfirmed = vendorCtx?.saved?.venue?.confirmed || null;
  const { loaded: budLoaded, guests: budGuests, cats: budCats, setItemAmt } = bud;
  useEffect(() => {
    if (!budLoaded || !venueConfirmed) return;
    const calc = venueCost(venueConfirmed, budGuests);
    if (calc.status !== 'ok') return;
    const it = budCats.find((c) => c.id === 'venue')?.items?.find((i) => i.id === `vendor_${venueConfirmed.id}`);
    if (it && it.amt !== calc.amt) setItemAmt('venue', it.id, calc.amt);
  }, [budLoaded, budGuests, budCats, venueConfirmed, setItemAmt]);

  useEffect(() => {
    track('budget_viewed', { journey: 'budget' });
  }, []);

  // Danh mục không còn (đã xoá, hoặc link sâu tới id không có). Chỉ xét khi dữ liệu đã về:
  // lúc chưa tải xong cats rỗng, đóng ở đây sẽ làm hỏng link sâu.
  useEffect(() => {
    if (bud.loaded && openCatId && !bud.cats.find(c => c.id === openCatId)) onCatMissing();
  }, [bud.loaded, bud.cats, openCatId]);

  // IntersectionObserver for compact header (gắn lại khi thẻ tổng xuất hiện sau skeleton)
  useEffect(() => {
    const el = totalCardRef.current;
    if (!el) return undefined;
    const obs = new IntersectionObserver(
      ([entry]) => setCompact(!entry.isIntersecting),
      { threshold: 0.1 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [ready]); // chỉ đổi khi chuyển giữa chờ/lỗi và nội dung; đổi trang con không gắn lại (như trước T-061)

  const total = bud.total;
  const target = bud.totalTarget;
  const over = total - target;
  const allocPct = target > 0 ? Math.min(100, Math.round((total / target) * 100)) : 0;
  const confirmPct = target > 0 ? Math.min(100, Math.round((confirmedTotal / target) * 100)) : 0;
  const statusText = target <= 0 ? 'Chưa đặt mục tiêu' : over === 0 ? 'Cân đối' : over > 0 ? `Vượt ${fmtTr(over)}tr` : `Còn ${fmtTr(Math.abs(over))}tr`;

  const gift = bud.guests > 0 && profileCity && profileCity.coupleId === coupleId ? giftEstimate(bud.guests, profileCity.city) : null;

  const openCat = openCatId ? bud.cats.find(c => c.id === openCatId) : null;

  if (openCatId && !openCat && !ready) {
    // Link sâu tới trang con khi ngân sách chưa tải xong (hoặc lỗi): giữ nút Quay lại thật, phần còn lại là skeleton / thông báo lỗi.
    return (
      <div style={{ flex: 1, background: 'var(--paper)' }}>
        <div style={{ padding: '0 16px 32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 16px 12px', margin: '0 -16px', position: 'sticky', top: 'var(--claim-h, 0px)', zIndex: 30, background: 'rgba(252,248,243,0.97)' }}>
            <button onClick={() => onOpenCat(null)} aria-label="Quay lại" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex' }}>
              <Icon name="chevron-left" size={24} color="var(--ink-700)" />
            </button>
            {waiting && showSk ? <Bar h={26} w={160} /> : <span style={{ height: 26 }} />}
          </div>
          {me.status === 'error' || failed ? <LoadError what="hạng mục ngân sách" onRetry={retry} style={{ margin: '8px 0' }} />
          : showSk
            ? <SkelRegion><Bar h={118} r="var(--r-lg)" /><Bar h={14} w={110} mt={22} /><Bar h={56} mt={12} /><Bar h={56} mt={10} /><Bar h={56} mt={10} /></SkelRegion>
            : <SkelHold />}
        </div>
      </div>
    );
  }

  if (openCat) {
    return (
      <div style={{ flex: 1, background: 'var(--paper)' }}>
        <BudgetCatDetail
          cat={openCat}
          bud={bud}
          vendorCtx={vendorCtx}
          onBack={() => onOpenCat(null)}
          onOpenVendorChat={onOpenVendorChat}
          onOpenAI={onOpenAI}
        />
      </div>
    );
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--paper)' }}>
      {/* Sticky header */}
      <div style={{ position: 'sticky', top: 'var(--claim-h, 0px)', zIndex: 30, flexShrink: 0, background: 'rgba(252,248,243,0.96)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', borderBottom: compact ? '1px solid var(--line-100)' : '1px solid transparent', transition: 'border-color .2s' }}>
        {/* Row 1 — always visible */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'var(--header-pt) 16px 10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <button onClick={onMenuOpen} aria-label="Mở menu" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex' }}>
              <Icon name="chevron-left" size={24} color="var(--ink-700)" />
            </button>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 600, color: 'var(--ink-900)' }}>Ngân sách</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-400)' }}>
              {!ready ? '' : bud.guests > 0 ? `${bud.guests} khách` : 'Chưa có số khách'}
            </span>
            <AIButton onOpen={onOpenAI} />
          </div>
        </div>
        {/* Row 2 — compact summary */}
        {compact && (
          <div style={{ padding: '0 16px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 600, color: 'var(--ink-900)', fontVariantNumeric: 'lining-nums tabular-nums' }}>{fmtTr(total)}/{fmtTr(target)}<span style={{ fontSize: 12, fontWeight: 500 }}>tr</span></span>
              <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: over > 0 ? 'var(--danger-500)' : 'var(--sage-600)' }}>{statusText}</span>
              {confirmedTotal > 0 && <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 500, color: 'var(--ink-400)', fontVariantNumeric: 'lining-nums tabular-nums' }}>Đã chốt {fmtTr(confirmedTotal)}tr</span>}
            </div>
            <div style={{ position: 'relative', height: 4, borderRadius: 999, background: 'var(--line-100)', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', left: 0, top: 0, height: '100%', width: allocPct + '%', background: 'var(--ink-200)', borderRadius: 999 }} />
              <div style={{ position: 'absolute', left: 0, top: 0, height: '100%', width: confirmPct + '%', background: 'var(--sage-500)', borderRadius: 999 }} />
            </div>
          </div>
        )}
        <SaveErrorBanner bud={bud} />
      </div>

      {/* Scrollable content */}
      {me.status === 'error' || failed ? <LoadError what="ngân sách" onRetry={retry} />
      : waiting ? (showSk
        ? <SkelRegion style={{ flex: '1 0 auto', padding: '16px 16px 24px' }}>
            <Bar h={15} w={90} /><Bar h={30} w={160} mt={6} /><Bar h={14} w={80} mt={6} /><Bar h={8} mt={14} r={999} />
            <Bar h={14} w={70} mt={30} /><Bar h={74} mt={12} /><Bar h={74} mt={10} /><Bar h={74} mt={10} /><Bar h={74} mt={10} />
          </SkelRegion>
        : <SkelHold style={{ flex: '1 0 auto' }} />)
      : (
      <div style={{ flex: '1 0 auto', padding: '16px 16px 24px' }}>
        {/* Total card — observed for compact trigger */}
        <div ref={totalCardRef} style={{ paddingBottom: 16, borderBottom: '1px solid var(--line-100)', marginBottom: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 14, marginBottom: 12 }}>
            <div>
              <div className="ds-label">Đã phân bổ</div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 600, color: 'var(--ink-900)', lineHeight: 1.05, marginTop: 3, fontVariantNumeric: 'lining-nums tabular-nums' }}>
                {fmtTr(total)}<span style={{ fontSize: 16, fontWeight: 500 }}>tr</span>
                <span style={{ fontSize: 16, color: 'var(--ink-400)', fontWeight: 500 }}> / {fmtTr(target)}<span style={{ fontSize: 12 }}>tr</span></span>
              </div>
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, marginTop: 4,
                color: over > 0 ? 'var(--danger-500)' : over < 0 ? 'var(--info-500)' : 'var(--sage-500)' }}>
                {statusText}
              </div>
            </div>
            {confirmedTotal > 0 && (
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 500, color: 'var(--ink-400)' }}>Đã chốt vendor</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 600, color: 'var(--sage-600)', fontVariantNumeric: 'lining-nums tabular-nums' }}>{fmtTr(confirmedTotal)}<span style={{ fontSize: 12, fontWeight: 500 }}>tr</span></div>
              </div>
            )}
          </div>
          {/* Dual-layer 8px bar */}
          <div style={{ position: 'relative', height: 8, borderRadius: 999, background: 'var(--line-100)', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', left: 0, top: 0, height: '100%', width: allocPct + '%', background: 'var(--ink-200)', borderRadius: 999, transition: 'width .18s' }} />
            <div style={{ position: 'absolute', left: 0, top: 0, height: '100%', width: confirmPct + '%', background: 'var(--sage-500)', borderRadius: 999, transition: 'width .18s' }} />
          </div>
          {gift !== null && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--line-100)' }}>
              <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 500, color: 'var(--ink-500)' }}>Tiền mừng dự kiến</span>
              <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 600, color: 'var(--sage-500)', fontVariantNumeric: 'lining-nums tabular-nums' }}>+{fmtTr(gift)}tr → thực ~{fmtTr(Math.max(0, total - gift))}tr</span>
            </div>
          )}
        </div>

        {/* Category list */}
        <div className="ds-label" style={{ margin: '0 0 2px' }}>Hạng mục</div>
        {bud.cats.length === 0 ? (
          <div style={{ padding: '22px 16px', textAlign: 'center', border: '1px dashed var(--line-200)', borderRadius: 'var(--r-md)',
            fontFamily: 'var(--font-body)', fontSize: 16, lineHeight: 1.5, color: 'var(--ink-500)' }}>
            Chưa có hạng mục ngân sách. Thêm khoản đầu tiên để bắt đầu phân bổ.
          </div>
        ) : (
          <div>
            {bud.cats.map((cat, i) => {
              const isLast = i === bud.cats.length - 1;
              const allocated = amtOf(cat);
              const isVendorCat = VENDOR_CATEGORIES.some(vc => vc.id === cat.id);
              const catSaved = isVendorCat ? vendorCtx?.getSaved?.(cat.id) : null;
              const confirmedVendor = catSaved?.confirmed || null;
              const shortlistCount = catSaved?.shortlisted?.length || 0;
              const vendorConfirmed = !!confirmedVendor;
              // Nhà hàng (mã `venue`): tiền chi theo số bàn; thiếu dữ liệu thì không hiện số.
              const venueCalc = cat.id === 'venue' && confirmedVendor ? venueCost(confirmedVendor, bud.guests) : null;
              // T-301: hạng mục khác nhà hàng lấy số của khoản vendor đã chốt; không có khoản thì không số.
              const vendorItem = confirmedVendor && cat.id !== 'venue' ? (cat.items || []).find((it) => it.id === `vendor_${confirmedVendor.id}`) : null;
              const vendorPrice = venueCalc ? venueCalc.amt : (vendorItem ? (Number(vendorItem.amt) || 0) : 0);
              const over = vendorConfirmed && vendorPrice > allocated;

              let subText;
              let subColor = 'var(--ink-400)';
              if (vendorConfirmed) { subText = confirmedVendor.name; subColor = 'var(--sage-600)'; }
              else if (isVendorCat && shortlistCount > 0) { subText = `Đang xem ${shortlistCount} vendor`; subColor = 'var(--kim-700)'; }
              else if (isVendorCat) subText = 'Tìm vendor';
              else {
                const cnt = (cat.items || []).length;
                subText = cnt > 0 ? `${cnt} mục con` : 'Chưa có mục con';
              }

              return (
                <button key={cat.id}
                  onClick={() => { onOpenCat(cat.id); track('budget_category_opened', { journey: 'budget', category_id: cat.id }); }}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 0',
                    background: 'transparent', border: 'none', borderBottom: isLast ? 'none' : '1px solid var(--line-100)',
                    cursor: 'pointer', textAlign: 'left', font: 'inherit',
                  }}>
                  <div style={{
                    width: 32, height: 32, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box', alignSelf: 'center',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: vendorConfirmed ? 'var(--sage-600)' : 'transparent',
                    border: `1px solid ${vendorConfirmed ? 'var(--sage-600)' : 'var(--line-200)'}`,
                  }}>
                    <Icon name={cat.icon || 'circle'} size={15} sw={1.6} color={vendorConfirmed ? '#fff' : 'var(--ink-500)'} />
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                      <span style={{ fontFamily: 'var(--font-body)', fontSize: 16, lineHeight: 1.4, fontWeight: 400, color: 'var(--ink-900)', minWidth: 0, textWrap: 'pretty' }}>{cat.name}</span>
                      <span style={{ fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 600, color: 'var(--ink-900)', fontVariantNumeric: 'lining-nums tabular-nums', flexShrink: 0, whiteSpace: 'nowrap' }}>
                        {fmtTr(allocated)}<span style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-500)' }}>tr</span>
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginTop: 2 }}>
                      <span style={{ fontFamily: 'var(--font-body)', fontStyle: 'italic', fontSize: 12.5, fontWeight: 400, lineHeight: 1.4, textWrap: 'pretty', color: subColor, minWidth: 0 }}>
                        {subText}
                      </span>
                      {venueCalc && venueCalc.status !== 'ok' && (
                        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--ink-500)', textAlign: 'right', maxWidth: '55%' }}>{venueCalc.reason}</span>
                      )}
                      {vendorConfirmed && vendorPrice > 0 && (
                        <span style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 500, color: over ? 'var(--danger-500)' : 'var(--sage-600)', fontVariantNumeric: 'lining-nums tabular-nums', flexShrink: 0, whiteSpace: 'nowrap' }}>
                          {fmtTr(vendorPrice)}<span style={{ fontSize: 12 }}>tr</span>
                        </span>
                      )}
                    </div>
                    {venueCalc && (
                      <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-500)', marginTop: 2 }}>{venueCalc.tablesNote}</div>
                    )}
                  </div>

                  <div style={{ alignSelf: 'center', display: 'flex', flexShrink: 0 }}>
                    <Icon name="chevron-right" size={16} color="var(--ink-300)" />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <button onClick={() => { bud.add(); track('budget_category_added', { journey: 'budget' }); }}
          style={{ width: '100%', marginTop: 12, fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 600, color: 'var(--son-600)',
            background: 'transparent', border: '1.5px dashed var(--son-200)', borderRadius: 'var(--r-md)', padding: '12px 0', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}>
          <Icon name="plus" size={16} color="var(--son-600)" /> Thêm hạng mục
        </button>
      </div>
      )}
    </div>
  );
}

export default ScreenBudget;
