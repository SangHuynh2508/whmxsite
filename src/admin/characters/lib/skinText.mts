// Skin name/story translation state in Admin Trang phục (spec 2026-12-17-skin-text-admin §3, §6).
// An override (any state but cleared) is what the owner approved and what gets published; without one the web
// shows the workbook draft ("bản thô").
import type { FieldState, Skin } from '../types';

export const PUBLISHED_KEYS = ['skinNameVi', 'descriptionVi'] as const;
export type SkinTextStatus = 'done' | 'raw' | 'todo';

// The story only counts when the game has one (base skins have none).
const fieldsOf = (s: Skin) => [s.skinNameVi, ...(s.descriptionCn?.trim() ? [s.descriptionVi] : [])];
const approved = (f: FieldState) => f.override != null && f.override.trim() !== '';

export function skinTextStatus(s: Skin): SkinTextStatus {
  const fields = fieldsOf(s);
  if (fields.some((f) => !approved(f) && !f.source?.trim())) return 'todo';
  return fields.every(approved) ? 'done' : 'raw';
}

export function skinTextCounts(skins: Skin[]) {
  const fields = skins.flatMap(fieldsOf);
  return { done: fields.filter(approved).length, total: fields.length };
}

// `official:false` lets the editor's confirm ("Duyệt bản thô") send the shown draft as a change (lib/fields.mts).
export const withOfficial = (s: Skin): Skin => ({
  ...s,
  skinNameVi: { ...s.skinNameVi, official: approved(s.skinNameVi) },
  descriptionVi: { ...s.descriptionVi, official: approved(s.descriptionVi) },
});
