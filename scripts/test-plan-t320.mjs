// T-320: giai đoạn theo ngày cưới (H8) và thao tác ghi lên kế hoạch (H3–H5).
import test from 'node:test';
import assert from 'node:assert/strict';
import { viewPhases } from '../src/planPhases.js';
import { applyOp } from '../src/planOps.js';
import { pickUpcoming } from '../src/upcoming.js';

const now = Date.parse('2026-12-15T19:00:00Z'); // 02:00 ngày 16/12/2026 giờ VN
const ph = (label, status = 'upcoming') => ({ id: label, label, status, tasks: [{ id: 'a', text: 'x', done: false }] });
const statuses = (phases, date) => viewPhases(phases, date, now).map((p) => p.status);

test('giai đoạn theo số ngày còn lại, đúng biên R = e, không theo trạng thái lưu', () => {
  const plan = [ph('12–10 tháng trước cưới', 'current'), ph('9–6 tháng trước cưới'), ph('Sau cưới')];
  assert.deepEqual(statuses(plan, '2027-10-13'), ['current', 'upcoming', 'upcoming']); // R = 301
  assert.deepEqual(statuses(plan, '2027-10-12'), ['done', 'current', 'upcoming']); // R = 300
  assert.deepEqual(statuses(plan, '2026-01-01'), ['done', 'done', 'current']);
});

test('chưa có ngày hoặc có tên ngoài bảng thì giữ trạng thái đã lưu', () => {
  const plan = [ph('Việc nhà mình'), ph('9–6 tháng trước cưới', 'current')];
  assert.deepEqual(statuses(plan, '2027-10-12'), ['upcoming', 'current']);
  assert.deepEqual(statuses(plan, null), ['upcoming', 'current']);
});

test('sửa, xoá chỉ đổi đúng dòng; mốc xếp lại theo giờ, trùng giờ giữ thứ tự', () => {
  const doc = { phases: [ph('p')], rundown: [{ id: '1', time: '09:00' }, { id: '2', time: '11:00' }, { id: '3', time: '14:00' }] };
  const moved = applyOp(doc, { type: 'edit', list: 'run', id: '3', patch: { time: '09:00' } });
  assert.deepEqual(moved.rundown.map((r) => r.id), ['1', '3', '2']);
  assert.deepEqual(applyOp(doc, { type: 'delete', list: 'task', phId: 'p', id: 'a' }).phases[0].tasks, []);
  assert.deepEqual(doc.phases[0].tasks.length, 1);
});

test('"Sắp tới" lấy việc theo giai đoạn Đang làm của tab Kế hoạch, không theo trạng thái lưu (H10)', () => {
  const plan = [ph('12–10 tháng trước cưới', 'current'), ph('9–6 tháng trước cưới'), ph('Sau cưới')];
  assert.deepEqual(pickUpcoming(viewPhases(plan, '2027-10-12', now)).map((i) => i.phase), ['9–6 tháng trước cưới', 'Sau cưới']);
});
