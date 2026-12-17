// server/profile/lore-document.mjs
import { createHash } from 'node:crypto';

export const POINTER_NAME = 'lore.pointer.json';
export const GAME_POINTER_NAME = 'game.pointer.json'; // server/game/game-document.mjs, same folder as the lore files
export const VOICE_POINTER_NAME = 'voice.pointer.json'; // server/profile/voice-document.mjs
export const IMMUTABLE = 'public, max-age=31536000, immutable';
export const POINTER_CACHE = 'public, max-age=60';

// skinTexts: Admin Trang phục overrides [{skinId, fieldName: 'name_vi'|'description_vi', value}] → `skins`
// (spec 2026-12-17-skin-text-admin §4); the web overlays them on data.json's name_vi / story_vi.
// characterTexts: Admin Tổng quan overrides [{characterId, fieldName, value}] → `names` (spec
// 2026-12-17-character-names-publish §3); tags_vi stays workbook-only (the tag filter keys on it).
const SKIN_KEY = { name_vi: 'name_vi', description_vi: 'story_vi' };
const NAME_KEY = { name_vi: 'name_vi', fullname_vi: 'fullname_vi', nickname_vi: 'nickname_vi' };
function overrideMap(rows, idKey, keyMap) {
  const out = {};
  for (const t of [...rows].sort((a, b) => a[idKey].localeCompare(b[idKey]) || a.fieldName.localeCompare(b.fieldName))) {
    const value = typeof t.value === 'string' ? t.value.trim() : '';
    if (value && keyMap[t.fieldName]) (out[t[idKey]] ??= {})[keyMap[t.fieldName]] = value;
  }
  return out;
}
export function buildLoreDocument(profiles, skinTexts = [], characterTexts = []) {
  const skins = overrideMap(skinTexts, 'skinId', SKIN_KEY);
  const names = overrideMap(characterTexts, 'characterId', NAME_KEY);
  const body = JSON.stringify({ version: 1, characters: Object.fromEntries(profiles), skins, names });
  const hash = createHash('sha256').update(body).digest('hex').slice(0, 12);
  return { body, hash, fileName: `lore.${hash}.json` };
}
export const buildPointer = (fileName, date) => JSON.stringify({ file: fileName, publishedAt: date.toISOString() });
export const backupKey = (envName, date) => `backups/lore/${envName}/${date.toISOString().slice(0, 10)}.json.gz`;
