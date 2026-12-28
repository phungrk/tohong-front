import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui/Icon.jsx';
import { AIButton } from '../ui/AIButton.jsx';
import { EditName } from '../ui/atoms.jsx';
import { ListRow, SectionHeader } from '../ui/ListRow.jsx';
import { api } from '../api.js';
import { useShowAfter, SkelRegion, SkelHold, Bar, LoadError } from '../ui/Skel.jsx';
import { track } from '../analytics.js';
import { useHistoryLayer } from '../nav.js';
import { GuestEditSheet, GuestDeleteDialog, GuestNotices } from './GuestDialogs.jsx';
import { parseGuests, GUESTS_ERROR } from '../guestCount.js';

const GKST = {
  yes:     { label: 'Sẽ tới',  color: 'var(--sage-600)', bg: 'var(--sage-50)', border: 'var(--sage-200)', icon: 'check' },
  pending: { label: 'Chờ',     color: 'var(--kim-700)',  bg: 'var(--kim-50)',  border: 'var(--kim-200)',  icon: 'clock-4' },
  no:      { label: 'Từ chối', color: 'var(--ink-400)',  bg: 'transparent',    border: 'var(--line-200)', icon: 'x' },
};

function calcSums(gs) {
  const yes     = gs.filter((g) => g.status === 'yes').reduce((n, g) => n + g.count, 0);
  const pending = gs.filter((g) => g.status === 'pending').reduce((n, g) => n + g.count, 0);
  const no      = gs.filter((g) => g.status === 'no').reduce((n, g) => n + g.count, 0);
  return { yes, pending, no, total: yes + pending + no };
}

function GkBadge({ status, onClick }) {
  const s = GKST[status] || GKST.pending;
  return (
    <button onClick={onClick} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600,
      color: s.color, background: s.bg, border: `1px solid ${s.border}`, borderRadius: 999,
      padding: '4px 9px', cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap' }}>
      <Icon name={s.icon} size={11} color={s.color} sw={2.5} /> {s.label}
    </button>
  );
}

// State kèm ref đọc được ngay trong callback của lần ghi (trả lời về sau nhiều lần render).
function useLiveState(initial) {
  const [value, setValue] = useState(initial);
  const ref = useRef(value);
  const set = useCallback((next) => {
    ref.current = typeof next === 'function' ? next(ref.current) : next;
    setValue(ref.current);
  }, []);
  return [value, set, ref];
}

const SAVE_ERR = 'Chưa lưu được. Anh chị thử lại giúp em nhé.';
const DELETE_ERR = 'Chưa xoá được. Anh chị thử lại giúp em nhé.';
const lateError = (kind, name) => (kind === 'save'
  ? `Chưa lưu được thay đổi cho khách ${name}. Vui lòng thử lại.`
  : `Chưa xoá được khách ${name}. Vui lòng thử lại.`);

