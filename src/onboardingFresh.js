/* T-286: máy từng có couple mà server không còn thì onboarding bắt đầu sạch.
   Dấu vết "đã từng có couple": th_had_couple (dấu mới), th_vendors_<id>, th_evt_profile_completed_<id>.
   Khi bắt đầu sạch chỉ bỏ nháp onboarding (th_user, th_style) và dấu mới; KHÔNG xoá th_vendors_* hay
   th_evt_profile_completed_*. Các dấu vết cũ đã dùng được ghi vào th_ob_fresh_used để không tính lại. */
const HAD = 'th_had_couple';
const USED = 'th_ob_fresh_used';
const isTrace = (k) => k === HAD || k.startsWith('th_vendors_') || k.startsWith('th_evt_profile_completed_');

function traceKeys() {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && isTrace(k)) out.push(k); }
  return out;
}
function usedKeys() {
  try { const a = JSON.parse(localStorage.getItem(USED)); return Array.isArray(a) ? a : []; } catch { return []; }
}

/** Ghi dấu mới: đã nhận couple từ server hoặc vừa onboarding xong. */
export function markHadCouple() {
  try { localStorage.setItem(HAD, '1'); } catch { /* lưu trữ bị chặn */ }
}

export function machineHadCouple() {
  try {
    const used = usedKeys();
    return traceKeys().some((k) => !used.includes(k));
  } catch { return false; }
}

/** Bỏ nháp onboarding và dấu mới; nhớ các dấu vết đã dùng cho lần bắt đầu sạch này. */
export function startOnboardingFresh() {
  try {
    const used = new Set(usedKeys());
    traceKeys().forEach((k) => { if (k !== HAD) used.add(k); });
    localStorage.setItem(USED, JSON.stringify([...used]));
    ['th_user', 'th_style', HAD].forEach((k) => localStorage.removeItem(k));
  } catch { /* lưu trữ bị chặn */ }
}
