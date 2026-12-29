// Sheet Đăng ký / Đăng nhập (T-350). Vỏ, phần đầu và cặp tab là của app; form là <SignIn>/<SignUp> dựng sẵn của Clerk,
// đổi kiểu bằng appearance + CSS `.auth-sheet .cl-*` trong index.css. Clerk vẽ form trong cây React riêng, nên những gì
// appearance không làm được (nhớ email khi đổi tab, con trỏ, lỗi email, icon không tải được) làm trên DOM của sheet.
import { SignIn, SignUp } from '@clerk/clerk-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStepLayer } from '../nav.js';
import { isStorageBlocked } from '../api.js';
import { useOutsideFrameDismiss } from './useOutsideFrameDismiss.js';
import { ThreadMark } from './atoms.jsx';
import { Icon } from './Icon.jsx';
import { emailError } from './authEmail.js';
import { useDialogKeys } from './useDialogKeys.js';
import { AUTH_DIALOG_NAME } from './authDone.js';

const INTRO = {
  up: ['Giữ trọn kế hoạch cưới', 'Đăng ký miễn phí để không mất ngân sách, khách mời và các vendor đã lưu.'],
  in: ['Mừng bạn trở lại', 'Đăng nhập để tiếp tục kế hoạch cưới của hai bạn.'],
};
// T-354: trình duyệt chặn lưu trữ thì chỉ hứa phần giữ được.
const INTRO_UP_BLOCKED = ['Tạo tài khoản của bạn', 'Đăng ký bằng email ngay tại đây để chuyển ngân sách và khách mời vào tài khoản. Vendor đã lưu không giữ được qua lần tải lại trang.'];
const SOCIAL_WARN = 'Dùng Google hoặc Facebook phải rời trang này nên dữ liệu bạn vừa nhập sẽ mất. Dùng email thì không phải rời trang.';

const APPEARANCE = {
  layout: { socialButtonsVariant: 'blockButton', socialButtonsPlacement: 'top' },
  variables: { colorPrimary: '#A83246', colorText: '#2B2420', fontFamily: 'var(--font-ui)', borderRadius: '14px' },
  elements: { footerAction: { display: 'none' } }, // chuyển Đăng ký/Đăng nhập là việc của cặp tab
};

const START = '.cl-signIn-start, .cl-signUp-start';
const EMAIL_INPUT = 'input[name="emailAddress"], input[name="identifier"]';

const startEmail = (root) => [...root.querySelectorAll(EMAIL_INPUT)].find((i) => i.closest(START) && i.getClientRects().length);

// Ghi vào ô do React của Clerk giữ: dùng setter gốc rồi phát sự kiện input để state của Clerk đổi theo.
function typeInto(input, value) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

