import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button, input, select, textarea, iframe, [tabindex]';

// Hộp thoại: Esc đóng (trừ khi bắt buộc), Tab không ra ngoài.
export function useDialogKeys(ref, onClose, forced = false) {
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (!forced) closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = [...ref.current.querySelectorAll(FOCUSABLE)]
        .filter((n) => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden');
      if (!list.length) return;
      const i = list.indexOf(document.activeElement);
      const edge = e.shiftKey ? i <= 0 : i === -1 || i === list.length - 1;
      if (edge) { e.preventDefault(); list[e.shiftKey ? list.length - 1 : 0].focus(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [ref, forced]);
}
