import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui/Icon.jsx';
import { AIButton } from '../ui/AIButton.jsx';
import { Avatar } from '../ui/atoms.jsx';
import { ListRow, SectionHeader, RowIcon, Amount } from '../ui/ListRow.jsx';
import { api } from '../api.js';
import { useShowAfter, SkelRegion, SkelHold, Bar, LoadError } from '../ui/Skel.jsx';
import { track } from '../analytics.js';
import { useHistoryLayer } from '../nav.js';
import { buildTemplate } from './checklistTemplates.js';
import { usePlanStore, lateError, PLAN_CHANGED } from '../planStore.js';
import { viewPhases } from '../planPhases.js';
import { PlanEditSheet, PlanDeleteDialog, PlanNotices } from './PlanDialogs.jsx';
import { TAGS, useDismiss } from './planSheet.js';
import { daysUntilVN, dayMonth } from '../coupleView.js';

const EMPTY_PHASES = [
  { id: 'ph_current', label: 'Việc cần làm', status: 'current', tasks: [] },
];
const EMPTY_PLAN = { phases: EMPTY_PHASES, rundown: [] };

const SAVE_ERR = 'Chưa lưu được. Anh chị thử lại giúp em nhé.';
const DELETE_ERR = 'Chưa xoá được. Anh chị thử lại giúp em nhé.';
const ADD_ERR = { margin: '14px 0 0', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--son-700)', overflowWrap: 'anywhere' };
const SHEET_BOX = { maxHeight: 'calc(100% - 32px)', overflowY: 'auto', overscrollBehavior: 'contain' };

// Giờ đã lưu dạng ô chọn giờ hiểu được ("9:00" -> "09:00"); không đọc được thì để trống.
const clockValue = (time) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(time || ''));
  return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
};

