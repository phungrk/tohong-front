import test from 'node:test';
import assert from 'node:assert/strict';
import { topAllOver } from '../src/screens/chat/listHead.js';

const rows = (...over) => over.map((o) => ({ over: !!o }));

test('5 hàng đầu đều vượt: đúng, kể cả khi hàng 6+ vừa dự toán', () => {
  assert.equal(topAllOver(rows(1, 1, 1, 1, 1)), true);
  assert.equal(topAllOver(rows(1, 1, 1, 1, 1, 0, 0)), true);
});

test('một trong 5 hàng đầu vừa dự toán: sai', () => {
  assert.equal(topAllOver(rows(0, 1, 1, 1, 1)), false);
  assert.equal(topAllOver(rows(1, 1, 1, 1, 0)), false);
});

test('ít hơn 5 hàng thì xét mọi hàng; chưa có hàng thì sai', () => {
  assert.equal(topAllOver(rows(1, 1)), true);
  assert.equal(topAllOver(rows(1, 0)), false);
  assert.equal(topAllOver([]), false);
  assert.equal(topAllOver(null), false);
});
