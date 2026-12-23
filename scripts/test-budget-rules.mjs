import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownItemsSum, withItems, honeymoonShift, giftEstimate } from '../src/budget/budgetRules.js';

const item = (id, amt, extra = {}) => ({ id, amt, ...extra });

test('khoản vendor không tính vào tổng mục con tự nhập', () => {
  assert.equal(ownItemsSum([item('a', 10), item('vendor_x', 50, { vendor: true }), item('b', 5)]), 15);
});

test('luật L: Dự toán lấy số lớn hơn, không tự giảm, khoản vendor không làm đổi', () => {
  const cat = { allocated_tr: 30, items: [item('a', 10), item('b', 10), item('c', 10)] };
  assert.equal(withItems(cat, cat.items).allocated_tr, 30);
  const up = withItems(cat, [...cat.items, item('d', 5)]);
  assert.equal(up.allocated_tr, 35);
  assert.equal(withItems(up, up.items.slice(0, 2)).allocated_tr, 35);
  assert.equal(withItems(cat, [...cat.items, item('vendor_x', 500, { vendor: true })]).allocated_tr, 30);
  assert.equal(withItems(cat, [...cat.items, item('e', 0)]).allocated_tr, 30);
});

test('Tuần trăng mật lên rồi về: Dự phòng về đúng', () => {
  const up = honeymoonShift({ from: 0, to: 150, r: 18, n: 0 });
  assert.deepEqual(up, { reserve: 0, undrawn: 132 });
  const part = honeymoonShift({ from: 150, to: 10, r: up.reserve, n: up.undrawn });
  assert.deepEqual(part, { reserve: 8, undrawn: 0 });
  assert.deepEqual(honeymoonShift({ from: 150, to: 0, r: 0, n: 132 }), { reserve: 18, undrawn: 0 });
});

test('N không lớn hơn Tuần trăng mật hiện tại; N = 0 thì giữ luật cũ', () => {
  assert.deepEqual(honeymoonShift({ from: 20, to: 0, r: 0, n: 132 }), { reserve: 0, undrawn: 0 });
  assert.deepEqual(honeymoonShift({ from: 100, to: 0, r: 0, n: 0 }), { reserve: 100, undrawn: 0 });
});

test('tiền mừng theo số khách và thành phố, làm tròn 0,5 lên', () => {
  assert.equal(giftEstimate(200, ' tp.hcm '), 150);
  assert.equal(giftEstimate(100, 'sài gòn'), 75);
  assert.equal(giftEstimate(200, 'Đà Nẵng'), 75);
  assert.equal(giftEstimate(101, ''), 38);
  assert.equal(giftEstimate(2, 'Hà Nội'), 2);
});
