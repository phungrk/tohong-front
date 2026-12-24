/* Tơ Hồng — Onboarding
   Step 0 · Welcome
   Step 1 · Thông tin cặp đôi
   Step 2 · Kế hoạch đám cưới  (ngày + địa điểm + khách + ngân sách)
   Step 3a · Khám phá phong cách (grid)
   Step 3b · Kết quả */

import { useState, useEffect, useMemo, useRef } from 'react';
import { Icon } from '../ui/Icon.jsx';
import { ThreadMark } from '../ui/atoms.jsx';
import { todayVN, isPastDay } from '../coupleView.js';
import { parseGuests, GUESTS_ERROR } from '../guestCount.js';

/* ── constants ── */
const OB_QUICK_CITIES = ['TP.HCM', 'Hà Nội', 'Đà Nẵng'];
const OB_OTHER_CITIES = [
  'Hải Phòng','Cần Thơ','Huế','Nha Trang','Đà Lạt','Vũng Tàu',
  'Biên Hòa','Quy Nhơn','Hạ Long','Bắc Ninh','Hải Dương','Vinh',
  'Buôn Ma Thuột','Thái Nguyên','Nam Định','Phan Thiết','Mỹ Tho','Rạch Giá',
];
const OB_GUESTS  = [80, 120, 150, 200, 300, 500];
const OB_BUDGETS = [
  { label:'200 tr', val:200 }, { label:'300 tr', val:300 },
  { label:'500 tr', val:500 }, { label:'700 tr', val:700 },
  { label:'1 tỷ+', val:1000 },
];
const _OB_WED = (() => {
  const d = new Date(); d.setMonth(d.getMonth() + 9);
  return { d:d.getDate(), m:d.getMonth()+1, y:d.getFullYear() };
})();
export const OB_DEFAULTS = {
  userRole:'bride',
  brideName:'', groomName:'',
  weddingD:_OB_WED.d, weddingM:_OB_WED.m, weddingY:_OB_WED.y,
  city:'TP.HCM', guests:200, budget:500,
};

/* ── style quiz constants ── */
const PC_STYLES = {
  han:         { vi:'Phong cách Hàn',   desc:'Tone nhẹ, pastel, mơ màng' },
  luxury:      { vi:'Sang trọng',        desc:'Ballroom, đèn chùm, formal' },
  rustic:      { vi:'Mộc mạc',           desc:'Vintage, ngoại cảnh, lãng mạn' },
  natural:     { vi:'Tự nhiên',          desc:'Ánh sáng tự nhiên, sân vườn' },
  modern:      { vi:'Hiện đại tối giản', desc:'Clean, ít decor, tinh tế' },
  traditional: { vi:'Truyền thống',      desc:'Áo dài, nghi lễ, phong tục' },
};
// Tên gu trong câu (T-286): "Phong cách Hàn" đã có chữ "phong cách" nên bỏ tiền tố, giữ "Hàn" viết hoa; gu khác viết thường.
const pcShort = (k) => (k === 'han' ? 'Hàn' : (PC_STYLES[k]?.vi || '').toLowerCase());
const pcVenue = (k) => (k === 'han' ? 'phong cách Hàn' : (PC_STYLES[k]?.vi || '').toLowerCase());
// Ảnh nằm trong public/onboarding/gu/ (tải bằng scripts/fetch-onboarding-photos.mjs). w/h là kích thước gốc:
// ô ảnh giữ đúng tỷ lệ rộng-cao của ảnh gốc, không cắt.
const PC_GRID = [
  // 2 ảnh mỗi gu, mỗi ảnh chỉ gắn 1 gu (3 điểm) để 6 gu có độ phủ bằng nhau. Thứ tự xen kẽ gu.
  { id:'g1',  img:'/onboarding/gu/g1.jpg',  w:1200, h:800, label:'Cô dâu áo dài đỏ · cổng hoa',     tags:{ traditional:3 } },
  { id:'g2',  img:'/onboarding/gu/g2.jpg',  w:1200, h:800, label:'Studio tông Hàn, voan trùm',      tags:{ han:3 } },
  { id:'g3',  img:'/onboarding/gu/g3.jpg',  w:1200, h:800, label:'Dưới đèn chùm pha lê',            tags:{ luxury:3 } },
  { id:'g4',  img:'/onboarding/gu/g4.jpg',  w:1200, h:800, label:'Tường cổ rêu phong',              tags:{ rustic:3 } },
  { id:'g5',  img:'/onboarding/gu/g5.jpg',  w:1200, h:800, label:'Thuyền nhỏ trên hồ xanh',         tags:{ natural:3 } },
  { id:'g6',  img:'/onboarding/gu/g6.jpg',  w:1200, h:800, label:'Kiến trúc bê tông, hồ nước',      tags:{ modern:3 } },
  { id:'g7',  img:'/onboarding/gu/g7.jpg',  w:1200, h:800, label:'Áo dài đôi ngày rước dâu',        tags:{ traditional:3 } },
  { id:'g8',  img:'/onboarding/gu/g8.jpg',  w:1200, h:800, label:'Hoa trắng pastel, mơ màng',       tags:{ han:3 } },
  { id:'g9',  img:'/onboarding/gu/g9.jpg',  w:1200, h:800, label:'Váy xòe lộng lẫy, sân khấu lớn',  tags:{ luxury:3 } },
  { id:'g10', img:'/onboarding/gu/g10.jpg', w:1200, h:799, label:'Vách gỗ mộc',                     tags:{ rustic:3 } },
  { id:'g11', img:'/onboarding/gu/g11.jpg', w:1200, h:800, label:'Dưới tán cây xanh',               tags:{ natural:3 } },
  { id:'g12', img:'/onboarding/gu/g12.jpg', w:1200, h:800, label:'Đồi cát, khoảng trống tối giản',  tags:{ modern:3 } },
];
const PC_GRAD = {
  han:'linear-gradient(135deg,#F0C7C7,#F8E1DF)',
  luxury:'linear-gradient(135deg,#E6CF93,#F3E7C7)',
  rustic:'linear-gradient(135deg,#E5C9A8,#F1E2CD)',
  natural:'linear-gradient(135deg,#D5DEC2,#ECEFDF)',
  modern:'linear-gradient(135deg,#E7DECE,#FBF6EE)',
  traditional:'linear-gradient(135deg,#DC8593,#EBB0BA)',
};
function pcDominant(tags) { return Object.keys(tags).sort((a,b) => tags[b]-tags[a])[0]; }

