import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { castRangeText } from './castRange.mts';

const VI: Record<string, string> = { rgPassive: 'Nội tại', rgSelf: 'Bản thân', rgFull: 'Toàn bản đồ', rgAuto: 'Tự động', rgCells: '{n} ô', rgCross: 'Chữ thập' };
const t = (range: string, type = 'Edge', passive = false) => castRangeText(range, type, passive, (k) => VI[k]);

test('cast range shows the far end, like the game tag', () => {
  assert.equal(t('1,5'), '5 ô'); // 射程5格
  assert.equal(t('0,2'), '2 ô'); // an ally skill that reaches 2 cells is not "Bản thân"
  assert.equal(t('1,1', 'Cross'), '1 ô');
  assert.equal(t('2,3', 'Cross'), 'Chữ thập 2–3 ô'); // 十字3格, cannot target the adjacent cell
  assert.equal(t('1,4', 'Dash'), 'Chữ thập 4 ô'); // 十字4格
});

test('self, whole map, passive, no data', () => {
  assert.equal(t('0,0', 'Cross'), 'Bản thân');
  assert.equal(t('0,0', 'FullMap'), 'Toàn bản đồ');
  assert.equal(t('0,99'), 'Toàn bản đồ');
  assert.equal(t('0,0', 'Cross', true), 'Nội tại');
  assert.equal(t('', '', true), 'Nội tại');
  assert.equal(t(''), 'Tự động');
});

test('data.json keeps both ends of the range', () => {
  const chars = JSON.parse(readFileSync(new URL('../../../public/data.json', import.meta.url), 'utf8')).characters;
  assert.equal(chars.W0145.skills[2].levels[0].select_range, '1,5');
  assert.equal(chars.W0057.skills[1].levels[0].select_range, '0,2');
});
