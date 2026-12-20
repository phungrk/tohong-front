// T-303: "Ban đầu" = phân bổ mẫu (phần dư lớn nhất) từ bảng tỷ lệ của back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { templateBaselines, getCategoryBaseline } from '../src/budget/templateBaseline.js';

const PCT = { venue: 48, ceremony: 11, photography: 10, jewelry: 8, attire: 7, decor: 5, makeup: 2, transport: 2, stationery: 1, honeymoon: 0, reserve: 6 };
test('300tr: 144/33/30/24/21/15/6/6/3/0/18', () => {
  assert.deepEqual(Object.values(templateBaselines(PCT, 300)), [144, 33, 30, 24, 21, 15, 6, 6, 3, 0, 18]);
});
test('333 và 350: tổng đúng, hoà thì hạng mục đứng trước thắng', () => {
  assert.deepEqual(Object.values(templateBaselines(PCT, 333)), [160, 36, 33, 27, 23, 17, 7, 7, 3, 0, 20]);
  assert.deepEqual(Object.values(templateBaselines(PCT, 350)), [168, 39, 35, 28, 25, 17, 7, 7, 3, 0, 21]);
});
test('tổng = T với mọi T 1..1200', () => {
  for (let t = 1; t <= 1200; t++) assert.equal(Object.values(templateBaselines(PCT, t)).reduce((a, b) => a + b, 0), t);
});
test('chưa có bảng tỷ lệ hoặc chưa có tổng: base 0', () => {
  assert.equal(getCategoryBaseline('venue', 300, null).base, 0);
  assert.equal(getCategoryBaseline('venue', 0, PCT).base, 0);
});
test('tổng thập phân: tổng đúng T', () => {
  for (const t of [333.5, 250.25]) assert.ok(Math.abs(Object.values(templateBaselines(PCT, t)).reduce((a, b) => a + b, 0) - t) < 1e-6);
});
