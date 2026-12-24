import { test } from 'node:test';
import assert from 'node:assert/strict';
import { todayVN, isPastDay } from '../src/coupleView.js';
import { parseGuests } from '../src/guestCount.js';

// 02:00 ngày 16/12/2026 giờ VN = 19:00 ngày 15/12 UTC
const NOW = Date.UTC(2026, 11, 15, 19, 0);

test('hôm nay theo giờ Việt Nam; hôm nay không phải ngày đã qua', () => {
  assert.deepEqual(todayVN(NOW), { y: 2026, m: 12, d: 16 });
  assert.equal(isPastDay(2026, 12, 15, NOW), true);
  assert.equal(isPastDay(2026, 12, 16, NOW), false);
  assert.equal(isPastDay(2027, 1, 1, NOW), false);
  assert.equal(isPastDay(2025, 12, 31, NOW), true);
});

test('số khách hợp lệ 1..2000, chỉ chữ số', () => {
  assert.equal(parseGuests(' 137 '), 137);
  assert.equal(parseGuests('1'), 1);
  assert.equal(parseGuests('2000'), 2000);
  for (const v of ['', '0', '2001', '12,5', '1.000', '-5', 'abc', '1e3']) assert.equal(parseGuests(v), null, v);
});
