// src/features/profile/api/loreOverlay.test.mts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGameDocument, loadLoreOverlay, mergeCharacterNames, mergeLoreOverlay, mergeSkinTexts } from './loreOverlay.mts';

const POINTER = 'https://cdn.example/lore/production/lore.pointer.json';
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

test('loads pointer then content relative to the pointer', async () => {
  const seen: string[] = [];
  const fetchImpl = async (url: string) => {
    seen.push(url);
    return url.endsWith('pointer.json') ? ok({ file: 'lore.0123456789ab.json' }) : ok({ version: 1, characters: { A0001: { record_id: '1' } } });
  };
  const overlay = await loadLoreOverlay(POINTER, fetchImpl as typeof fetch);
  assert.deepEqual(seen, [POINTER, 'https://cdn.example/lore/production/lore.0123456789ab.json']);
  assert.deepEqual(overlay?.characters, { A0001: { record_id: '1' } });
});

test('returns null on 404, bad pointer, bad version, or missing URL', async () => {
  assert.equal(await loadLoreOverlay(undefined), null);
  assert.equal(await loadLoreOverlay(POINTER, (async () => new Response('', { status: 404 })) as typeof fetch), null);
  assert.equal(await loadLoreOverlay(POINTER, (async () => ok({ file: '../evil.json' })) as typeof fetch), null);
  const wrongVersion = async (url: string) => (url.endsWith('pointer.json') ? ok({ file: 'lore.0123456789ab.json' }) : ok({ version: 2, characters: {} }));
  assert.equal(await loadLoreOverlay(POINTER, wrongVersion as typeof fetch), null);
});

test('times out instead of blocking the page', async () => {
  const hang = ((_url: string, init?: RequestInit) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  })) as typeof fetch;
  const started = Date.now();
  assert.equal(await loadLoreOverlay(POINTER, hang, 50), null);
  assert.ok(Date.now() - started < 1000);
});

test('merge replaces only known characters', () => {
  const data = { characters: { A0001: { profile: { record_id: 'old' } }, A0002: { profile: { record_id: 'keep' } } } };
  const count = mergeLoreOverlay(data, { version: 1, characters: { A0001: { record_id: 'new' }, Z9999: { record_id: 'x' } } });
  assert.equal(count, 1);
  assert.deepEqual(data.characters.A0001.profile, { record_id: 'new' });
  assert.deepEqual(data.characters.A0002.profile, { record_id: 'keep' });
});

test('the pointer is always revalidated (no-cache): a reload right after a publish must not reuse the old pointer', async () => {
  const init: (RequestInit | undefined)[] = [];
  const fetchImpl = async (url: string, options?: RequestInit) => {
    init.push(options);
    return url.endsWith('pointer.json') ? ok({ file: 'lore.0123456789ab.json' }) : ok({ version: 1, characters: {} });
  };
  await loadLoreOverlay(POINTER, fetchImpl as typeof fetch);
  assert.equal(init[0]?.cache, 'no-cache');
});

test('game document: game.pointer.json next to the lore pointer, then its game.<hash>.json; anything odd → null', async () => {
  const seen: string[] = [];
  const doc = { version: 1, refs: { weapon: {} }, texts: {}, builds: { D0017: [] } };
  const fetchImpl = async (url: string) => {
    seen.push(url);
    return url.endsWith('pointer.json') ? ok({ file: 'game.0123456789ab.json' }) : ok(doc);
  };
  assert.deepEqual(await loadGameDocument(POINTER, fetchImpl as typeof fetch), doc);
  assert.deepEqual(seen, ['https://cdn.example/lore/production/game.pointer.json', 'https://cdn.example/lore/production/game.0123456789ab.json']);
  assert.equal(await loadGameDocument(undefined), null);
  assert.equal(await loadGameDocument(POINTER, (async () => ok({ file: 'lore.0123456789ab.json' })) as typeof fetch), null);
  const noBuilds = async (url: string) => (url.endsWith('pointer.json') ? ok({ file: 'game.0123456789ab.json' }) : ok({ version: 1, refs: {} }));
  assert.equal(await loadGameDocument(POINTER, noBuilds as typeof fetch), null);
});

// Admin Trang phục name/story (spec 2026-12-17-skin-text-admin §5).
test('skin texts from the lore file replace name_vi / story_vi and count the skins that changed', () => {
  const data = { characters: { A0001: { skins: [
    { skinID: 'A0001001', name_vi: 'Gốc', story_vi: '' },
    { skinID: 'A0001003', name_vi: 'Tên thô', story_vi: 'Mô tả thô' },
  ] } } };
  const overlay = { version: 1 as const, characters: {}, skins: { A0001003: { story_vi: 'Mô tả mới' }, A0001001: { name_vi: 'Gốc' }, Z9999003: { name_vi: 'x' } } };
  assert.equal(mergeSkinTexts(data, overlay), 1); // A0001001 is approved as it is: nothing to re-render
  assert.deepEqual(data.characters.A0001.skins[1], { skinID: 'A0001003', name_vi: 'Tên thô', story_vi: 'Mô tả mới' });
  assert.equal(mergeSkinTexts(data, null), 0);
  assert.equal(mergeSkinTexts(data, { version: 1, characters: {} }), 0); // a lore file from before the skins section
});

test('character names from the lore file replace the workbook names and count the characters that changed', () => {
  const data = { characters: { A0001: { name_vi: 'Thô', fullname_vi: 'Thô đủ', nickname_vi: '' }, A0003: { name_vi: 'Giữ' } } };
  const overlay = { version: 1 as const, characters: {}, names: { A0001: { nickname_vi: 'Gương' }, A0003: { name_vi: 'Giữ' }, Z9999: { name_vi: 'x' } } };
  assert.equal(mergeCharacterNames(data, overlay), 1);
  assert.deepEqual(data.characters.A0001, { name_vi: 'Thô', fullname_vi: 'Thô đủ', nickname_vi: 'Gương' });
  assert.equal(mergeCharacterNames(data, { version: 1, characters: {} }), 0);
});

test('Admin text with markup characters is not merged (legacy views use innerHTML)', () => {
  const data = { characters: { A0001: { name_vi: 'Thô', skins: [{ skinID: 'A0001003', story_vi: 'Thô' }] } } };
  const overlay = { version: 1 as const, characters: {}, names: { A0001: { name_vi: 'A" onmouseover="x' } }, skins: { A0001003: { story_vi: '<img src=x onerror=alert(1)>' } } };
  assert.equal(mergeCharacterNames(data, overlay), 0);
  assert.equal(mergeSkinTexts(data, overlay), 0);
  assert.equal(data.characters.A0001.name_vi, 'Thô');
  assert.equal(mergeSkinTexts(data, { ...overlay, skins: { A0001003: { story_vi: 'Nói "xin chào"' } } }), 1); // quotes are fine in a story
});
