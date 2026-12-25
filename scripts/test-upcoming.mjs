import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueText, pickUpcoming, isSavedPlan } from '../src/upcoming.js';
import { buildTemplate } from '../src/screens/checklistTemplates.js';

// 02:00 ngày 16/12/2026 giờ VN
const NOW = Date.UTC(2026, 11, 15, 19);
const plus = (d) => new Date(Date.UTC(2026, 11, 16) + d * 86400000).toISOString().slice(0, 10);
const P9 = '9–6 tháng trước cưới';

test('chữ hạn theo số ngày tới mốc kết thúc giai đoạn', () => {
  for (const [days, want] of [[281, 'còn 14 tuần'], [187, 'còn 1 tuần'], [186, 'còn 6 ngày'], [181, 'còn 1 ngày'], [180, 'hạn hôm nay'], [170, 'quá hạn']]) {
    assert.equal(dueText(P9, plus(days), NOW).text, want);
  }
  assert.equal(dueText('1 tuần trước – đêm trước cưới', plus(-1), NOW).text, 'quá hạn');
  assert.equal(dueText('Sau cưới', plus(-10), NOW), null);
  assert.equal(dueText('Việc nhà mình', plus(281), NOW), null);
  assert.equal(dueText(P9, null, NOW), null);
});

test('mọi giai đoạn của mẫu (trừ Sau cưới) đều có hạn', () => {
  for (const days of [400, 300, 200, 60]) {
    for (const p of buildTemplate(days).phases) {
      assert.equal(dueText(p.label, plus(days), NOW) !== null, p.label !== 'Sau cưới', p.label);
    }
  }
});

test('chọn tối đa 3 việc chưa tick từ giai đoạn Đang làm', () => {
  const ph = (id, status, tasks) => ({ id, label: id, status, tasks: tasks.map(([text, done], i) => ({ id: `${id}${i}`, text, done: !!done })) });
  const phases = [ph('a', 'done', [['qua']]), ph('b', 'current', [['x', true], ['b1']]), ph('c', 'upcoming', [['c1'], ['c2'], ['c3']])];
  assert.deepEqual(pickUpcoming(phases).map((t) => t.task), ['b1', 'c1', 'c2']);
  assert.deepEqual(pickUpcoming([ph('a', 'done', [['qua']]), ph('b', 'upcoming', [['b1']])]).map((t) => t.task), ['b1']);
  assert.deepEqual(pickUpcoming([ph('a', 'done', [['qua']])]), []);
  assert.deepEqual(pickUpcoming(undefined), []);
});

test('chỉ kế hoạch có dấu thời điểm lưu mới được coi là đã lưu', () => {
  assert.equal(isSavedPlan(null), false);
  assert.equal(isSavedPlan({ phases: [], updated_at: null }), false);
  assert.equal(isSavedPlan({ updated_at: '2026-12-16T00:00:00Z' }), true);
});
