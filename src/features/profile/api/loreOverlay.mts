// src/features/profile/api/loreOverlay.mts
// DB-owned lore text published on R2 (architecture §11). Any failure keeps the CN in data.json.
export type SkinText = { name_vi?: string; story_vi?: string };
export type CharacterNames = { name_vi?: string; fullname_vi?: string; nickname_vi?: string };
export type LoreOverlay = { version: 1; characters: Record<string, unknown>; skins?: Record<string, SkinText>; names?: Record<string, CharacterNames> };
type GameData = { characters?: Record<string, { profile?: unknown; skins?: ({ skinID?: string } & SkinText)[] } & CharacterNames> };

// A published DB document: tiny pointer → immutable content file next to it. Any failure → null (the page keeps
// what it has). 20 s: loaded after the page renders (never blocks it); the lore file is ~0.3–1.8 MB.
export async function loadPointed<T>(pointerUrl: string | undefined, fileName: RegExp, valid: (doc: any) => boolean, fetchImpl: typeof fetch, timeoutMs: number, label: string): Promise<T | null> {
  if (!pointerUrl) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // no-cache: revalidate the tiny pointer every load (304 when unchanged), so a reload right after a publish
    // shows it — the pointer's max-age=60 kept the previous file for up to a minute.
    const pointerResponse = await fetchImpl(pointerUrl, { signal: controller.signal, cache: 'no-cache' });
    if (!pointerResponse.ok) throw new Error(`pointer HTTP ${pointerResponse.status}`);
    const pointer = await pointerResponse.json();
    if (typeof pointer?.file !== 'string' || !fileName.test(pointer.file)) throw new Error('invalid pointer');
    const response = await fetchImpl(new URL(pointer.file, pointerUrl).toString(), { signal: controller.signal });
    if (!response.ok) throw new Error(`${label} HTTP ${response.status}`);
    const doc = await response.json();
    if (!valid(doc)) throw new Error(`invalid ${label} document`);
    return doc as T;
  } catch (error) {
    console.warn(`[${label}] not loaded:`, error instanceof Error ? error.message : error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const isObject = (v: unknown) => typeof v === 'object' && v !== null;

export function loadLoreOverlay(pointerUrl?: string, fetchImpl: typeof fetch = fetch, timeoutMs = 20000): Promise<LoreOverlay | null> {
  return loadPointed(pointerUrl, /^lore\.[0-9a-f]{12}\.json$/, (doc) => doc?.version === 1 && isObject(doc.characters), fetchImpl, timeoutMs, 'lore');
}

// Game database + builds (server/game/game-document.mjs), published next to the lore pointer: no extra setting.
export type GameDocument = { version: 1; refs: Record<string, Record<string, any>>; texts: Record<string, Record<string, GameText>>; builds: Record<string, any[]>; tierLists?: import('../../tier-list/tierView.mts').PublishedList[] };
export type GameText = { cn: string; vi: string | null; detail: string; detail_vi: string | null };
export function loadGameDocument(lorePointerUrl?: string, fetchImpl: typeof fetch = fetch, timeoutMs = 20000): Promise<GameDocument | null> {
  const pointerUrl = lorePointerUrl ? new URL('game.pointer.json', lorePointerUrl).toString() : undefined;
  return loadPointed(pointerUrl, /^game\.[0-9a-f]{12}\.json$/, (doc) => doc?.version === 1 && isObject(doc.refs) && isObject(doc.texts) && isObject(doc.builds), fetchImpl, timeoutMs, 'game');
}

export function mergeLoreOverlay(gameData: GameData, overlay: LoreOverlay | null): number {
  if (!overlay || !gameData.characters) return 0;
  let merged = 0;
  for (const [id, profile] of Object.entries(overlay.characters)) {
    const character = gameData.characters[id];
    if (character && profile && typeof profile === 'object') {
      character.profile = profile;
      merged += 1;
    }
  }
  return merged;
}

// Legacy views put names and stories into innerHTML unescaped, names also into attributes (alt, data-search); they
// used to come only from the workbook. Admin text that could open a tag (or, for names, close an attribute) is
// not merged: the workbook text stays. Stories never go into an attribute, so a straight quote is fine there.
const safeText = (v: unknown, attr = true): v is string => typeof v === 'string' && !(attr ? /[<>"]/ : /[<>]/).test(v);

// Admin Trang phục name/story overrides (server buildLoreDocument `skins`) over data.json's workbook text.
// Returns how many skins now read differently, so the caller re-renders only when something changed.
export function mergeSkinTexts(gameData: GameData, overlay: LoreOverlay | null): number {
  const texts = overlay?.skins;
  if (!texts || !gameData.characters) return 0;
  let changed = 0;
  for (const character of Object.values(gameData.characters)) {
    for (const skin of character.skins ?? []) {
      const t = skin.skinID ? texts[skin.skinID] : undefined;
      if (!t) continue;
      let differs = false;
      for (const key of ['name_vi', 'story_vi'] as const) {
        if (safeText(t[key], key === 'name_vi') && t[key] !== skin[key]) { skin[key] = t[key]; differs = true; }
      }
      if (differs) changed += 1;
    }
  }
  return changed;
}

// Admin Tổng quan name overrides (server buildLoreDocument `names`) over data.json's workbook names.
export function mergeCharacterNames(gameData: GameData, overlay: LoreOverlay | null): number {
  if (!overlay?.names || !gameData.characters) return 0;
  let changed = 0;
  for (const [id, names] of Object.entries(overlay.names)) {
    const character = gameData.characters[id];
    if (!character) continue;
    let differs = false;
    for (const key of ['name_vi', 'fullname_vi', 'nickname_vi'] as const) {
      if (safeText(names[key]) && names[key] !== character[key]) { character[key] = names[key]; differs = true; }
    }
    if (differs) changed += 1;
  }
  return changed;
}