/* ══════════════════════════════════════════
   ATOMS
═══════════════════════════════════════════ */
function obPill(on) {
  return {
    fontFamily:'var(--font-ui)', fontSize:13, fontWeight:on ? 700 : 500,
    color:on ? '#fff' : 'var(--ink-700)',
    background:on ? 'var(--son-500)' : 'var(--card)',
    border:`1.5px solid ${on ? 'var(--son-500)' : 'var(--line-200)'}`,
    borderRadius:'var(--r-pill)', padding:'8px 16px',
    cursor:'pointer', transition:'all .13s ease',
    boxShadow:on ? '0 2px 8px rgba(168,50,70,.3)' : 'none', whiteSpace:'nowrap',
  };
}

function OBPills({ opts, val, onPick, getVal=(o)=>o, getLabel=(o)=>String(o) }) {
  return (
    <div style={{ display:'flex', flexWrap:'wrap', gap:7 }}>
      {opts.map((o,i) => {
        const v = getVal(o);
        return <button key={i} type="button" onClick={() => onPick(v)} aria-pressed={val===v} style={obPill(val===v)}>{getLabel(o)}</button>;
      })}
    </div>
  );
}

(function() {
  if (document.getElementById('ob-kf')) return;
  const s = document.createElement('style'); s.id = 'ob-kf';
  s.textContent = '@keyframes obDrift{from{opacity:0}to{opacity:1}}';
  document.head.appendChild(s);
}());
const OB_WEEKDAYS = ['CN','T2','T3','T4','T5','T6','T7'];
const OB_MONTH_SHORT = ['Th1','Th2','Th3','Th4','Th5','Th6','Th7','Th8','Th9','Th10','Th11','Th12'];
const pad2 = n => String(n).padStart(2, '0');

function buildCalendar(vy, vm) {
  const startDow = new Date(vy, vm-1, 1).getDay();
  const daysCur = new Date(vy, vm, 0).getDate();
  const daysPrev = new Date(vy, vm-1, 0).getDate();
  const cells = [];
  for (let i = startDow - 1; i >= 0; i--) cells.push({ day: daysPrev - i, cur: false });
  for (let d = 1; d <= daysCur; d++) cells.push({ day: d, cur: true });
  let next = 1;
  while (cells.length % 7 !== 0) cells.push({ day: next++, cur: false });
  while (cells.length < 42) cells.push({ day: next++, cur: false });
  return cells;
}