export function AuthSheet({ onClose, forced = false, initialTab = 'in', opener = null }) {
  const [mode, setMode] = useState(initialTab);
  const [error, setError] = useState(null); // { msg, row, input }
  const [noSocial, setNoSocial] = useState(false); // form đã sang bước không còn nút Google/Facebook
  const blocked = !forced && isStorageBlocked(); // modal bắt buộc: khách chưa nhập gì, không có gì để mất
  const [title, desc] = blocked && mode === 'up' ? INTRO_UP_BLOCKED : INTRO[mode];
  const { ready, restart } = useStepLayer(onClose, { history: !forced });
  // Chạm vào sheet (nằm ngoài khung app) không được đóng tờ đang mở phía dưới.
  useOutsideFrameDismiss(() => {});

  const sheetRef = useRef(null);
  const emailRef = useRef(null); // chữ gõ lần cuối trong ô email của lần mở này; chỉ ở bộ nhớ, không ghi ra đâu
  const wantFocus = useRef(true);
  const downOnScrim = useRef(false);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  // Đóng xong: focus về link đã bấm nếu còn trên màn.
  useEffect(() => () => { if (opener?.isConnected) opener.focus({ preventScroll: true }); }, [opener]);

  useDialogKeys(sheetRef, () => closeRef.current(), forced);

  useEffect(() => {
    const root = sheetRef.current;
    const seen = new WeakSet();
    let timer = 0;

    const dress = () => {
      // Icon mạng xã hội chỉ để trang trí (nút đã có chữ); không tải được thì ẩn, không lộ chữ thay thế.
      for (const img of root.querySelectorAll('img.cl-providerIcon')) {
        if (img.alt) img.alt = '';
        if (img.complete && !img.naturalWidth) img.style.display = 'none';
      }
      setError((cur) => (cur && !cur.input.isConnected ? null : cur));
      setNoSocial(!!root.querySelector('.cl-card') && !root.querySelector(`${START}, .cl-socialButtons`));
      const input = startEmail(root);
      if (!input) return;
      input.setAttribute('inputmode', 'email');
      input.setAttribute('autocomplete', 'email');
      if (seen.has(input)) return;
      seen.add(input);
      // Clerk tự điền email của lượt đang dở: chữ người dùng gõ lần cuối phải thắng.
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!input.isConnected) return;
        if (emailRef.current !== null && input.value !== emailRef.current) typeInto(input, emailRef.current);
        if (wantFocus.current) { wantFocus.current = false; input.focus({ preventScroll: true }); }
      }, 60);
    };

    const onImgError = (e) => { if (e.target.matches?.('img.cl-providerIcon')) e.target.style.display = 'none'; };

    const onInput = (e) => {
      if (!e.target.matches?.(EMAIL_INPUT) || !e.target.closest(START)) return;
      emailRef.current = e.target.value;
      e.target.removeAttribute('data-auth-invalid');
      e.target.removeAttribute('aria-invalid');
      setError(null);
    };

    // Kiểm email trước Clerk. Bấm Enter cũng đi qua đây (trình duyệt tự bấm nút gửi của form).
    const onClick = (e) => {
      const button = e.target.closest?.('button');
      if (!button || button.type !== 'submit' || !button.form) return;
      const input = button.form.querySelector(EMAIL_INPUT);
      if (!input || !input.closest(START)) return;
      const msg = emailError(input.value);
      if (!msg) { setError(null); return; }
      e.preventDefault();
      e.stopPropagation();
      input.setAttribute('data-auth-invalid', '');
      input.setAttribute('aria-invalid', 'true');
      input.focus({ preventScroll: true });
      input.scrollIntoView({ block: 'nearest' });
      setError({ msg, input, row: input.closest('.cl-formFieldRow') || input.parentElement });
    };

    const onPointerMove = (e) => {
      if (e.pointerType === 'mouse') e.target.closest?.('.cl-formButtonPrimary')?.setAttribute('data-auth-hover', '');
    };

    const observer = new MutationObserver(dress);
    observer.observe(root, { childList: true, subtree: true });
    root.addEventListener('error', onImgError, true);
    root.addEventListener('input', onInput, true);
    root.addEventListener('click', onClick, true);
    root.addEventListener('pointermove', onPointerMove);
    dress();
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      root.removeEventListener('error', onImgError, true);
      root.removeEventListener('input', onInput, true);
      root.removeEventListener('click', onClick, true);
      root.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  const tab = (m, label) => (
    <button
      type="button"
      className="auth-tab"
      aria-pressed={mode === m}
      onClick={() => {
        if (m !== mode) restart(() => { wantFocus.current = true; setError(null); setMode(m); });
      }}
    >{label}</button>
  );

  const Form = mode === 'up' ? SignUp : SignIn;
  return (
    <div
      className="auth-overlay"
      onPointerDown={(e) => { downOnScrim.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (!forced && downOnScrim.current && e.target === e.currentTarget) onClose(); }}
    >
      <div ref={sheetRef} className="auth-sheet" role="dialog" aria-modal="true" aria-label={AUTH_DIALOG_NAME}>
        {!forced && (
          <div className="auth-close-rail">
            <button type="button" className="auth-close" aria-label="Đóng" onClick={onClose}>
              <Icon name="x" size={19} color="var(--ink-500)" sw={2.1} />
            </button>
          </div>
        )}
        <div className="auth-handle" />
        <div className="auth-intro">
          <span className="auth-mark"><ThreadMark size={28} /></span>
          <h2>{title}</h2>
          <p>{desc}</p>
        </div>
        <div className="auth-tabs">
          {tab('up', 'Đăng ký')}
          {tab('in', 'Đăng nhập')}
        </div>
        {blocked && !noSocial && <p className="auth-social-warn">{SOCIAL_WARN}</p>}
        {ready && <Form key={mode} routing="hash" appearance={APPEARANCE} />}
        {error && createPortal(
          <div className="auth-error" role="alert">
            <Icon name="alert-circle" size={14} color="var(--danger-500)" />
            <span>{error.msg}</span>
          </div>,
          error.row,
        )}
      </div>
    </div>
  );
}