// Sửa số người, vai trò, bên và xoá khách (T-318). Danh sách chỉ đổi sau khi máy chủ nhận.
function useGuestEditing(gs, setGs, coupleId, onWritten) {
  // box = hộp sửa đang mở; confirm = hộp hỏi lại. seq phân biệt từng lần mở: hộp đã đóng không nhận lỗi.
  const [box, setBox, boxRef] = useLiveState(null);
  const [confirm, setConfirm, confirmRef] = useLiveState(null);
  const [pending, setPending, pendingRef] = useLiveState({}); // gid -> đang chờ trả lời
  const [notices, setNotices] = useState([]);
  const seq = useRef(0);

  const guest = box ? gs.find((g) => g.id === box.gid) : null;

  // Thứ tự hai lớp: hộp sửa trước, hộp hỏi lại sau (đóng cả hai cùng lúc thì lùi một lần).
  useHistoryLayer(!!guest, () => { setBox(null); setConfirm(null); });
  useHistoryLayer(!!guest && !!confirm, () => setConfirm(null));

  const open = (g) => {
    setNotices([]);
    setBox({ gid: g.id, seq: ++seq.current, sent: false, error: '', draft: { count: String(g.count), role: g.role || '', side: g.side } });
  };
  const close = () => { setBox(null); setConfirm(null); };

  const settle = (gid) => setPending((p) => { const next = { ...p }; delete next[gid]; return next; });
  const closeAllFor = (gid) => {
    if (boxRef.current?.gid === gid) setBox(null);
    if (confirmRef.current?.gid === gid) setConfirm(null);
  };
  const notify = (kind, g) => setNotices((n) => [...n, { id: ++seq.current, kind, gid: g.id, name: g.name }]);

  const save = async () => {
    const sent = boxRef.current;
    const g = gs.find((x) => x.id === sent?.gid);
    if (!g || pendingRef.current[g.id]) return;
    const patch = { count: Number(sent.draft.count), role: sent.draft.role.trim(), side: sent.draft.side };
    if (patch.count === g.count && patch.role === g.role && patch.side === g.side) { close(); return; }
    const apply = (saved) => {
      setGs((prev) => prev.map((x) => (x.id === g.id ? { ...x, ...saved } : x)));
      closeAllFor(g.id);
    };
    if (!coupleId) { apply(patch); return; }
    setPending((p) => ({ ...p, [g.id]: true }));
    setBox({ ...sent, sent: true, error: '' });
    try {
      await api.updateGuest(coupleId, g.id, patch);
      onWritten();
      settle(g.id);
      apply(patch);
    } catch {
      settle(g.id);
      if (boxRef.current?.seq === sent.seq) setBox({ ...boxRef.current, sent: false, error: SAVE_ERR });
      else notify('save', g);
    }
  };

  const askDelete = () => {
    const current = boxRef.current;
    if (!current || pendingRef.current[current.gid]) return;
    setBox({ ...current, error: '' });
    setConfirm({ gid: current.gid, seq: ++seq.current, sent: false, error: '' });
  };

  const remove = async () => {
    const sent = confirmRef.current;
    const g = gs.find((x) => x.id === sent?.gid);
    if (!g || pendingRef.current[g.id]) return;
    const apply = () => {
      closeAllFor(g.id);
      setGs((prev) => prev.filter((x) => x.id !== g.id));
    };
    if (!coupleId) { apply(); return; }
    setPending((p) => ({ ...p, [g.id]: true }));
    setConfirm({ ...sent, sent: true, error: '' });
    try {
      await api.deleteGuest(coupleId, g.id);
    } catch (err) {
      if (err?.status !== 404) { // 404 = đã bị xoá ở nơi khác
        settle(g.id);
        if (confirmRef.current?.seq === sent.seq) setConfirm({ ...sent, sent: false, error: DELETE_ERR });
        else notify('delete', g);
        return;
      }
    }
    onWritten();
    settle(g.id);
    apply();
  };

  const dialogs = guest && (
    <>
      <GuestEditSheet key={box.seq} name={guest.name} draft={box.draft} locked={!!pending[guest.id]} busy={box.sent} covered={!!confirm} error={box.error}
        onChange={(part) => setBox((b) => b && { ...b, draft: { ...b.draft, ...part } })}
        onSave={save} onDelete={askDelete} onClose={close} />
      {confirm && (
        <GuestDeleteDialog key={confirm.seq} name={guest.name} count={guest.count} busy={confirm.sent} error={confirm.error}
          onConfirm={remove} onClose={() => setConfirm(null)} />
      )}
    </>
  );

  // Tên trong dòng báo theo tên đang hiện trên dòng khách.
  const noticeList = notices.map((n) => ({ id: n.id, text: lateError(n.kind, gs.find((g) => g.id === n.gid)?.name ?? n.name) }));
  const dismissNotice = (id) => setNotices((n) => n.filter((x) => x.id !== id));

  return { open, dialogs, notices: noticeList, dismissNotice };
}

function GkRow({ g, onCycle, onRename, onEdit, isLast }) {
  return (
    <ListRow
      letter={(g.name || '?').charAt(0).toUpperCase()}
      done={g.status === 'yes'}
      title={<EditName value={g.name} onChange={onRename} size={16} weight={400} focusNew={g.isNew} />}
      sub={`${g.role}${g.count > 1 ? ` · ${g.count} người` : ''}`}
      right={<>
        <GkBadge status={g.status} onClick={onCycle} />
        <button type="button" onClick={onEdit} aria-label={`Sửa khách ${g.name}`}
          style={{ background: 'none', border: 'none', cursor: 'pointer', width: 32, height: 32, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name="pencil" size={15} color="var(--ink-400)" />
        </button>
      </>}
      isLast={isLast}
    />
  );
}

function GkSeg({ value, onChange }) {
  return (
    <div style={{ display: 'flex', background: 'var(--line-100)', borderRadius: 11, padding: 3, gap: 2 }}>
      {[['all', 'Tất cả'], ['trai', 'Nhà trai'], ['gai', 'Nhà gái']].map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600,
          color: value === v ? 'var(--ink-900)' : 'var(--ink-500)', background: value === v ? 'var(--card)' : 'transparent',
          border: 'none', borderRadius: 8, padding: '7px 0', cursor: 'pointer',
          boxShadow: value === v ? '0 1px 3px rgba(0,0,0,0.08)' : 'none', transition: 'all .15s ease' }}>{l}</button>
      ))}
    </div>
  );
}

