// server/profile/lore-document.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupKey, buildLoreDocument, buildPointer } from './lore-document.mjs';

test('same profiles give the same immutable file name', () => {
  const a = buildLoreDocument([['A0001', { record_id: '1' }]]);
  assert.equal(a.fileName, buildLoreDocument([['A0001', { record_id: '1' }]]).fileName);
  assert.match(a.fileName, /^lore\.[0-9a-f]{12}\.json$/);
  assert.notEqual(a.fileName, buildLoreDocument([['A0001', { record_id: '2' }]]).fileName);
  assert.deepEqual(JSON.parse(a.body), { version: 1, characters: { A0001: { record_id: '1' } }, skins: {}, names: {} });
});

test('pointer and backup key', () => {
  const now = new Date('2026-09-24T23:59:00Z');
  assert.deepEqual(JSON.parse(buildPointer('lore.abc.json', now)), { file: 'lore.abc.json', publishedAt: '2026-09-24T23:59:00.000Z' });
  assert.equal(backupKey('production', now), 'backups/lore/production/2026-09-24.json.gz');
});

// Skin name/story overrides from Admin Trang phục (spec 2026-12-17-skin-text-admin §4).
test('skin overrides: web key names, sorted, empty values dropped', () => {
  const doc = buildLoreDocument([], [
    { skinId: 'B0002003', fieldName: 'description_vi', value: 'Mô tả B' },
    { skinId: 'A0001003', fieldName: 'name_vi', value: 'Tên A' },
    { skinId: 'A0001003', fieldName: 'description_vi', value: '  ' },
    { skinId: 'C0003003', fieldName: 'name_vi', value: null },
  ]);
  assert.equal(doc.body, JSON.stringify({ version: 1, characters: {}, skins: { A0001003: { name_vi: 'Tên A' }, B0002003: { story_vi: 'Mô tả B' } }, names: {} }));
});

// Admin Tổng quan character names (spec 2026-12-17-character-names-publish §3); tags stay workbook-only.
test('character name overrides: sorted, empty and tags dropped', () => {
  const doc = buildLoreDocument([], [], [
    { characterId: 'W0097', fieldName: 'nickname_vi', value: 'Kells' },
    { characterId: 'A0001', fieldName: 'tags_vi', value: 'Viễn Chiến' },
    { characterId: 'A0001', fieldName: 'name_vi', value: ' Tên ' },
    { characterId: 'A0001', fieldName: 'fullname_vi', value: '' },
  ]);
  assert.deepEqual(JSON.parse(doc.body).names, { A0001: { name_vi: 'Tên' }, W0097: { nickname_vi: 'Kells' } });
});