// Một dòng việc/mốc: chạm dòng thì tick, nút bút chì mở hộp sửa (hai nút cạnh nhau, không lồng).
function EditableRow({ editLabel, onEdit, isLast, ...row }) {
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', gap: 4, borderBottom: isLast ? 'none' : '1px solid var(--line-100)' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <ListRow {...row} right={null} isLast />
      </div>
      <button type="button" onClick={onEdit} aria-label={editLabel}
        style={{ alignSelf: 'center', background: 'none', border: 'none', cursor: 'pointer', width: 36, height: 40, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon name="pencil" size={15} color="var(--ink-400)" />
      </button>
    </div>
  );
}

// Nhãn giai đoạn đã qua theo việc đã làm (T-290): xong hết (và có việc) thì "Đã xong", còn lại "Đã qua".
const PH_LABEL = {
  done:     { color: 'var(--sage-600)', note: 'Đã qua' },
  current:  { color: 'var(--kim-700)',  note: 'Đang làm' },
  upcoming: { color: 'var(--ink-400)',  note: null },
};

function CheckIcon({ done }) {
  return done ? <RowIcon icon="check" done /> : <RowIcon letter="" />;
}

/* ── Bottom sheet: add milestone to day-of rundown ─────────── */
function TlAddSheet({ open, sent, locked, error, onClose, onAdd, suggestTime }) {
  const dismiss = useDismiss(onClose, sent, open);
  const [name, setName] = useState('');
  const [time, setTime] = useState(suggestTime || '14:00');
  const [tag, setTag] = useState('Tiệc');
  const [err, setErr] = useState(false);

  const bump = (mins) => {
    const [h, m] = time.split(':').map(Number);
    let t = h * 60 + m + mins;
    t = Math.max(0, Math.min(23 * 60 + 55, t));
    setTime(String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'));
  };

  const submit = () => {
    if (locked) return;
    if (!name.trim()) { setErr(true); return; }
    onAdd({ name: name.trim(), time, tag });
  };

  const lbl = { fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, letterSpacing: '0.12em',
    textTransform: 'uppercase', color: 'var(--ink-500)', display: 'block', marginBottom: 7 };

  return (
    <div className="ov-fixed" style={{ position: 'absolute', inset: 0, zIndex: 300, pointerEvents: open ? 'all' : 'none' }}>
      <div onClick={dismiss} style={{ position: 'absolute', inset: 0, background: open ? 'rgba(43,36,32,0.38)' : 'transparent',
        opacity: open ? 1 : 0, transition: 'opacity .22s ease, background-color .22s ease' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, background: 'var(--paper)',
        borderRadius: '22px 22px 0 0', boxShadow: '0 -12px 40px rgba(80,50,40,0.18)',
        transform: open ? 'translateY(0)' : 'translateY(104%)', opacity: open ? 1 : 0,
        transition: 'transform .28s cubic-bezier(.2,.7,.3,1), opacity .28s ease',
        padding: '10px 18px 30px', ...SHEET_BOX }}>
        <div style={{ width: 36, height: 4, borderRadius: 999, background: 'var(--line-300)', margin: '0 auto 14px' }} />
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 600, color: 'var(--ink-900)', flex: 1 }}>Thêm mốc</div>
          <button onClick={dismiss} disabled={sent} style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--line-100)',
            border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="x" size={15} color="var(--ink-500)" sw={2.2} />
          </button>
        </div>
        <label style={lbl}>Tên mốc</label>
        <input value={name}
          onChange={(e) => { setName(e.target.value); if (err) setErr(false); }}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder="VD: Cắt bánh cưới"
          style={{ width: '100%', fontFamily: 'var(--font-body)', fontSize: 16, color: 'var(--ink-900)',
            background: 'var(--card)', borderRadius: 'var(--r-md)', padding: '11px 14px', outline: 'none', boxSizing: 'border-box',
            border: `1px solid ${err ? 'var(--danger-500)' : 'var(--line-200)'}` }} />
        {err && <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--danger-500)', marginTop: 5 }}>Nhập tên mốc trước nhé</div>}
        {!name && !err && (
          <button onClick={() => { setName('Cắt bánh & rót rượu'); setTag('Tiệc'); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 8, cursor: 'pointer',
              fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--kim-700)',
              background: 'var(--kim-50)', border: '1px solid var(--kim-200)', borderRadius: 'var(--r-pill)', padding: '6px 12px' }}>
            Mẫu nhanh: Cắt bánh & rót rượu
          </button>
        )}
        <label style={{ ...lbl, marginTop: 18 }}>Giờ</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={() => bump(-15)} style={{ width: 38, height: 38, borderRadius: '50%', background: 'var(--card)',
            border: '1px solid var(--line-200)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="minus" size={16} color="var(--ink-700)" sw={2.2} />
          </button>
          <div style={{ flex: 1, textAlign: 'center', fontFamily: 'var(--font-ui)', fontSize: 26, fontWeight: 700,
            fontVariantNumeric: 'tabular-nums', color: 'var(--ink-900)', background: 'var(--card)',
            border: '1px solid var(--line-200)', borderRadius: 'var(--r-md)', padding: '8px 0' }}>{time}</div>
          <button onClick={() => bump(15)} style={{ width: 38, height: 38, borderRadius: '50%', background: 'var(--card)',
            border: '1px solid var(--line-200)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="plus" size={16} color="var(--ink-700)" sw={2.2} />
          </button>
        </div>
        <label style={{ ...lbl, marginTop: 18 }}>Loại</label>
        <div style={{ display: 'flex', gap: 7 }}>
          {TAGS.map((t) => {
            const on = tag === t;
            return (
              <button key={t} onClick={() => setTag(t)} style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600,
                color: on ? 'var(--fg-on-primary)' : 'var(--ink-700)', background: on ? 'var(--son-500)' : 'var(--card)',
                border: `1px solid ${on ? 'var(--son-500)' : 'var(--line-200)'}`, borderRadius: 'var(--r-pill)',
                padding: '9px 0', cursor: 'pointer', transition: 'all .15s ease' }}>{t}</button>
            );
          })}
        </div>
        {error && <p role="alert" style={ADD_ERR}>{error}</p>}
        <button onClick={submit} disabled={locked} style={{ width: '100%', marginTop: 22, fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700,
          color: 'var(--fg-on-primary)', background: 'var(--son-500)', border: 'none', borderRadius: 'var(--r-pill)',
          padding: '13px 0', cursor: locked ? 'default' : 'pointer', opacity: locked ? 0.5 : 1, boxShadow: 'var(--shadow-rose)' }}>Thêm vào timeline</button>
      </div>
    </div>
  );
}

