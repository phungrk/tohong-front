import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emailError } from '../src/ui/authEmail.js';

test('ô trống hoặc toàn khoảng trắng', () => {
  for (const v of ['', '   ']) assert.equal(emailError(v), 'Nhập email để tiếp tục.');
});
test('sai định dạng', () => {
  for (const v of ['abc', 'abc@def', 'a b@c.vn', 'a@@c.vn']) assert.equal(emailError(v), 'Email chưa đúng định dạng, ví dụ ban@email.com.');
});
test('email đúng, kể cả có khoảng trắng hai đầu', () => {
  for (const v of ['ban@email.com', ' lan.nguyen+cuoi@example.com.vn ']) assert.equal(emailError(v), null);
});
