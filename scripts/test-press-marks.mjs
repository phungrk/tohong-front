// T-336: định kết quả lần bấm vendor còn dở lúc trang bị rời, theo bản ngân sách máy chủ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgePresses, goneIds, assumeUnsaved } from '../src/budget/pressMarks.js';

const V = (id) => ({ id, name: id });
const doc = (...ids) => ({ categories: [{ id: 'photography', items: ids.map((id) => ({ id: `vendor_${id}` })) }] });
const add = (id) => ({ id, add: V(id), active: false, stale: true });
const drop = (id, unlist = false) => ({ id, add: null, active: true, unlist, stale: true });

test('máy chủ chưa lưu "Chốt": coi là lỗi, có thể được lưu muộn', () => {
  const presses = [add('b')];
  assert.deepEqual(judgePresses(doc('a'), 'photography', presses), V('b'));
  assert.equal(presses[0].ok, false);
});

test('máy chủ đã lưu "bỏ vendor": thành công, vendor ra khỏi danh sách', () => {
  const presses = [drop('a', true)];
  assert.equal(judgePresses(doc(), 'photography', presses), null);
  assert.deepEqual(goneIds(presses), ['a']);
});

test('chỉ lần đang gửi có thể đã tới máy chủ; lần xếp sau là chưa lưu', () => {
  const presses = [add('b'), drop('b')];
  judgePresses(doc('a'), 'photography', presses);
  assert.deepEqual(presses.map((p) => p.ok), [false, false]);
  assert.deepEqual(assumeUnsaved({ base: V('a'), presses }), { confirmed: V('a'), failed: null });
});

test('lần đã có trả lời giữ nguyên kết quả', () => {
  const presses = [{ ...drop('a'), ok: true }, add('b')];
  judgePresses(doc(), 'photography', presses);
  assert.deepEqual(presses.map((p) => p.ok), [true, false]);
});
