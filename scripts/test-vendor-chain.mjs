// T-334: kết quả một chuỗi bấm chốt / huỷ / bỏ trong một hạng mục (bảng H5 của spec).
import test from 'node:test';
import assert from 'node:assert/strict';
import { settleChain, settledCat } from '../src/budget/vendorChain.js';

const A = { id: 'va' }, B = { id: 'vb' }, C = { id: 'vc' };
const chot = (v, ok) => ({ id: v.id, add: v, ok });
const huy = (v, ok, active = true) => ({ id: v.id, add: null, active, ok });
const run = (...presses) => {
  const r = settleChain({ base: A, presses });
  return [r.confirmed?.id || null, r.failed ? (r.failed.add ? `chot ${r.failed.id}` : `huy ${r.failed.id}`) : null];
};

test('chốt lỗi: giữ vendor cũ, báo lần chốt', () => {
  assert.deepEqual(run(chot(B, false)), ['va', 'chot vb']);
  assert.deepEqual(run(huy(A, false), chot(B, false)), ['va', 'chot vb']);
  assert.deepEqual(run(huy(A, true), chot(B, false)), [null, 'chot vb']);
  assert.deepEqual(run(chot(B, false), chot(C, true)), ['vc', null]);
  assert.deepEqual(run(chot(B, true), chot(C, false)), ['vb', 'chot vc']);
  assert.deepEqual(run(chot(B, false), chot(C, false)), ['va', 'chot vc']);
});

test('tự rút lần chốt đang chờ: không báo', () => {
  assert.deepEqual(run(chot(B, false), huy(B, true)), ['va', null]);
  assert.deepEqual(run(chot(B, false), chot(C, false), huy(C, false)), ['va', null]);
  assert.deepEqual(run(huy(A, true), chot(B, false), huy(B, true)), [null, null]);
  assert.deepEqual(run(huy(A, false), chot(B, false), huy(B, true)), ['va', 'huy va']);
  assert.deepEqual(run(chot(B, true), huy(B, true)), [null, null]);
  assert.deepEqual(run(chot(B, true), huy(B, false)), ['vb', 'huy vb']);
});

test('bỏ vendor khác đang không chốt: lần chốt lỗi vẫn được báo', () => {
  assert.deepEqual(run(chot(B, false), huy(C, true, false)), ['va', 'chot vb']);
  assert.deepEqual(run(chot(B, false), huy(A, true, false)), [null, 'chot vb']);
});

test('vendor máy chủ còn giữ khoản thì hiện lại đúng chỗ', () => {
  const cat = settledCat({ shortlisted: [B, C], confirmed: B }, [A, B, C], A);
  assert.deepEqual(cat.shortlisted, [A, B, C]);
  assert.equal(cat.confirmed, A);
});
