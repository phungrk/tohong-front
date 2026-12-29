// T-355: luật phủ thay đổi chờ gửi và đưa danh sách trên màn về bản của tài khoản.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overlay, mergeRemote } from '../src/vendorMerge.js';

const v = (id, note) => (note ? { id, name: id.toUpperCase(), note } : { id, name: id.toUpperCase() });
const item = (id, confirmed = false, note) => ({ cat: 'photography', vendor: v(id, note), confirmed });
const ids = (c) => c?.shortlisted.map((x) => x.id) || [];

test('thay đổi chờ gửi được phủ theo thứ tự bấm', () => {
  const out = overlay([item('a', true, 'cũ'), item('b')], [
    { op: 'add', cat: 'photography', vendor: v('c') },
    { op: 'remove', cat: 'photography', id: 'a' },
    { op: 'note', cat: 'photography', id: 'a', note: 'không làm a sống lại' },
    { op: 'confirm', cat: 'photography', id: 'b', vendor: v('b') },
  ]).photography;
  assert.deepEqual(ids(out), ['b', 'c']);
  assert.equal(out.confirmed.id, 'b');
});

test('lưu lại vendor đã bỏ thì không mang ghi chú cũ', () => {
  const out = overlay([item('a', false, 'cũ')], [
    { op: 'remove', cat: 'photography', id: 'a' },
    { op: 'add', cat: 'photography', vendor: v('a', 'cũ') },
  ]).photography;
  assert.equal(out.shortlisted[0].note, undefined);
});

test('gộp: hai ghi chú giữ cả hai, giống nhau không ghép đôi, chốt của tài khoản giữ nguyên', () => {
  const merge = (id, note, confirmed) => ({ op: 'merge', cat: 'photography', vendor: v(id, note), confirmed });
  const out = overlay([item('a', true, 'tk'), item('b', false, 'x')], [merge('a', 'máy'), merge('b', 'x', true)]).photography;
  assert.equal(out.shortlisted[0].note, 'tk\nmáy');
  assert.equal(out.shortlisted[1].note, 'x');
  assert.equal(out.confirmed.id, 'a');
});

test('bản của tài khoản thay danh sách trên màn, giữ thứ tự đang hiện', () => {
  const prev = { photography: { shortlisted: [v('b'), v('gone'), v('a')], confirmed: v('gone') } };
  const out = mergeRemote(prev, overlay([item('a'), item('b', true), item('c')], []));
  assert.deepEqual(ids(out.photography), ['b', 'a', 'c']);
  assert.equal(out.photography.confirmed.id, 'b');
});

test('hạng mục còn lần bấm chờ ghi ngân sách: chốt theo màn, vendor vừa bỏ không hiện lại', () => {
  const prev = { photography: { shortlisted: [v('b')], confirmed: v('b') } };
  const out = mergeRemote(prev, overlay([item('a', true), item('b')], []), new Map([['photography', new Set(['a'])]]));
  assert.deepEqual(ids(out.photography), ['b']);
  assert.equal(out.photography.confirmed.id, 'b');
});

test('hạng mục tài khoản không còn gì thì màn cũng trống', () => {
  const out = mergeRemote({ venue: { shortlisted: [v('a')], confirmed: null } }, {});
  assert.deepEqual(out.venue, { shortlisted: [], confirmed: null });
});
