// T-353: dấu nhớ của màn "xong" chỉ ghi khi chính tab này làm xong một lượt đăng nhập / đăng ký.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readDone, watchSignInTurns, noteSocialReturn } from '../src/ui/authDone.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
beforeEach(() => { globalThis.sessionStorage = memory(); });

const listen = () => {
  let hook;
  watchSignInTurns({ __unstable__onAfterResponse: (fn) => { hook = fn; } });
  return (response) => hook({}, { payload: { response } });
};

test('đăng ký xong là lượt tạo tài khoản, đăng nhập xong thì không', () => {
  const answer = listen();
  answer({ object: 'sign_up_attempt', status: 'complete', created_session_id: 'sess_a' });
  assert.deepEqual(readDone(), { id: 'sess_a', up: true });
  answer({ object: 'sign_in_attempt', status: 'complete', created_session_id: 'sess_b' });
  assert.deepEqual(readDone(), { id: 'sess_b', up: false });
});

test('lượt chưa xong hay câu trả lời khác không để lại dấu', () => {
  const answer = listen();
  answer({ object: 'sign_in_attempt', status: 'needs_first_factor', created_session_id: null });
  answer({ object: 'client', sign_in: { status: 'complete', created_session_id: 'sess_x' } });
  assert.equal(readDone(), null);
});

test('về từ Google/Facebook: chỉ tính lượt có phiên còn sống', () => {
  noteSocialReturn({ client: {
    sessions: [{ id: 'sess_now', status: 'active' }, { id: 'sess_old', status: 'ended' }],
    signIn: { status: 'complete', createdSessionId: 'sess_now' },
    signUp: { status: 'complete', createdSessionId: 'sess_old' },
  } });
  assert.deepEqual(readDone(), { id: 'sess_now', up: false });
});

test('trình duyệt chặn lưu trữ: không có dấu, không ném lỗi', () => {
  const blocked = () => { throw new Error('blocked'); };
  globalThis.sessionStorage = { getItem: blocked, setItem: blocked, removeItem: blocked };
  listen()({ object: 'sign_up_attempt', status: 'complete', created_session_id: 'sess_a' });
  assert.equal(readDone(), null);
});

test('clerk-js không có API nghe câu trả lời: bỏ qua, không lỗi', () => {
  watchSignInTurns({});
  watchSignInTurns(undefined);
  assert.equal(readDone(), null);
});
