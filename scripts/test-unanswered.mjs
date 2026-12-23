// T-315: câu chưa trả lời giữ tách theo người dùng máy.
import test from 'node:test';
import assert from 'node:assert/strict';

const data = new Map();
globalThis.localStorage = {
  getItem: (k) => (data.has(k) ? data.get(k) : null),
  setItem: (k, v) => data.set(k, String(v)),
  removeItem: (k) => data.delete(k),
};
const store = await import('../src/unanswered.js');
const item = (id, conv) => ({ id, conv, text: `câu ${id}`, topic: null, at: store.stamp() });
const ids = (conv) => store.list(conv).map((x) => x.id);

test('tải lại khi đã đăng nhập (còn token khách) không xoá câu của tài khoản', () => {
  data.set('th_guest_token', 'guest_x');
  store.setOwner('user_A');
  store.add(item('a', 'c1'));
  store.setOwner('user_A');
  assert.deepEqual(ids('c1'), ['a']);
});

test('tài khoản khác, khách, đăng xuất: không thấy câu của người trước', () => {
  store.setOwner('user_B');
  assert.deepEqual(ids('c1'), []);
  store.add(item('b', 'c1'));
  store.setOwner(null);
  assert.deepEqual(ids('c1'), []);
  assert.equal(data.has('th_unanswered'), false);
});

test('khách đăng nhập: câu của khách bị bỏ', () => {
  store.add(item('g', 'c1'));
  assert.ok(data.get('th_unanswered_guest').includes('câu g'));
  store.setOwner('user_A');
  assert.equal(data.has('th_unanswered_guest'), false);
  assert.deepEqual(ids('c1'), []);
});

test('cuộc chưa lưu: chỉ trong bộ nhớ, đi theo cuộc khi được lưu, bỏ khi mở cuộc khác', () => {
  const draft = store.draftKey();
  store.add(item('d', draft));
  assert.equal([...data.values()].some((v) => v.includes('câu d')), false);
  store.saved(draft, 'c2');
  assert.deepEqual(ids('c2'), ['d']);
  const next = store.draftKey();
  store.add(item('e', next));
  store.dropDraft();
  assert.deepEqual(ids(next), []);
  store.add(item('f', next)); // lời từ chối về muộn của cuộc đã bỏ
  assert.deepEqual(ids(next), []);
});
