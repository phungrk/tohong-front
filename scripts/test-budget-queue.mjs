// T-317: hàng ghi dự toán chung. node --test scripts/test-budget-queue.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWriteQueue } from '../src/budget/writeQueue.js';

const gate = () => { let open; const p = new Promise((r) => { open = r; }); return { p, open }; };

test('ghi lần lượt theo thứ tự bấm, lần sau đọc kết quả lần trước; lần lỗi không chặn hàng', async () => {
  const q = createWriteQueue();
  let server = ['a'];
  const first = gate();
  q.push({ run: async () => { const doc = [...server]; await first.p; server = doc.filter((x) => x !== 'a'); return server; } });
  q.push({ run: async () => { throw new Error('500'); }, done: (ok) => assert.equal(ok, false) });
  const last = q.push({ run: async () => { server = [...server, 'b']; return server; } });
  first.open();
  await last;
  assert.deepEqual(server, ['b']);
  assert.equal(q.version, 2);
});

test('khoản đã huỷ ẩn khi còn chờ; chốt lại xếp sau thì hiện lại; ghi xong thì hết ẩn', async () => {
  const q = createWriteQueue();
  const hold = gate();
  q.push({ hides: ['p/vendor_a'], run: () => hold.p });
  assert.deepEqual([...q.hidden()], ['p/vendor_a']);
  const last = q.push({ shows: 'p/vendor_a', run: async () => null });
  assert.deepEqual([...q.hidden()], []);
  hold.open();
  await last;
  assert.equal(q.hidden().size, 0);
});
