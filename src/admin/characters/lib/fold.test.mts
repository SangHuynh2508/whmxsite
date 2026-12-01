import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches } from './fold.mts';

test('picker search ignores marks and word order, keeps Chinese', () => {
  assert.ok(matches('Tấn công % 攻击力', 'tan cong'));
  assert.ok(matches('Lộ Biên Cấm Hành Đao 路边禁行刀 30112', 'dao lo bien'));
  assert.ok(matches('Lộ Biên Cấm Hành Đao 路边禁行刀', '禁行'));
  assert.ok(matches('anything', '  '));
  assert.ok(!matches('Sinh lực 生命值', 'tan'));
});