/* ── Bottom sheet: add task to prep tab ─────────────────────── */
function TlAddTaskSheet({ open, sent, locked, error, onClose, onAdd, phases }) {
  const dismiss = useDismiss(onClose, sent, open);
  const selectable = phases.filter((p) => p.status !== 'done');
  const defaultPhase = (selectable.find((p) => p.status === 'current') || selectable[0] || {}).id;
  const [text, setText] = useState('');
  const [phaseId, setPhaseId] = useState(defaultPhase);
  const [err, setErr] = useState(false);

  const submit = () => {
    if (locked) return;
    if (!text.trim()) { setErr(true); return; }
    onAdd({ text: text.trim(), phaseId });
  };

  const lbl = { fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, letterSpacing: '0.12em',
    textTransform: 'uppercase', color: 'var(--ink-500)', display: 'block', marginBottom: 7 };

  return (
    <div className="ov-fixed" style={{ position: 'absolute', inset: 0, zIndex: 300, pointerEvents: open ? 'all' : 'none' }}>
      <div onClick={dismiss} style={{ position: 'absolute', inset: 0, background: open ? 'rgba(43,36,32,0.38)' : 'transparent',
        opacity: open ? 1 : 0, transition: 'opacity .22s ease, background-color .22s ease' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, background: 'var(--paper)',
        borderRadius: '22px 22px 0 0', boxShadow: '0 -12px 40px rgba(80,50,40,0.18)',
        transform: open ? 'translateY(0)' : 'translateY(104%)', opacity: open ? 1 : 0,
        transition: 'transform .28s cubic-bezier(.2,.7,.3,1), opacity .28s ease',
        padding: '10px 18px 30px', ...SHEET_BOX }}>
        <div style={{ width: 36, height: 4, borderRadius: 999, background: 'var(--line-300)', margin: '0 auto 14px' }} />
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 600, color: 'var(--ink-900)', flex: 1 }}>Thêm việc</div>
          <button onClick={dismiss} disabled={sent} style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--line-100)',
            border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="x" size={15} color="var(--ink-500)" sw={2.2} />
          </button>
        </div>
        <label style={lbl}>Tên việc</label>
        <input value={text}
          onChange={(e) => { setText(e.target.value); if (err) setErr(false); }}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder="VD: Chốt số bàn với nhà hàng"
          style={{ width: '100%', fontFamily: 'var(--font-body)', fontSize: 16, color: 'var(--ink-900)',
            background: 'var(--card)', borderRadius: 'var(--r-md)', padding: '11px 14px', outline: 'none', boxSizing: 'border-box',
            border: `1px solid ${err ? 'var(--danger-500)' : 'var(--line-200)'}` }} />
        {err && <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--danger-500)', marginTop: 5 }}>Nhập tên việc trước nhé</div>}
        {!text && !err && (
          <button onClick={() => setText('Chốt số bàn với nhà hàng')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 8, cursor: 'pointer',
              fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--kim-700)',
              background: 'var(--kim-50)', border: '1px solid var(--kim-200)', borderRadius: 'var(--r-pill)', padding: '6px 12px' }}>
            Mẫu nhanh: Chốt số bàn với nhà hàng
          </button>
        )}
        <label style={{ ...lbl, marginTop: 18 }}>Giai đoạn</label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {selectable.map((p) => {
            const on = phaseId === p.id;
            const isCurrent = p.status === 'current';
            return (
              <button key={p.id} onClick={() => setPhaseId(p.id)} style={{ display: 'flex', alignItems: 'center', gap: 10,
                padding: '11px 14px', textAlign: 'left', cursor: 'pointer', transition: 'all .15s ease',
                background: on ? 'var(--son-50)' : 'var(--card)',
                border: `1.5px solid ${on ? 'var(--son-400)' : 'var(--line-200)'}`, borderRadius: 'var(--r-md)' }}>
                <span style={{ width: 14, height: 14, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box',
                  background: on ? 'var(--son-500)' : 'var(--card)',
                  border: `2px solid ${on ? 'var(--son-500)' : 'var(--line-300)'}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {on && <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#fff' }} />}
                </span>
                <span style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: on ? 700 : 500,
                  color: on ? 'var(--son-700)' : 'var(--ink-700)' }}>{p.label}</span>
                {isCurrent && (
                  <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--son-600)',
                    background: 'var(--son-50)', border: '1px solid var(--son-200)', borderRadius: 999, padding: '2px 8px' }}>Đang làm</span>
                )}
              </button>
            );
          })}
        </div>
        {error && <p role="alert" style={ADD_ERR}>{error}</p>}
        <button onClick={submit} disabled={locked} style={{ width: '100%', marginTop: 22, fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700,
          color: 'var(--fg-on-primary)', background: 'var(--son-500)', border: 'none', borderRadius: 'var(--r-pill)',
          padding: '13px 0', cursor: locked ? 'default' : 'pointer', opacity: locked ? 0.5 : 1, boxShadow: 'var(--shadow-rose)' }}>Thêm vào kế hoạch</button>
      </div>
    </div>
  );
}

const phaseNote = (ph, s, doneN) => (ph.status === 'done' ? (ph.tasks.length >= 1 && doneN === ph.tasks.length ? 'Đã xong' : 'Đã qua') : s.note);

function TlPrepTab({ phases, onToggle, onEdit, onAdd }) {
  const currentPhase = phases.find((p) => p.status === 'current');
  const pendingCount = currentPhase ? currentPhase.tasks.filter((t) => !t.done).length : 0;
  return (
    <div style={{ padding: '4px 0 24px' }}>
      {pendingCount > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 0', borderBottom: '1px solid var(--line-100)' }}>
          <Avatar size={26} />
          <span style={{ fontFamily: 'var(--font-body)', fontSize: 16, color: 'var(--ink-700)', flex: 1, lineHeight: 1.45 }}>
            <b style={{ color: 'var(--kim-700)' }}>{pendingCount} việc</b> trong giai đoạn hiện tại.
          </span>
        </div>
      )}
      {phases.map((ph) => {
        const s = PH_LABEL[ph.status] || PH_LABEL.upcoming;
        const doneN = ph.tasks.filter((t) => t.done).length;
        return (
          <div key={ph.id}>
            <SectionHeader label={ph.label} color={s.color}
              count={`${phaseNote(ph, s, doneN) ? phaseNote(ph, s, doneN) + ' · ' : ''}${doneN}/${ph.tasks.length}`} />
            {ph.tasks.map((t, ti) => (
              <EditableRow key={t.id} leading={<CheckIcon done={t.done} />}
                title={t.text} muted={t.done}
                titleStyle={{ textDecoration: t.done ? 'line-through' : 'none' }}
                onClick={() => onToggle(ph.id, t.id)}
                editLabel={`Sửa việc ${t.text}`} onEdit={() => onEdit(ph.id, t.id)}
                isLast={ti === ph.tasks.length - 1} />
            ))}
          </div>
        );
      })}
      <button onClick={onAdd} style={{ width: '100%', marginTop: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 600, color: 'var(--son-600)',
        background: 'transparent', border: '1.5px dashed var(--son-200)', borderRadius: 'var(--r-md)', padding: '11px 0', cursor: 'pointer' }}>
        <Icon name="plus" size={16} color="var(--son-600)" /> Thêm việc
      </button>
    </div>
  );
}

function TlAiSuggestions({ suggestions, locked, onAccept, onDismiss }) {
  if (!suggestions.length) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
      {suggestions.map((suggestion) => (
        <div key={suggestion.id} style={{ position: 'relative', borderRadius: 'var(--r-md)', background: 'var(--kim-50)',
          border: '1px solid var(--kim-200)', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, background: 'linear-gradient(var(--kim-400),var(--son-400))' }} />
          <div style={{ padding: '10px 12px 11px 14px' }}>
            <div style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}>
              <Icon name="sparkles" size={14} color="var(--kim-600)" />
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--kim-700)', marginBottom: 3 }}>Tơ Hồng AI gợi ý</div>
                <div style={{ fontFamily: 'var(--font-body)', fontSize: 13.5, fontWeight: 600, color: 'var(--ink-900)' }}>
                  {suggestion.time} · {suggestion.label}
                </div>
                <div style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--ink-900)', lineHeight: 1.45 }}>
                  {suggestion.reason}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 7, marginTop: 9, marginLeft: 21 }}>
              <button onClick={() => onDismiss(suggestion.id)} style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--ink-500)',
                background: 'var(--card)', border: '1px solid var(--line-300)', borderRadius: 'var(--r-pill)', padding: '6px 12px', cursor: 'pointer' }}>Bỏ qua</button>
              <button onClick={() => onAccept(suggestion)} disabled={locked} style={{ opacity: locked ? 0.5 : 1, fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--fg-on-primary)',
                background: 'var(--son-500)', border: 'none', borderRadius: 'var(--r-pill)', padding: '6px 14px', cursor: 'pointer' }}>Thêm vào lịch</button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function TlDayTab({ rundown, suggestions, locked, onToggle, onEdit, onAdd, onAcceptSuggestion, onDismissSuggestion }) {
  const doneN = rundown.filter((r) => r.done).length;
  return (
    <div style={{ padding: '12px 0 24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <div style={{ flex: 1, height: 6, borderRadius: 999, background: 'var(--line-100)', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: (rundown.length ? (doneN / rundown.length) * 100 : 0) + '%', background: 'var(--sage-500)', transition: 'width .25s ease' }} />
        </div>
        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 500, color: 'var(--ink-400)', flexShrink: 0, fontVariantNumeric: 'lining-nums tabular-nums' }}>{doneN}/{rundown.length} mốc</span>
      </div>
      {rundown.map((r, i) => (
        <EditableRow key={r.id} leading={<CheckIcon done={r.done} />}
          title={r.name} muted={r.done}
          titleStyle={{ textDecoration: r.done ? 'line-through' : 'none' }}
          value={<Amount value={r.time} color={r.done ? 'var(--ink-400)' : 'var(--ink-900)'} />}
          sub={r.tag}
          onClick={() => onToggle(r.id)}
          editLabel={`Sửa mốc ${r.name}`} onEdit={() => onEdit(r.id)}
          isLast={i === rundown.length - 1} />
      ))}
      {rundown.length === 0 && (
        <div style={{ padding: '24px 16px', textAlign: 'center', border: '1px dashed var(--line-200)', borderRadius: 'var(--r-md)',
          fontFamily: 'var(--font-body)', fontSize: 16, lineHeight: 1.5, color: 'var(--ink-500)' }}>
          Chưa có mốc ngày cưới. Thêm mốc đầu tiên để Tơ Hồng có dữ liệu phân tích.
        </div>
      )}
      <TlAiSuggestions suggestions={suggestions} locked={locked} onAccept={onAcceptSuggestion} onDismiss={onDismissSuggestion} />
      <button onClick={onAdd} style={{ width: '100%', marginTop: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 600, color: 'var(--son-600)',
        background: 'transparent', border: '1.5px dashed var(--son-200)', borderRadius: 'var(--r-md)', padding: '11px 0', cursor: 'pointer' }}>
        <Icon name="plus" size={16} color="var(--son-600)" /> Thêm mốc
      </button>
    </div>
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

const findItem = (doc, at) => {
  if (!at) return null;
  const rows = at.list === 'run' ? doc.rundown : doc.phases.find((p) => p.id === at.phId)?.tasks;
  return rows?.find((r) => r.id === at.id) || null;
};
const nameOf = (list, item) => (list === 'run' ? item.name : item.text) || '';

// Sửa và xoá việc/mốc (T-320 H2–H4, H6). Danh sách chỉ đổi sau khi máy chủ nhận.
function usePlanEditing(store) {
  // box = hộp sửa đang mở; confirm = hộp hỏi lại. seq phân biệt từng lần mở: hộp đã đóng không nhận lỗi.
  const [box, setBox, boxRef] = useLiveState(null);
  const [confirm, setConfirm, confirmRef] = useLiveState(null);
  const seq = useRef(0);
  const item = findItem(store.doc, box);

  // Thứ tự hai lớp: hộp sửa trước, hộp hỏi lại sau (đóng cả hai cùng lúc thì lùi một lần).
  useHistoryLayer(!!item, () => { setBox(null); setConfirm(null); });
  useHistoryLayer(!!item && !!confirm, () => setConfirm(null));

  const open = (list, id, phId) => {
    const it = findItem(store.doc, { list, id, phId });
    if (!it) return;
    setConfirm(null);
    setBox({ list, id, phId, seq: ++seq.current, sent: false, error: '',
      draft: { name: nameOf(list, it), time: clockValue(it.time), tag: it.tag } });
  };
  const close = () => { setBox(null); setConfirm(null); };
  const closeAllFor = (sent) => {
    const same = (b) => b && b.list === sent.list && b.id === sent.id && b.phId === sent.phId;
    if (same(boxRef.current)) close();
  };

  const save = async () => {
    const sent = boxRef.current;
    const it = findItem(store.doc, sent);
    if (!it || store.isWriting()) return;
    const { list, id, phId, draft } = sent;
    const name = draft.name.trim();
    const patch = {};
    if (name !== nameOf(list, it).trim()) patch[list === 'run' ? 'name' : 'text'] = name;
    if (list === 'run') {
      if (draft.time !== clockValue(it.time)) patch.time = draft.time;
      if (draft.tag !== it.tag) patch.tag = draft.tag;
    }
    if (!Object.keys(patch).length) { close(); return; }
    setBox({ ...sent, sent: true, error: '' });
    if (await store.submit({ type: 'edit', list, id, phId, patch })) closeAllFor(sent);
    else if (boxRef.current?.seq === sent.seq) setBox({ ...boxRef.current, sent: false, error: SAVE_ERR });
    else store.notify(lateError('edit', list, nameOf(list, it)));
  };

  const askDelete = () => {
    if (!boxRef.current || store.isWriting()) return;
    setBox({ ...boxRef.current, error: '' });
    setConfirm({ seq: ++seq.current, sent: false, error: '' });
  };

  const remove = async () => {
    const asked = confirmRef.current;
    const sent = boxRef.current;
    const it = findItem(store.doc, sent);
    if (!asked || !it || store.isWriting()) return;
    const { list, id, phId } = sent;
    setConfirm({ ...asked, sent: true, error: '' });
    if (await store.submit({ type: 'delete', list, id, phId })) closeAllFor(sent);
    else if (confirmRef.current?.seq === asked.seq) setConfirm({ ...asked, sent: false, error: DELETE_ERR });
    else store.notify(lateError('delete', list, nameOf(list, it)));
  };

  const kind = box?.list === 'run' ? 'mốc' : 'việc';
  return {
    open,
    dialogs: item && (
      <>
        <PlanEditSheet key={box.seq} kind={kind} draft={box.draft} locked={store.writing} busy={box.sent} covered={!!confirm} error={box.error}
          onChange={(part) => setBox((b) => b && { ...b, draft: { ...b.draft, ...part } })}
          onSave={save} onDelete={askDelete} onClose={close} />
        {confirm && (
          <PlanDeleteDialog key={confirm.seq} kind={kind} name={nameOf(box.list, item)} locked={store.writing} busy={confirm.sent} error={confirm.error}
            onConfirm={remove} onClose={() => setConfirm(null)} />
        )}
      </>
    ),
  };
}

export function ScreenTimeline({ me = { status: 'ok' }, coupleId = null, weddingDate, refreshKey = 0, noticeDock = null, prepSignal = 0, onMenuOpen = () => {}, onOpenAI = () => {} }) {
  const [tab, setTab] = useState('prep');
  // Đi từ "Sắp tới" ở Trang chủ: luôn về thẻ "Chuẩn bị", kể cả khi đang để thẻ "Ngày cưới" (T-321).
  const [seenPrep, setSeenPrep] = useState(prepSignal);
  if (seenPrep !== prepSignal) { setSeenPrep(prepSignal); setTab('prep'); }
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  // Đang chờ = còn chờ /api/me, hoặc đã có coupleId mà timeline + summary chưa về (T-061).
  const waiting = !failed && me.status !== 'error' && (me.status === 'loading' || (!!coupleId && !loaded));
  const showSk = useShowAfter(waiting);
  const store = usePlanStore(coupleId, EMPTY_PLAN);
  const { rundown } = store.doc;
  const [suggestions, setSuggestions] = useState([]);
  const [wedding, setWedding] = useState({ date: null });
  // Hộp "Thêm việc" / "Thêm mốc" đang mở: { kind: 'task'|'run', seq, sent, error }.
  const [add, setAdd, addRef] = useLiveState(null);
  const addSeq = useRef(0);
  const openAdd = (kind) => setAdd({ kind, seq: ++addSeq.current, sent: false, error: '' });
  const closeAdd = () => setAdd(null);
  useHistoryLayer(add?.kind === 'run', closeAdd);
  useHistoryLayer(add?.kind === 'task', closeAdd);
  const editing = usePlanEditing(store);

  const lastTime = rundown.length ? (rundown[rundown.length - 1].time ?? '13:30') : '13:30';
  const suggestTime = (() => {
    const [h, m] = lastTime.split(':').map(Number);
    const t = Math.min(23 * 60 + 55, h * 60 + m + 30);
    return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
  })();

  // Load timeline data + AI suggestions on mount.
  // If the timeline has never been saved (updated_at === null) and we know the wedding date,
  // auto-generate the appropriate checklist template and save it.
  // `refreshKey` đổi (chat vừa thêm việc...) thì tải lại tại chỗ: giữ màn, hộp đang mở và dòng báo.
  const shownFor = useRef(null);
  useEffect(() => {
    if (!coupleId) return;
    let cancelled = false;
    const loadKey = `${coupleId}:${tries}`;
    const fresh = shownFor.current !== loadKey;
    if (fresh) { setFailed(false); setLoaded(false); }
    // Cả lượt tải xếp sau các lệnh ghi đang chờ, để bản đọc cũ không đè lần ghi vừa xong.
    store.exclusive(async () => {
      const [data, summary] = await Promise.all([api.getTimeline(coupleId), api.getSummary(coupleId)]);
      if (cancelled) return;
      shownFor.current = loadKey;
      setLoaded(true); // cùng lô cập nhật với kế hoạch/ngày cưới bên dưới (trước await đầu tiên)
      const date = summary?.profile?.wedding_date || null;
      setWedding({ date });
      const daysLeft = date ? daysUntilVN(date) : null; // theo lịch giờ VN

      if (!data?.updated_at && daysLeft != null) {
        // First load after onboarding — generate template from wedding date
        const { phases, rundown: initRundown } = buildTemplate(daysLeft);
        await store.seed({ phases, rundown: initRundown });
      } else {
        store.reset({ phases: data?.phases || EMPTY_PHASES, rundown: data?.rundown || [] });
        if (data?.rundown?.length) {
          // Gợi ý AI có thể chậm: không giữ hàng đợi ghi chờ nó.
          api.getTimelineSuggestions(coupleId)
            .then((result) => { if (!cancelled && result?.source === 'ai') setSuggestions(result.suggestions || []); })
            .catch(() => { if (!cancelled) setSuggestions([]); });
        }
      }
    }).catch(() => { if (!cancelled && fresh) setFailed(true); });
    return () => { cancelled = true; };
  }, [coupleId, tries, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Thẻ trong chat vừa ghi kế hoạch: đọc lại để lần ghi sau ở đây không đè mất.
  const [changedOutside, setChangedOutside] = useState(0);
  useEffect(() => {
    const onChanged = () => setChangedOutside((n) => n + 1);
    window.addEventListener(PLAN_CHANGED, onChanged);
    return () => window.removeEventListener(PLAN_CHANGED, onChanged);
  }, []);
  useEffect(() => {
    if (!coupleId || !changedOutside) return;
    store.exclusive(async () => {
      const data = await api.getTimeline(coupleId);
      if (data?.phases) store.reset({ phases: data.phases, rundown: data.rundown || [] });
    }).catch(() => {});
  }, [changedOutside]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ngày cưới hiệu lực: bản mới nhất App đang giữ (đổi ở Trang chủ), App chưa biết thì bản đã tải cùng kế hoạch.
  const effDate = weddingDate !== undefined ? weddingDate : (wedding.date ? String(wedding.date).split('T')[0] : null);
  const weddingLabel = dayMonth(effDate);
  const daysLeft = effDate ? daysUntilVN(effDate) : null;
  const phases = viewPhases(store.doc.phases, effDate); // trạng thái giai đoạn tính lúc hiển thị (H8)

  // Thêm việc/mốc: hộp còn mở tới khi máy chủ nhận; đã đóng mà lỗi thì báo trên màn.
  const submitAdd = async (op, name) => {
    const sent = addRef.current;
    if (!sent || store.isWriting()) return;
    setAdd({ ...sent, sent: true, error: '' });
    const ok = await store.submit(op);
    const stillOpen = addRef.current?.seq === sent.seq;
    if (ok) { if (stillOpen) closeAdd(); }
    else if (stillOpen) setAdd({ ...sent, sent: false, error: lateError('add', op.list, name) });
    else store.notify(lateError('add', op.list, name));
  };

  const addTask = ({ text, phaseId }) => submitAdd({ type: 'add', list: 'task', phId: phaseId, item: { id: 'pt' + Date.now(), text, done: false } }, text);
  const milestoneOp = ({ name, time, tag }) => ({ type: 'add', list: 'run', item: { id: 'r' + Date.now(), time, name, tag, done: false } });
  const addMilestone = (values) => submitAdd(milestoneOp(values), values.name);

  const acceptSuggestion = async (suggestion) => {
    if (store.isWriting()) return;
    const op = milestoneOp({ name: suggestion.label, time: suggestion.time, tag: suggestion.tag || 'Tiệc' });
    if (await store.submit(op)) setSuggestions((items) => items.filter((item) => item.id !== suggestion.id));
    else store.notify(lateError('add', 'run', suggestion.label));
  };

  const togglePrep = (phId, tId) => {
    const phase = phases.find((p) => p.id === phId);
    const task = phase?.tasks.find((t) => t.id === tId);
    if (!task) return;
    track('checklist_task_toggled', { journey: 'checklist', phase_id: phId, task_id: tId, done: !task.done, phase_status: phase.status });
    store.toggle({ list: 'task', phId, id: tId, name: task.text, patch: { done: !task.done } });
  };

  const toggleRun = (id) => {
    const item = rundown.find((r) => r.id === id);
    if (!item) return;
    track('rundown_item_toggled', { journey: 'checklist', item_id: id, done: !item.done, tag: item.tag });
    store.toggle({ list: 'run', id, name: item.name, patch: { done: !item.done } });
  };

  // Chừa cuối màn đúng bằng chiều cao khung dòng báo để cuộn được mọi thứ lên khỏi nó. Chỉ nới, không thu: thu lại sẽ làm danh sách nhảy.
  const [noticeRoom, setNoticeRoom] = useState(0);
  const growNoticeRoom = useCallback((h) => setNoticeRoom((room) => Math.max(room, h)), []);

  const allTasks = phases.flatMap((p) => p.tasks);
  const donePrep = allTasks.filter((t) => t.done).length;

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--paper)', position: 'relative' }}>
      {/* header */}
      <div style={{ position: 'sticky', top: 'var(--claim-h, 0px)', zIndex: 30, flexShrink: 0, background: 'rgba(252,248,243,0.96)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
        borderBottom: '1px solid var(--line-100)', padding: 'var(--header-pt) 16px 13px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <button onClick={onMenuOpen} aria-label="Mở menu" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', flexShrink: 0 }}>
            <Icon name="chevron-left" size={24} color="var(--ink-700)" />
          </button>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 600, color: 'var(--ink-900)', lineHeight: 1.1 }}>Kế hoạch</div>
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--ink-500)', marginTop: 1 }}>
              {loaded ? `${donePrep}/${allTasks.length} việc xong${daysLeft != null ? ` · còn ${daysLeft} ngày` : ''}` : '\u00a0'}
            </div>
          </div>
          {weddingLabel && <div style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'var(--son-50)', border: '1px solid var(--son-200)', borderRadius: 'var(--r-pill)', padding: '5px 11px' }}>
            <Icon name="calendar-heart" size={14} color="var(--son-500)" />
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--son-600)' }}>{weddingLabel}</span>
          </div>}
          <AIButton onOpen={onOpenAI} />
        </div>
        <div style={{ display: 'flex', background: 'var(--line-100)', borderRadius: 11, padding: 3, gap: 2 }}>
          {[['prep', 'Chuẩn bị'], ['day', weddingLabel ? `Ngày cưới ${weddingLabel}` : 'Ngày cưới']].map(([v, l]) => (
            <button key={v} onClick={() => setTab(v)} style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600,
              color: tab === v ? 'var(--ink-900)' : 'var(--ink-500)', background: tab === v ? 'var(--card)' : 'transparent',
              border: 'none', borderRadius: 8, padding: '7px 0', cursor: 'pointer',
              boxShadow: tab === v ? '0 1px 3px rgba(0,0,0,0.08)' : 'none', transition: 'all .15s ease' }}>{l}</button>
          ))}
        </div>
      </div>

      <div style={{ flex: '1 0 auto', padding: '0 16px' }}>
        {me.status === 'error' ? <LoadError what="kế hoạch" onRetry={me.retry} style={{ margin: '24px 0' }} />
        : failed ? <LoadError what="kế hoạch" onRetry={() => setTries((n) => n + 1)} style={{ margin: '24px 0' }} />
        : waiting ? (showSk
          ? <SkelRegion style={{ paddingTop: 16 }}><Bar h={55} r="var(--r-lg)" /><Bar h={35} mt={14} /><Bar h={61} mt={8} /><Bar h={61} mt={8} /><Bar h={61} mt={8} /><Bar h={61} mt={8} /></SkelRegion>
          : <SkelHold />)
        : tab === 'prep'
          ? <TlPrepTab phases={phases} onToggle={togglePrep} onEdit={(phId, id) => editing.open('task', id, phId)} onAdd={() => openAdd('task')} />
          : <TlDayTab
              rundown={rundown}
              suggestions={suggestions}
              locked={store.writing}
              onToggle={toggleRun}
              onEdit={(id) => editing.open('run', id)}
              onAdd={() => openAdd('run')}
              onAcceptSuggestion={acceptSuggestion}
              onDismissSuggestion={(id) => setSuggestions((items) => items.filter((item) => item.id !== id))}
            />}
      </div>

      {noticeRoom > 0 && <div aria-hidden="true" style={{ flexShrink: 0, height: noticeRoom }} />}
      <TlAddSheet key={`milestone-${add?.kind === 'run' ? add.seq : 'off'}`} open={add?.kind === 'run'} sent={!!add?.sent} locked={store.writing} error={add?.error}
        onClose={closeAdd} onAdd={addMilestone} suggestTime={suggestTime} />
      <TlAddTaskSheet key={`task-${add?.kind === 'task' ? add.seq : 'off'}`} open={add?.kind === 'task'} sent={!!add?.sent} locked={store.writing} error={add?.error}
        onClose={closeAdd} onAdd={addTask} phases={phases} />
      {editing.dialogs}
      {noticeDock && createPortal(<PlanNotices notices={store.notices} onDismiss={store.dismiss} onHeight={growNoticeRoom} />, noticeDock)}
    </div>
  );
}

export default ScreenTimeline;