export function OBCalendar({ initD, initM, initY, onCancel, onConfirm }) {
  // T-319: "hôm nay" theo giờ Việt Nam; lịch không lùi trước tháng hiện tại, ngày đã qua không chọn được.
  const today = todayVN();
  const minKey = today.y * 12 + today.m;
  const initPast = isPastDay(initY, initM, initD);
  const [vm, setVm] = useState(initPast ? today.m : initM);
  const [vy, setVy] = useState(initPast ? today.y : initY);
  const [sel, setSel] = useState(initPast ? null : { d: initD, m: initM, y: initY });

  const lastY = Math.max(today.y + 5, initPast ? 0 : initY);
  const years = Array.from({ length: lastY - today.y + 1 }, (_, i) => today.y + i);
  const beforeMin = (y, m) => y * 12 + m < minKey;
  const view = (y, m) => { // mọi lối đổi tháng/năm đi qua đây: kẹp về tháng hiện tại
    const past = beforeMin(y, m);
    setVy(past ? today.y : y); setVm(past ? today.m : m);
  };
  const stepMonth = dir => {
    let m = vm + dir, y = vy;
    if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
    view(y, m);
  };
  const offPrevM = beforeMin(vy, vm - 1), offNextM = vm === 12 && vy >= lastY;
  const offPrevY = beforeMin(vy - 1, vm), offNextY = vy >= lastY;
  const canPick = !!sel && !isPastDay(sel.y, sel.m, sel.d);
  const navStyle = (off, fixed) => ({ width:44, height:44, flexShrink:fixed?0:1, display:'flex', alignItems:'center', justifyContent:'center',
    background:'transparent', border:'none', cursor:off?'default':'pointer', borderRadius:8, opacity:off?0.3:1 });
  const cells = buildCalendar(vy, vm);
  const isToday = d => d===today.d && vm===today.m && vy===today.y;
  const isSel = d => !!sel && d===sel.d && vm===sel.m && vy===sel.y;

  const chev = dir => (
    <button onClick={() => stepMonth(dir)} disabled={dir<0?offPrevM:offNextM} aria-label={dir<0?'Tháng trước':'Tháng sau'} style={navStyle(dir<0?offPrevM:offNextM, true)}>
      <Icon name={dir<0?'chevron-left':'chevron-right'} size={18} color="var(--ink-500)" sw={2.2}/>
    </button>
  );
  const drumSel = (value, onChange, opts) => (
    <div style={{ position:'relative', display:'inline-flex' }}>
      <select value={value} onChange={e => onChange(Number(e.target.value))} style={{
        appearance:'none', WebkitAppearance:'none', MozAppearance:'none',
        fontFamily:'var(--font-ui)', fontSize:16, fontWeight:700, color:'var(--ink-900)',
        background:'var(--card)', border:'1.5px solid var(--line-200)', borderRadius:'var(--r-md)',
        padding:'7px 30px 7px 13px', cursor:'pointer', outline:'none',
        backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='%23A08070' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`,
        backgroundRepeat:'no-repeat', backgroundPosition:'right 9px center' }}>
        {opts.map(o => <option key={o.v} value={o.v} disabled={o.off}>{o.label}</option>)}
      </select>
    </div>
  );

  return (
    <div onClick={e => e.stopPropagation()} style={{ width:'100%', maxWidth:340, background:'var(--paper)',
      borderRadius:'var(--r-xl, 20px)', overflow:'hidden', boxShadow:'0 18px 50px rgba(80,40,30,.28)',
      border:'1px solid var(--line-100)' }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:6, padding:'14px 12px 10px' }}>
        <div style={{ display:'flex', alignItems:'center', gap:2 }}>
          {chev(-1)}
          {drumSel(vm, m => view(vy, m), OB_MONTH_SHORT.map((l,i) => ({ v:i+1, label:l, off:beforeMin(vy, i+1) })))}
          {chev(1)}
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:2 }}>
          <button onClick={() => view(vy-1, vm)} disabled={offPrevY} aria-label="Năm trước" style={navStyle(offPrevY)}>
            <Icon name="chevron-left" size={18} color="var(--ink-500)" sw={2.2}/>
          </button>
          {drumSel(vy, y => view(y, vm), years.map(y => ({ v:y, label:String(y) })))}
          <button onClick={() => view(vy+1, vm)} disabled={offNextY} aria-label="Năm sau" style={navStyle(offNextY)}>
            <Icon name="chevron-right" size={18} color="var(--ink-500)" sw={2.2}/>
          </button>
        </div>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(7,1fr)', padding:'0 10px 4px' }}>
        {OB_WEEKDAYS.map((w,i) => (
          <div key={i} style={{ textAlign:'center', fontFamily:'var(--font-ui)', fontSize:12, fontWeight:700,
            color: i===0?'var(--son-500)':'var(--ink-400)', padding:'4px 0' }}>{w}</div>
        ))}
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(7,1fr)', gap:2, padding:'0 10px 8px' }}>
        {cells.map((c,i) => {
          const on = c.cur && isSel(c.day);
          const tdy = c.cur && isToday(c.day);
          const past = c.cur && isPastDay(vy, vm, c.day);
          const pickable = c.cur && !past;
          return (
            <button key={i} disabled={!pickable}
              onClick={() => pickable && !isPastDay(vy, vm, c.day) && setSel({ d:c.day, m:vm, y:vy })}
              aria-label={c.cur ? `${c.day} tháng ${vm} năm ${vy}` : undefined}
              aria-pressed={on}
              style={{ height:44, display:'flex', alignItems:'center', justifyContent:'center',
                background:'transparent', border:'none', cursor:pickable?'pointer':'default', padding:0 }}>
              <span style={{ width:32, height:32, display:'flex', alignItems:'center', justifyContent:'center',
                borderRadius:'50%', fontFamily:'var(--font-ui)', fontSize:14,
                fontWeight: on?700:(tdy?700:500),
                color: on ? '#fff' : (!c.cur ? 'var(--ink-200)' : (tdy ? 'var(--son-600)' : (past ? 'var(--ink-300)' : 'var(--ink-900)'))),
                opacity: past ? 0.4 : 1,
                background: on ? 'var(--son-500)' : 'transparent',
                border: (tdy && !on) ? '1.5px solid var(--son-400)' : '1.5px solid transparent',
                boxShadow: on ? '0 2px 8px rgba(168,50,70,.3)' : 'none', transition:'all .1s ease' }}>
                {c.day}
              </span>
            </button>
          );
        })}
      </div>
      <div style={{ display:'flex', justifyContent:'flex-end', gap:6, padding:'8px 14px 14px',
        borderTop:'1px solid var(--line-100)' }}>
        <button onClick={onCancel} style={{ fontFamily:'var(--font-ui)', fontSize:13.5, fontWeight:600,
          color:'var(--ink-500)', background:'transparent', border:'none', cursor:'pointer', padding:'13px 16px', minHeight:44, borderRadius:'var(--r-pill)' }}>
          Huỷ
        </button>
        <button disabled={!canPick} onClick={() => sel && !isPastDay(sel.y, sel.m, sel.d) && onConfirm(sel.d, sel.m, sel.y)} style={{ fontFamily:'var(--font-ui)', fontSize:13.5, fontWeight:700,
          color:canPick?'#fff':'var(--ink-400)', background:canPick?'var(--son-500)':'var(--line-200)', border:'none', cursor:canPick?'pointer':'not-allowed', padding:'13px 20px', minHeight:44,
          borderRadius:'var(--r-pill)', boxShadow:canPick?'0 2px 10px rgba(168,50,70,.3)':'none' }}>
          Chọn
        </button>
      </div>
    </div>
  );
}

function OBDatePicker({ weddingD, weddingM, weddingY, set }) {
  const [open, setOpen] = useState(false);
  const hasVal = weddingD && weddingM && weddingY;
  const label = hasVal ? `${pad2(weddingD)}/${pad2(weddingM)}/${weddingY}` : 'dd/mm/yyyy';
  return (
    <>
      <button onClick={() => setOpen(true)} style={{ width:'100%', display:'flex', alignItems:'center',
        justifyContent:'space-between', gap:10, fontFamily:'var(--font-body)', fontSize:16,
        color: hasVal ? 'var(--ink-900)' : 'var(--ink-400)', background:'var(--card)',
        border:'1.5px solid var(--line-200)', borderRadius:'var(--r-md)', padding:'12px 14px',
        cursor:'pointer', outline:'none', boxSizing:'border-box', textAlign:'left' }}>
        <span style={{ fontVariantNumeric:'tabular-nums', letterSpacing:'.02em', fontWeight:hasVal?600:400 }}>{label}</span>
        <span style={{ width:30, height:30, borderRadius:'50%', flexShrink:0, background:'var(--son-50)',
          display:'flex', alignItems:'center', justifyContent:'center' }}>
          <Icon name="calendar" size={16} color="var(--son-500)" sw={2}/>
        </span>
      </button>
      {open && (
        <div onClick={() => setOpen(false)} style={{ position:'absolute', inset:0, zIndex:80,
          display:'flex', alignItems:'center', justifyContent:'center', padding:'0 18px',
          background:'rgba(43,36,32,.4)', animation:'obDrift .18s ease both' }}>
          <OBCalendar
            initD={weddingD || _OB_WED.d} initM={weddingM || _OB_WED.m} initY={weddingY || _OB_WED.y}
            onCancel={() => setOpen(false)}
            onConfirm={(d,m,y) => { set('weddingD',d); set('weddingM',m); set('weddingY',y); setOpen(false); }}/>
        </div>
      )}
    </>
  );
}

function OBCityPicker({ city, set }) {
  const isOther = !OB_QUICK_CITIES.includes(city);
  return (
    <div style={{ display:'flex', flexWrap:'wrap', gap:7, alignItems:'center' }}>
      {OB_QUICK_CITIES.map((c,i) => (
        <button key={i} onClick={() => set('city',c)} style={obPill(city===c)}>{c}</button>
      ))}
      <div style={{ position:'relative', display:'inline-flex' }}>
        <select value={isOther?city:''} onChange={e => set('city',e.target.value)}
          style={{
            appearance:'none', WebkitAppearance:'none', MozAppearance:'none',
            fontFamily:'var(--font-ui)', fontSize:13, fontWeight:isOther?700:500,
            color:isOther?'#fff':'var(--ink-500)',
            background:isOther?'var(--son-500)':'var(--card)',
            border:`1.5px solid ${isOther?'var(--son-500)':'var(--line-200)'}`,
            borderRadius:'var(--r-pill)', padding:'8px 34px 8px 16px',
            cursor:'pointer', outline:'none', transition:'all .13s ease',
            boxShadow:isOther?'0 2px 8px rgba(168,50,70,.3)':'none',
          }}>
          <option value="" disabled>Tỉnh / TP khác…</option>
          {OB_OTHER_CITIES.map((c,i) => <option key={i} value={c}>{c}</option>)}
        </select>
        <span style={{ position:'absolute', right:11, top:'50%', transform:'translateY(-50%)',
          pointerEvents:'none', display:'flex' }}>
          <Icon name="chevron-down" size={14} color={isOther?'#fff':'var(--ink-400)'} sw={2.2}/>
        </span>
      </div>
    </div>
  );
}

function OBSection({ label, icon, children }) {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:9 }}>
      <div style={{ display:'flex', alignItems:'center', gap:6, fontFamily:'var(--font-ui)', fontSize:12, fontWeight:700,
        letterSpacing:'0.11em', textTransform:'uppercase', color:'var(--ink-400)' }}>
        {icon && <Icon name={icon} size={13} color="var(--son-500)" sw={2}/>}
        {label}
      </div>
      {children}
    </div>
  );
}

function OBPerson({ icon, label, name, onName, namePh }) {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:11 }}>
      <div style={{ display:'flex', alignItems:'center', gap:9 }}>
        <span style={{ width:28, height:28, borderRadius:'50%', flexShrink:0,
          background:'var(--son-50)', border:'1px solid var(--son-100)',
          display:'flex', alignItems:'center', justifyContent:'center' }}>
          <Icon name={icon} size={14} color="var(--son-500)" sw={2}/>
        </span>
        <span style={{ fontFamily:'var(--font-ui)', fontSize:13.5, fontWeight:700, color:'var(--ink-900)' }}>
          {label}
        </span>
      </div>
      <input value={name} onChange={e => onName(e.target.value)} placeholder={namePh} autoComplete="off"
        style={{ width:'100%', fontFamily:'var(--font-body)', fontSize:16, color:'var(--ink-900)',
          background:'var(--card)', border:'1.5px solid var(--line-200)',
          borderRadius:'var(--r-md)', padding:'10px 14px', outline:'none', boxSizing:'border-box' }}/>
    </div>
  );
}

function OBRoleSelector({ role, onPick }) {
  const opts = [
    { val:'bride', icon:'flower',     label:'Cô dâu' },
    { val:'groom', icon:'user-round', label:'Chú rể' },
  ];
  return (
    <OBSection label="Bạn là...">
      <div style={{ display:'flex', gap:10 }}>
        {opts.map(o => {
          const on = role===o.val;
          return (
            <button key={o.val} onClick={() => onPick(o.val)} style={{
              flex:1, display:'flex', alignItems:'center', justifyContent:'center', gap:8,
              fontFamily:'var(--font-ui)', fontSize:14, fontWeight:on?700:500,
              color:on?'#fff':'var(--ink-700)',
              background:on?'var(--son-500)':'var(--card)',
              border:`1.5px solid ${on?'var(--son-500)':'var(--line-200)'}`,
              borderRadius:'var(--r-md)', padding:'11px 0',
              cursor:'pointer', transition:'all .13s ease',
              boxShadow:on?'0 2px 10px rgba(168,50,70,.28)':'none',
            }}>
              <Icon name={o.icon} size={15} color={on?'#fff':'var(--ink-500)'} sw={2}/>{o.label}
            </button>
          );
        })}
      </div>
    </OBSection>
  );
}

function OBProgress({ step }) {
  const active = step==='grid'||step==='result' ? 3 : step;
  return (
    <div style={{ display:'flex', gap:6, alignItems:'center', justifyContent:'center', padding:'2px 0 8px' }}>
      {[1,2,3].map(s => (
        <span key={s} style={{
          width:active===s ? 22 : 7, height:7, borderRadius:999,
          background:active>=s ? 'var(--son-500)' : 'var(--line-200)',
          transition:'all .25s ease' }}/>
      ))}
    </div>
  );
}

const BackChevron = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none"
    stroke="var(--ink-600)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="15 18 9 12 15 6"/>
  </svg>
);

/* ══════════════════════════════════════════
   STEP 0 · Welcome
═══════════════════════════════════════════ */
function OBWelcome({ onStart }) {
  return (
    <div style={{ height:'100%', display:'flex', flexDirection:'column', background:'var(--paper)',
      padding:'0 26px', justifyContent:'center', textAlign:'center' }}>
      <div>
        <div style={{ width:64, height:64, borderRadius:'50%', margin:'0 auto 20px',
          background:'var(--son-50)', border:'1px solid var(--son-100)',
          display:'flex', alignItems:'center', justifyContent:'center' }}>
          <Icon name="heart-handshake" size={28} color="var(--son-500)" sw={1.7}/>
        </div>
        <div style={{ fontFamily:'var(--font-ui)', fontSize:12, fontWeight:700, letterSpacing:'.14em',
          textTransform:'uppercase', color:'var(--kim-500)' }}>Chào mừng đến với Tơ Hồng</div>
        <div style={{ fontFamily:'var(--font-display)', fontSize:28, fontWeight:600, color:'var(--ink-900)',
          lineHeight:1.18, margin:'10px 0 12px' }}>
          Cùng bắt đầu<br/>kế hoạch đám cưới
        </div>
        <div style={{ fontFamily:'var(--font-body)', fontSize:16, lineHeight:1.6, color:'var(--ink-500)' }}>
          Mình hỏi vài câu ngắn để hiểu đám cưới của hai bạn — rồi gợi ý vendor thật sự hợp. Chỉ khoảng 2 phút.
        </div>
        <div style={{ margin:'26px 0 0' }}>
          <button onClick={onStart} style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'center', gap:9,
            fontFamily:'var(--font-ui)', fontSize:16, fontWeight:700, color:'#fff', background:'var(--son-500)',
            border:'none', borderRadius:'var(--r-pill)', padding:'14px 0', cursor:'pointer',
            boxShadow:'0 4px 18px rgba(168,50,70,.35)' }}>
            Bắt đầu
            <Icon name="arrow-right" size={17} color="#fff" sw={2.2}/>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════
   STEP 1 · Couple info
═══════════════════════════════════════════ */
function OBStep1({ data, set, onNext }) {
  const ready = data.brideName.trim() && data.groomName.trim();
  return (
    <>
      <div style={{ flexShrink:0, padding:'2px 20px 14px' }}>
        <div style={{ fontFamily:'var(--font-ui)', fontSize:12, fontWeight:700,
          letterSpacing:'0.13em', textTransform:'uppercase', color:'var(--ink-400)', marginBottom:4 }}>
          BƯỚC 1 / 3
        </div>
        <div style={{ fontFamily:'var(--font-display)', fontSize:22, fontWeight:600, color:'var(--ink-900)', lineHeight:1.15,
          display:'flex', alignItems:'center', gap:9 }}>
          <Icon name="heart-handshake" size={22} color="var(--son-500)" sw={1.9}/>
          Thông tin cặp đôi
        </div>
      </div>
      <div style={{ height:1, background:'var(--line-100)', flexShrink:0 }}/>

      <div style={{ flex:1, overflowY:'auto', padding:'18px 16px', display:'flex', flexDirection:'column', gap:18 }}>
        <OBRoleSelector role={data.userRole} onPick={v => set('userRole',v)}/>
        <div style={{ height:1, background:'var(--line-100)' }}/>
        <OBPerson icon="flower" label="Cô dâu"
          name={data.brideName} onName={v => set('brideName',v)} namePh="Tên cô dâu"/>
        <div style={{ height:1, background:'var(--line-100)' }}/>
        <OBPerson icon="user-round" label="Chú rể"
          name={data.groomName} onName={v => set('groomName',v)} namePh="Tên chú rể"/>
      </div>

      <div style={{ flexShrink:0, borderTop:'1px solid var(--line-100)', padding:'12px 20px 20px' }}>
        {!ready && (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:6, marginBottom:9 }}>
            <Icon name="info" size={12} color="var(--ink-400)"/>
            <span style={{ fontFamily:'var(--font-ui)', fontSize:12, color:'var(--ink-400)' }}>
              Điền tên cô dâu &amp; chú rể để tiếp tục
            </span>
          </div>
        )}
        <button onClick={() => ready && onNext()} disabled={!ready}
          style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'center', gap:8,
            fontFamily:'var(--font-ui)', fontSize:16, fontWeight:700,
            color:ready?'#fff':'var(--ink-400)',
            background:ready?'var(--son-500)':'var(--line-200)',
            border:'none', borderRadius:'var(--r-pill)', padding:'14px 0',
            cursor:ready?'pointer':'not-allowed',
            boxShadow:ready?'0 4px 18px rgba(168,50,70,.35)':'none',
            transition:'all .18s ease' }}>
          Tiếp theo
          <Icon name="arrow-right" size={17} color={ready?'#fff':'var(--ink-400)'} sw={2.2}/>
        </button>
      </div>
    </>
  );
}

/* ══════════════════════════════════════════
   STEP 2 · Wedding plan
═══════════════════════════════════════════ */
function OBStep2({ data, set, guestText, onGuestText, onBack, onNext }) {
  const datePast = isPastDay(data.weddingY, data.weddingM, data.weddingD);
  const guests = parseGuests(guestText);
  const ready = !datePast && guests !== null;
  const warn = { fontFamily:'var(--font-ui)', fontSize:13, color:'var(--son-600)', marginTop:8, lineHeight:1.5 };
  return (
    <>
      <div style={{ flexShrink:0, padding:'0 20px 14px', display:'flex', alignItems:'flex-end', gap:2 }}>
        <button onClick={onBack}
          style={{ background:'transparent', border:'none', padding:'0 4px 5px 0',
            cursor:'pointer', display:'flex', alignSelf:'flex-end' }}>
          <BackChevron/>
        </button>
        <div>
          <div style={{ fontFamily:'var(--font-ui)', fontSize:12, fontWeight:700,
            letterSpacing:'0.13em', textTransform:'uppercase', color:'var(--ink-400)', marginBottom:4 }}>
            BƯỚC 2 / 3
          </div>
          <div style={{ fontFamily:'var(--font-display)', fontSize:22, fontWeight:600, color:'var(--ink-900)', lineHeight:1.15,
            display:'flex', alignItems:'center', gap:9 }}>
            <Icon name="calendar-heart" size={22} color="var(--son-500)" sw={1.9}/>
            Kế hoạch đám cưới
          </div>
        </div>
      </div>
      <div style={{ height:1, background:'var(--line-100)', flexShrink:0 }}/>

      <div style={{ flex:1, overflowY:'auto', padding:'16px 16px', display:'flex', flexDirection:'column', gap:18 }}>
        <OBSection label="Ngày cưới dự kiến" icon="calendar-heart">
          <OBDatePicker weddingD={data.weddingD} weddingM={data.weddingM} weddingY={data.weddingY} set={set}/>
          {datePast && <div role="alert" style={warn}>Ngày cưới đã qua. Chọn ngày từ hôm nay trở đi.</div>}
        </OBSection>
        <OBSection label="Tổ chức tại" icon="map-pin">
          <OBCityPicker city={data.city} set={set}/>
        </OBSection>
        <OBSection label="Ngân sách" icon="wallet">
          <OBPills opts={OB_BUDGETS} val={data.budget} onPick={v => set('budget',v)}
            getVal={o => o.val} getLabel={o => o.label}/>
        </OBSection>
        <OBSection label="Số khách dự kiến" icon="users-round">
          <input type="text" inputMode="numeric" aria-label="Số khách dự kiến" aria-invalid={guests === null}
            value={guestText} onChange={e => onGuestText(e.target.value)}
            style={{ width:'100%', boxSizing:'border-box', marginBottom:9, fontFamily:'var(--font-body)', fontSize:16, fontWeight:600,
              color:'var(--ink-900)', background:'var(--card)', border:'1.5px solid var(--line-200)', borderRadius:'var(--r-md)', padding:'12px 14px' }}/>
          <OBPills opts={OB_GUESTS} val={guests} onPick={v => onGuestText(String(v))}/>
          {guests === null && <div role="alert" style={warn}>{GUESTS_ERROR}</div>}
        </OBSection>
      </div>

      <div style={{ flexShrink:0, borderTop:'1px solid var(--line-100)', padding:'12px 20px 20px',
        display:'flex', flexDirection:'column', gap:8 }}>
        <button onClick={() => ready && onNext()} disabled={!ready}
          style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'center', gap:8,
            fontFamily:'var(--font-ui)', fontSize:16, fontWeight:700,
            color:ready?'#fff':'var(--ink-400)', background:ready?'var(--son-500)':'var(--line-200)',
            border:'none', borderRadius:'var(--r-pill)', padding:'14px 0', cursor:ready?'pointer':'not-allowed',
            boxShadow:ready?'0 4px 18px rgba(168,50,70,.35)':'none' }}>
          Tiếp theo
          <Icon name="arrow-right" size={17} color={ready?'#fff':'var(--ink-400)'} sw={2.2}/>
        </button>
        <button onClick={onBack}
          style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'center', gap:5,
            fontFamily:'var(--font-ui)', fontSize:13, fontWeight:600, color:'var(--ink-400)',
            background:'transparent', border:'none', padding:'3px 0', cursor:'pointer' }}>
          <BackChevron/>
          Quay lại bước 1
        </button>
      </div>
    </>
  );
}

/* ══════════════════════════════════════════
   STEP 3a · Photo grid
═══════════════════════════════════════════ */
function PCPhoto({ item, selected, onClick }) {
  return (
    <button onClick={onClick} style={{
      position:'relative', width:'100%', aspectRatio:`${item.w} / ${item.h}`, borderRadius:12,
      border:selected?'2.5px solid var(--son-500)':'1px solid var(--line-200)',
      background:PC_GRAD[pcDominant(item.tags)], padding:0, cursor:'pointer',
      overflow:'hidden', boxShadow:selected?'0 2px 10px rgba(168,50,70,.28)':'none',
      transition:'all .15s ease', transform:selected?'translateY(-1px)':'none',
      display:'flex', flexDirection:'column', justifyContent:'flex-end', textAlign:'left' }}>
      <img src={item.img} alt="" style={{ position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', borderRadius:'inherit' }}
        onError={e => { e.currentTarget.style.display='none'; }}/>
      <div style={{ position:'absolute', inset:0, background:'linear-gradient(180deg,rgba(43,36,32,0) 40%,rgba(43,36,32,.45) 100%)' }}/>
      <div style={{ position:'relative', padding:'0 9px 8px' }}>
        <div style={{ fontFamily:'var(--font-display)', fontStyle:'italic', fontWeight:500, fontSize:12,
          lineHeight:1.2, color:'#FFF7F0', textShadow:'0 1px 4px rgba(43,36,32,.4)' }}>{item.label}</div>
      </div>
      <div style={{ position:'absolute', top:7, right:7, width:26, height:26, borderRadius:'50%',
        background:selected?'var(--son-500)':'rgba(255,253,251,.85)', backdropFilter:'blur(4px)',
        display:'flex', alignItems:'center', justifyContent:'center',
        boxShadow:'0 1px 5px rgba(80,50,40,.18)' }}>
        <Icon name="heart" size={13} color={selected?'#fff':'var(--son-500)'} sw={2}/>
      </div>
    </button>
  );
}

function OBStep3Grid({ likes, toggle, onBack, onNext, onSkip }) {
  const n = likes.size, ready = n>=4;
  return (
    <>
      <div style={{ flexShrink:0, padding:'0 20px 12px', display:'flex', alignItems:'flex-end', gap:2 }}>
        <button onClick={onBack}
          style={{ background:'transparent', border:'none', padding:'0 4px 5px 0',
            cursor:'pointer', display:'flex', alignSelf:'flex-end' }}>
          <BackChevron/>
        </button>
        <div>
          <div style={{ fontFamily:'var(--font-ui)', fontSize:12, fontWeight:700,
            letterSpacing:'0.13em', textTransform:'uppercase', color:'var(--kim-500)', marginBottom:4 }}>
            BƯỚC 3 / 3 · Phong cách
          </div>
          <div style={{ fontFamily:'var(--font-display)', fontSize:21, fontWeight:600, color:'var(--ink-900)', lineHeight:1.15,
            display:'flex', alignItems:'center', gap:9 }}>
            <Icon name="sparkles" size={20} color="var(--kim-500)" sw={1.9} style={{ flexShrink:0 }}/>
            Chọn những ảnh khiến bạn 'wow'
          </div>
        </div>
      </div>
      <div style={{ height:1, background:'var(--line-100)', flexShrink:0 }}/>

      <div style={{ flex:1, overflowY:'auto', padding:'14px 16px 8px' }}>
        <div style={{ fontFamily:'var(--font-body)', fontSize:14, color:'var(--ink-500)', marginBottom:12, lineHeight:1.45 }}>
          Không cần gọi tên phong cách — Tơ Hồng tự đọc được gu của hai bạn.
        </div>
        {/* 2 cột độc lập để mỗi ô giữ tỷ lệ ảnh gốc; ảnh chẵn/lẻ chia trái/phải nên thứ tự đọc theo hàng không đổi */}
        <div style={{ display:'flex', gap:9, alignItems:'flex-start' }}>
          {[0, 1].map(col => (
            <div key={col} style={{ flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:9 }}>
              {PC_GRID.filter((_, i) => i % 2 === col).map(g =>
                <PCPhoto key={g.id} item={g} selected={likes.has(g.id)} onClick={() => toggle(g.id)}/>)}
            </div>
          ))}
        </div>
      </div>

      <div style={{ flexShrink:0, borderTop:'1px solid var(--line-100)', padding:'12px 20px 20px' }}>
        {!ready && (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:6, marginBottom:9 }}>
            <Icon name="heart" size={12} color="var(--ink-400)"/>
            <span style={{ fontFamily:'var(--font-ui)', fontSize:12, color:'var(--ink-400)' }}>
              Chọn ít nhất 4 ảnh · đã chọn {n}
            </span>
          </div>
        )}
        <button onClick={() => ready && onNext()} disabled={!ready} style={{
          width:'100%', display:'flex', alignItems:'center', justifyContent:'center', gap:8,
          fontFamily:'var(--font-ui)', fontSize:16, fontWeight:700,
          color:ready?'#fff':'var(--ink-400)',
          background:ready?'var(--son-500)':'var(--line-200)',
          border:'none', borderRadius:'var(--r-pill)', padding:'13px 0',
          cursor:ready?'pointer':'not-allowed',
          boxShadow:ready?'0 4px 16px rgba(168,50,70,.32)':'none', transition:'all .18s ease' }}>
          Xem Gu của tôi
          <Icon name="arrow-right" size={16} color={ready?'#fff':'var(--ink-400)'} sw={2.2}/>
        </button>
        <button onClick={onSkip} style={{ width:'100%', marginTop:8, background:'transparent', border:'none',
          cursor:'pointer', fontFamily:'var(--font-ui)', fontSize:12.5, fontWeight:500, color:'var(--ink-300)',
          padding:'4px', textDecoration:'underline', textUnderlineOffset:3, textDecorationColor:'var(--line-300)' }}>
          Bỏ qua
        </button>
      </div>
    </>
  );
}

/* ══════════════════════════════════════════
   STEP 3b · Style result
═══════════════════════════════════════════ */
function OBStep3Result({ profile, data, onRestart, onFinish }) {
  const top = profile.slice(0,3);
  const city = data?.city || 'TP.HCM';
  const budget = data?.budget ? (data.budget>=1000?'1 tỷ+':`${data.budget}tr`) : '500tr';
  return (
    <>
      <div style={{ flex:1, display:'flex', flexDirection:'column', justifyContent:'space-between', padding:'20px 20px 16px' }}>
        <div style={{ textAlign:'center' }}>
          <div style={{ fontFamily:'var(--font-ui)', fontSize:12, fontWeight:700, letterSpacing:'.14em',
            textTransform:'uppercase', color:'var(--kim-500)', marginBottom:6 }}>Phong cách của bạn</div>
          <div style={{ fontFamily:'var(--font-display)', fontSize:22, fontWeight:600, color:'var(--ink-900)', lineHeight:1.2 }}>
            Gu của bạn nghiêng về<br/>
            <span style={{ fontStyle:'italic', color:'var(--son-600)' }}>{PC_STYLES[top[0]?.key]?.vi}</span>
          </div>
        </div>

        <div style={{ background:'var(--card)', border:'1px solid var(--kim-100)', borderRadius:'var(--r-lg)', padding:'14px 15px' }}>
          <div style={{ display:'flex', alignItems:'center', gap:7, marginBottom:9 }}>
            <Icon name="wand-sparkles" size={14} color="var(--kim-500)" sw={2}/>
            <span style={{ fontFamily:'var(--font-ui)', fontSize:12, fontWeight:700, letterSpacing:'.12em',
              textTransform:'uppercase', color:'var(--kim-500)' }}>Tơ Hồng sẽ ưu tiên</span>
          </div>
          {[
            ['camera',     `Photographer phong cách ${pcShort(top[0]?.key)} tại ${city}`],
            ['building-2', `Venue hợp tông ${pcVenue(top[1]?.key||top[0]?.key)}, trong tầm ${budget}`],
          ].map(([ic,txt],i) => (
            <div key={i} style={{ display:'flex', alignItems:'flex-start', gap:8, padding:'4px 0' }}>
              <Icon name={ic} size={14} color="var(--son-500)" sw={1.9} style={{ marginTop:2, flexShrink:0 }}/>
              <span style={{ fontFamily:'var(--font-body)', fontSize:14, color:'var(--ink-700)', lineHeight:1.45 }}>{txt}</span>
            </div>
          ))}
        </div>

        <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
          {top.map((s,i) => (
            <div key={s.key}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', marginBottom:5 }}>
                <span style={{ fontFamily:'var(--font-ui)', fontSize:13, fontWeight:700, color:'var(--ink-900)' }}>{PC_STYLES[s.key]?.vi}</span>
                <span style={{ fontFamily:'var(--font-ui)', fontSize:12, fontWeight:600, color:'var(--ink-400)', fontVariantNumeric:'tabular-nums' }}>{s.pct}%</span>
              </div>
              <div style={{ height:7, borderRadius:999, background:'var(--line-100)', overflow:'hidden' }}>
                <div style={{ height:'100%', width:`${s.pct}%`, borderRadius:999,
                  background:i===0?'linear-gradient(90deg,var(--son-500),var(--son-600))':'var(--son-300)',
                  transition:'width .7s cubic-bezier(.3,.7,.3,1)' }}/>
              </div>
              <div style={{ fontFamily:'var(--font-body)', fontSize:12, color:'var(--ink-400)', marginTop:3 }}>{PC_STYLES[s.key]?.desc}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ flexShrink:0, borderTop:'1px solid var(--line-100)', padding:'12px 20px 20px',
        display:'flex', flexDirection:'column', gap:8 }}>
        <button onClick={onFinish} style={{
          width:'100%', display:'flex', alignItems:'center', justifyContent:'center', gap:8,
          fontFamily:'var(--font-ui)', fontSize:16, fontWeight:700, color:'#fff',
          background:'var(--son-500)', border:'none', borderRadius:'var(--r-pill)', padding:'13px 0',
          cursor:'pointer', boxShadow:'0 4px 16px rgba(168,50,70,.32)' }}>
          <ThreadMark size={17} color="#fff" dot="#fff"/>
          Vào Tơ Hồng
        </button>
        <button onClick={onRestart} style={{ background:'transparent', border:'none', cursor:'pointer', padding:'4px',
          fontFamily:'var(--font-ui)', fontSize:12.5, fontWeight:500, color:'var(--ink-400)',
          display:'flex', alignItems:'center', justifyContent:'center', gap:5 }}>
          <Icon name="rotate-ccw" size={13} color="var(--ink-400)"/>
          Chọn lại ảnh
        </button>
      </div>
    </>
  );
}

/* ══════════════════════════════════════════
   MAIN OVERLAY
═══════════════════════════════════════════ */
/* Dữ liệu khởi tạo khi mở lại giữa chừng (T-255): chỉ nhận trường đúng kiểu, còn lại dùng mặc định. */
function seedFrom(seed) {
  const out = { ...OB_DEFAULTS };
  if (!seed || typeof seed !== 'object') return out;
  Object.keys(OB_DEFAULTS).forEach((k) => {
    const v = seed[k];
    if (typeof v !== typeof OB_DEFAULTS[k]) return;
    if (typeof v === 'number' && !Number.isFinite(v)) return;
    if (k === 'userRole' && v !== 'bride' && v !== 'groom') return;
    out[k] = v;
  });
  return out;
}

export function Onboarding({ open, onDone, start }) {
  // Lưu hồ sơ (T-255): onDone trả promise; lỗi thì giữ sheet, hiện dòng lỗi + "Thử lại".
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState(false);
  const savingRef = useRef(false);
  const lastProfile = useRef(null);
  const [step, setStep] = useState('welcome');
  const [data, setData] = useState({ ...OB_DEFAULTS });
  const [likes, setLikes] = useState(new Set());
  const [shown, setShown] = useState(false);
  // Chữ đang gõ trong ô số khách (giữ nguyên văn); data.guests chỉ nhận giá trị hợp lệ.
  const [guestText, setGuestText] = useState(String(OB_DEFAULTS.guests));

  const set = (k, v) => setData(d => ({ ...d, [k]:v }));
  const onGuestText = (v) => { setGuestText(v); const n = parseGuests(v); if (n !== null) set('guests', n); };
  const toggle = id => setLikes(s => { const n = new Set(s); n.has(id)?n.delete(id):n.add(id); return n; });

  useEffect(() => {
    let t;
    if (open) { t = setTimeout(() => setShown(true), 40); }
    else { setShown(false); }
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (open) { const seeded = seedFrom(start?.seed); setStep(start?.step || 'welcome'); setData(seeded); setGuestText(String(seeded.guests)); setLikes(new Set()); setSaveErr(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const goToStyle = () => {
    try { localStorage.setItem('th_user', JSON.stringify(data)); } catch(_) {}
    setLikes(new Set());
    setStep('grid');
  };

  const profile = useMemo(() => {
    const acc = {}; Object.keys(PC_STYLES).forEach(k => { acc[k]=0; });
    PC_GRID.forEach(g => { if (likes.has(g.id)) Object.entries(g.tags).forEach(([k,v]) => { acc[k]+=v; }); });
    const total = Object.values(acc).reduce((a,b)=>a+b,0)||1;
    return Object.keys(acc).map(k => ({ key:k, pct:Math.round((acc[k]/total)*100) })).sort((a,b)=>b.pct-a.pct);
  }, [likes]);

  const finish = async p => {
    if (savingRef.current) return; // bấm đôi: không thêm lời gọi nào
    // T-319 H2: không bao giờ lưu ngày đã qua (nháp cũ) — về bước 2, giữ nguyên các thông tin khác.
    if (isPastDay(data.weddingY, data.weddingM, data.weddingD)) { setSaveErr(false); setStep(2); return; }
    savingRef.current = true;
    try { localStorage.setItem('th_style', JSON.stringify(p)); } catch(_) {}
    lastProfile.current = p; setSaving(true); setSaveErr(false);
    try { await onDone(data, p); } catch { setSaveErr(true); }
    finally { savingRef.current = false; setSaving(false); }
  };

  return (
    <div className="ov-fixed" style={{ position:'absolute', inset:0, zIndex:900, pointerEvents:open?'all':'none' }}>
      <div style={{ position:'absolute', inset:0, background: shown?'rgba(43,36,32,0.52)':'transparent',
        opacity:shown?1:0, transition:'opacity .26s ease, background-color .26s ease' }}/>

      <div className="ob-sheet" style={{ position:'absolute', left:0, right:0, bottom:0, top:76,
        background:'var(--paper)', borderRadius:'22px 22px 0 0', overflow:'hidden',
        display:'flex', flexDirection:'column',
        transform:shown?'translateY(0)':'translateY(106%)',
        transition:'transform .32s cubic-bezier(.15,.75,.28,1)' }}>

        <div style={{ flexShrink:0, paddingTop:10 }}>
          <div style={{ display:'flex', justifyContent:'center', marginBottom:8 }}>
            <div style={{ width:38, height:4, borderRadius:999, background:'var(--line-300)' }}/>
          </div>
          {step!=='welcome' && <OBProgress step={step}/>}
        </div>

        {saveErr && (
          <div role="alert" style={{ flexShrink:0, padding:'8px 20px', display:'flex', alignItems:'center', gap:10, color:'var(--son-600)' }}>
            <span>Chưa lưu được hồ sơ của bạn.</span>
            <button type="button" onClick={() => finish(lastProfile.current || [])}>Thử lại</button>
          </div>
        )}
        {saving && <div style={{ flexShrink:0, padding:'8px 20px' }}>Đang lưu…</div>}
        {step==='welcome' && <OBWelcome onStart={() => setStep(1)}/>}
        {step===1 && <OBStep1 data={data} set={set} onNext={() => setStep(2)}/>}
        {step===2 && <OBStep2 data={data} set={set} guestText={guestText} onGuestText={onGuestText} onBack={() => setStep(1)} onNext={goToStyle}/>}
        {step==='grid' && (
          <OBStep3Grid
            likes={likes} toggle={toggle}
            onBack={() => setStep(2)}
            onNext={() => setStep('result')}
            onSkip={() => finish([])}/>
        )}
        {step==='result' && (
          <OBStep3Result
            profile={profile} data={data}
            onRestart={() => { setLikes(new Set()); setStep('grid'); }}
            onFinish={() => finish(profile)}/>
        )}
      </div>
    </div>
  );
}