export function ScreenGuests({ me = { status: 'ok' }, coupleId = null, role = null, active = true, refreshKey = 0, noticeDock = null, onCapacitySaved = () => {}, onMenuOpen = () => {}, onOpenAI = () => {} }) {
  const [gs, setGs]       = useState([]);
  const [capacity, setCap] = useState(0);
  const [filter, setFilter] = useState('all');
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  // Đang chờ = còn chờ /api/me, hoặc đã có coupleId mà danh sách khách chưa về (T-061).
  const waiting = !failed && me.status !== 'error' && (me.status === 'loading' || (!!coupleId && !loaded));
  const showSk = useShowAfter(waiting);
  const ready = !waiting && !failed && me.status !== 'error';

  // Số lần ghi khách đã xong. Bản đọc bắt đầu trước một lần ghi đã xong có thể là số cũ: bỏ và đọc lại.
  const writes = useRef(0);
  const onWritten = useCallback(() => { writes.current += 1; }, []);

  // T-319 H5: sửa số khách dự kiến (chỉ chủ hồ sơ). draft === null: ô sửa đóng.
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const savingRef = useRef(false);
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) { // rời tab: đóng ô, bỏ số đang gõ; lệnh đang gửi vẫn chạy
    setWasActive(active);
    if (!active) { setDraft(null); if (!saving) setSaveFailed(false); }
  }
  const draftN = draft === null ? null : parseGuests(draft);

  // Ô chỉ nhận con trỏ khi người dùng vừa bấm mở. Không dùng autoFocus: danh sách tải lại (chat AI thêm khách)
  // dựng lại ô đang mở, giật con trỏ khỏi khung chat và Enter sẽ lưu nhầm số khách.
  const focusDraft = useRef(false);
  const draftInput = useCallback((el) => {
    if (el && focusDraft.current) { focusDraft.current = false; el.focus(); }
  }, []);

  const openEdit = () => { // đang mở sẵn thì giữ số đang gõ
    setSaveFailed(false);
    focusDraft.current = draft === null;
    setDraft((d) => d ?? (capacity > 0 ? String(capacity) : ''));
  };
  const saveCapacity = async () => {
    if (savingRef.current || draftN === null) return;
    if (draftN === capacity) { setDraft(null); return; }
    savingRef.current = true;
    setSaving(true); setSaveFailed(false);
    try {
      await api.updateProfile(coupleId, { guest_count: draftN });
      onWritten(); // bản đọc danh sách bắt đầu trước lần ghi này mang sức chứa cũ: bỏ, đọc lại
      setCap(draftN);
      setDraft(null);
      onCapacitySaved(draftN);
    } catch {
      setSaveFailed(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // Load from server on mount
  useEffect(() => {
    if (!coupleId) return;
    setFailed(false);
    setLoaded(false);
    let stale = false; // lượt tải này đã bị lượt mới thay
    const load = () => {
      const before = writes.current;
      api.getGuests(coupleId)
        .then((data) => {
          if (stale) return;
          if (writes.current !== before) { load(); return; }
          if (data?.guests !== undefined) {
            setGs(data.guests);
            if (data.capacity) setCap(data.capacity);
          }
          setLoaded(true);
        })
        .catch(() => { if (!stale) setFailed(true); });
    };
    load();
    return () => { stale = true; };
  }, [coupleId, tries, refreshKey]);

  // Optimistic cycle — update locally, then PATCH server
  const cycle = useCallback((id) => {
    setGs((prev) => {
      const current = prev.find((g) => g.id === id);
      const nextStatus = current?.status === 'yes' ? 'pending' : current?.status === 'pending' ? 'no' : 'yes';
      const next = prev.map((g) => g.id === id ? { ...g, status: nextStatus } : g);
      track('guest_status_changed', {
        journey: 'guest_management',
        from_status: current?.status,
        to_status: nextStatus,
        side: current?.side,
      });
      if (coupleId) {
        api.updateGuest(coupleId, id, { status: nextStatus }).catch(() => {}).finally(onWritten);
      }
      return next;
    });
  }, [coupleId, onWritten]);

  // Optimistic rename
  const rename = useCallback((id, name) => {
    setGs((prev) => {
      const next = prev.map((g) => g.id === id ? { ...g, name } : g);
      if (coupleId) {
        api.updateGuest(coupleId, id, { name }).catch(() => {}).finally(onWritten);
      }
      return next;
    });
  }, [coupleId, onWritten]);

  // Add new guest — optimistic local then sync id from server
  const add = useCallback(() => {
    const side = filter === 'gai' ? 'gai' : 'trai';
    if (coupleId) {
      const body = { name: 'Khách mới', side, status: 'pending', count: 1, role: 'Bạn bè' };
      api.addGuest(coupleId, body)
        .then((res) => {
          onWritten();
          if (res?.guest) setGs((prev) => [...prev, { ...res.guest, isNew: true }]);
        })
        .catch(() => {});
    } else {
      // Local draft before a profile exists; it is never presented as AI data.
      setGs((prev) => [...prev, { id: 'n' + Date.now(), name: 'Khách mới', side, status: 'pending', count: 1, role: 'Bạn bè', isNew: true }]);
    }
  }, [coupleId, filter, onWritten]);

  const editing = useGuestEditing(gs, setGs, coupleId, onWritten);
  // Chừa cuối màn đúng bằng chiều cao khối dòng báo để cuộn được mọi thứ lên khỏi nó.
  // Chỉ nới, không thu: thu lại sẽ làm danh sách nhảy.
  const [noticeRoom, setNoticeRoom] = useState(0);
  const growNoticeRoom = useCallback((h) => setNoticeRoom((room) => Math.max(room, h)), []);

  const sums = calcSums(gs);
  const list = gs.filter((x) => filter === 'all' || x.side === filter);
  const sections = filter === 'all'
    ? [{ key: 'trai', label: 'Nhà trai', items: list.filter((x) => x.side === 'trai') },
       { key: 'gai',  label: 'Nhà gái',  items: list.filter((x) => x.side === 'gai') }]
    : [{ key: filter, label: filter === 'trai' ? 'Nhà trai' : 'Nhà gái', items: list }];

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--paper)' }}>
      {/* sticky header */}
      <div style={{ position: 'sticky', top: 'var(--claim-h, 0px)', zIndex: 30, flexShrink: 0, background: 'rgba(252,248,243,0.96)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--line-100)', padding: 'var(--header-pt) 16px 13px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 13 }}>
          <button onClick={onMenuOpen} aria-label="Mở menu" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', flexShrink: 0 }}>
            <Icon name="chevron-left" size={24} color="var(--ink-700)" />
          </button>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 600, color: 'var(--ink-900)', lineHeight: 1.1 }}>Khách mời</div>
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-500)', marginTop: 1 }}>{ready ? `${sums.total} người` : '\u00a0'}</div>
          </div>
          <AIButton onOpen={onOpenAI} />
        </div>

        <div style={{ marginBottom: 12 }}>
          <div style={{ height: 5, borderRadius: 999, background: 'var(--line-100)', overflow: 'hidden', display: 'flex', marginBottom: 4 }}>
            <div style={{ width: (capacity > 0 ? (sums.yes / capacity) * 100 : 0) + '%', background: 'var(--sage-500)', transition: 'width .25s ease' }} />
            <div style={{ width: (capacity > 0 ? (sums.pending / capacity) * 100 : 0) + '%', background: 'var(--kim-400)' }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-400)' }}>
            <span>{ready ? <><b style={{ color: 'var(--sage-600)' }}>{sums.yes}</b> xác nhận · <b style={{ color: 'var(--kim-700)' }}>{sums.pending}</b> chờ</> : '\u00a0'}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {!ready ? '' : capacity > 0 ? `Sức chứa ${capacity} khách` : 'Chưa đặt sức chứa'}
              {ready && coupleId && role === 'owner' && (
                <button type="button" onClick={openEdit} disabled={saving} aria-label="Sửa số khách dự kiến" title="Sửa số khách dự kiến"
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, margin: '-6px -6px -6px 0',
                    background: 'none', border: 'none', padding: 0, cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.4 : 1 }}>
                  <Icon name="pencil" size={14} color="var(--son-600)" />
                </button>
              )}
            </span>
          </div>
          {ready && draft !== null && (
            <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
              <input type="text" inputMode="numeric" ref={draftInput} aria-label="Số khách dự kiến" aria-invalid={draftN === null}
                value={draft} disabled={saving} onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveCapacity(); } }}
                style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', fontFamily: 'var(--font-ui)', fontSize: 16, color: 'var(--ink-900)',
                  background: 'var(--card)', border: '1.5px solid var(--line-200)', borderRadius: 'var(--r-md)', padding: '8px 12px' }} />
              <button type="button" onClick={saveCapacity} disabled={saving || draftN === null}
                style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, minHeight: 40, padding: '0 16px', borderRadius: 'var(--r-pill)', border: 'none',
                  color: saving || draftN === null ? 'var(--ink-400)' : '#fff', background: saving || draftN === null ? 'var(--line-200)' : 'var(--son-500)',
                  cursor: saving || draftN === null ? 'default' : 'pointer' }}>Lưu</button>
              <button type="button" onClick={() => { setDraft(null); setSaveFailed(false); }} disabled={saving}
                style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, minHeight: 40, padding: '0 8px', border: 'none', background: 'none',
                  color: 'var(--ink-500)', cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.5 : 1 }}>Huỷ</button>
            </div>
          )}
          {ready && draft !== null && draftN === null && <div role="alert" style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--son-600)', marginTop: 6 }}>{GUESTS_ERROR}</div>}
          {ready && saveFailed && <div role="alert" style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--son-600)', marginTop: 6 }}>Chưa lưu được số khách. Thử lại.</div>}
        </div>

        <GkSeg value={filter} onChange={setFilter} />
      </div>

      {me.status === 'error' ? <LoadError what="danh sách khách mời" onRetry={me.retry} />
      : failed ? <LoadError what="danh sách khách mời" onRetry={() => setTries((n) => n + 1)} />
      : waiting ? (showSk
        ? <SkelRegion style={{ flex: '1 0 auto', padding: '18px 16px 8px' }}><Bar h={14} w={80} /><Bar h={70} mt={12} /><Bar h={70} mt={10} /><Bar h={70} mt={10} /><Bar h={70} mt={10} /></SkelRegion>
        : <SkelHold style={{ flex: '1 0 auto' }} />)
      : (
      <div style={{ flex: '1 0 auto', padding: '0 16px 8px' }}>
        {gs.length === 0 && (
          <div style={{ marginTop: 18, padding: '24px 16px', textAlign: 'center', border: '1px dashed var(--line-200)', borderRadius: 'var(--r-md)',
            fontFamily: 'var(--font-body)', fontSize: 16, lineHeight: 1.5, color: 'var(--ink-500)' }}>
            Chưa có khách mời. Thêm khách đầu tiên để bắt đầu theo dõi RSVP.
          </div>
        )}
        {sections.map((sec) => (
          <div key={sec.key}>
            {filter === 'all' && (
              <SectionHeader label={sec.label} count={`${sec.items.reduce((n, x) => n + x.count, 0)} người`} />
            )}
            {sec.items.map((x, i) => (
              <GkRow key={x.id} g={x} isLast={i === sec.items.length - 1}
                onCycle={() => cycle(x.id)} onRename={(n) => rename(x.id, n)} onEdit={() => editing.open(x)} />
            ))}
          </div>
        ))}
        <button onClick={add} style={{ width: '100%', marginTop: 14, marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 600, color: 'var(--son-600)',
          background: 'transparent', border: '1.5px dashed var(--son-200)', borderRadius: 'var(--r-md)', padding: '11px 0', cursor: 'pointer' }}>
          <Icon name="user-plus" size={16} color="var(--son-600)" /> Thêm khách mời
        </button>
      </div>
      )}

      {noticeRoom > 0 && <div aria-hidden="true" style={{ flexShrink: 0, height: noticeRoom }} />}
      {editing.dialogs}
      {noticeDock && createPortal(<GuestNotices notices={editing.notices} onDismiss={editing.dismissNotice} onHeight={growNoticeRoom} />, noticeDock)}
    </div>
  );
}

export default ScreenGuests;
