import assert from 'node:assert/strict';
import test from 'node:test';

import { changesFor } from './fields.mts';
import { skinTextCounts, skinTextStatus, withOfficial } from './skinText.mts';
import type { FieldState, Skin } from '../types';

const f = (source: string | null, override: string | null = null): FieldState => ({ value: override ?? source, source, override, state: override == null ? 'none' : 'active' });
const skin = (name: FieldState, story: FieldState, storyCn = '故事') =>
  ({ skinId: 'A0001003', descriptionCn: storyCn, skinNameVi: name, descriptionVi: story, obtainVi: f(null) }) as unknown as Skin;

test('status: approved overrides, workbook drafts, missing VI; a skin without a CN story counts its name only', () => {
  assert.equal(skinTextStatus(skin(f('Tên', 'Tên'), f('Thô', 'Sửa'))), 'done');
  assert.equal(skinTextStatus(skin(f('Tên', 'Tên'), f('Thô'))), 'raw');
  assert.equal(skinTextStatus(skin(f('Tên'), f(null))), 'todo');
  assert.equal(skinTextStatus(skin(f('Tên', 'Tên'), f(null), '')), 'done');
  assert.deepEqual(skinTextCounts([skin(f('Tên', 'Tên'), f('Thô')), skin(f('Tên'), f(null), '')]), { done: 1, total: 3 });
});

test('"Duyệt bản thô" sends the shown draft; an approved field sends nothing', () => {
  const rec = withOfficial(skin(f('Tên thô'), f('Mô tả', 'Mô tả'))) as unknown as Record<string, unknown>;
  const draft = { skinNameVi: 'Tên thô', descriptionVi: 'Mô tả' };
  assert.deepEqual(changesFor(draft, rec, ['skinNameVi', 'descriptionVi'], ['skinNameVi', 'descriptionVi']), { skinNameVi: 'Tên thô' });
  assert.deepEqual(changesFor(draft, rec, ['skinNameVi', 'descriptionVi']), {});
});
