import test from 'node:test';
import assert from 'node:assert/strict';
import { topAllOver, mixedSummary } from '../src/screens/chat/listHead.js';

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

test('T-341: lẫn lộn thì đếm đúng nơi vượt và nơi còn lại trong 5 hàng đầu', () => {
  assert.equal(mixedSummary(rows(1, 1, 0, 1, 1)), 'Trong 5 nơi đầu, 4 nơi vượt dự toán, bạn xem để tham khảo. 1 nơi còn lại là gợi ý phù hợp với bạn.');
  // hàng 6+ không đổi chữ
  assert.equal(mixedSummary(rows(1, 1, 0, 1, 1, 0, 0)), mixedSummary(rows(1, 1, 0, 1, 1)));
  assert.equal(mixedSummary(rows(0, 1, 0)), 'Trong 3 nơi đầu, 1 nơi vượt dự toán, bạn xem để tham khảo. 2 nơi còn lại là gợi ý phù hợp với bạn.');
});

test('T-341: không lẫn lộn thì giữ đoạn cũ', () => {
  assert.equal(mixedSummary(rows(0, 0, 0, 0, 0)), null);
  assert.equal(mixedSummary(rows(0, 0, 0, 0, 0, 1)), null);
  assert.equal(mixedSummary(rows(1, 1, 1, 1, 1, 0)), null);
  assert.equal(mixedSummary([]), null);
  assert.equal(mixedSummary(null), null);
});
