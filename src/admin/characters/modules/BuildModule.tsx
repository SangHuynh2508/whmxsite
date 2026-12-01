import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, Field, Notice, SectionTitle, Select, SkeletonRows, describeError, inputClass, statusOf } from '../../layout/ui';
import { loadCharacterDetail, loadGameData } from '../../../data/loader.js';
import { createBuild, deleteBuild, getBuilds, saveBuild } from '../buildApi.js';
import { lorePublisher, usePublishStatus } from '../lorePublish';
import { MAX_COLUMN, MAX_DEEPENS, MAX_TOTAL, MAX_WEAPONS, addDeepen, addWeapon, buildErrors, emptyBuild, move, pickLevel, sameDoc, setPoint, totalPoints, type BuildDoc } from '../lib/buildDoc.mts';
import type { ModuleProps } from '../types';
import { Picker, type PickOption } from '../components/Picker';

// Shapes of GET /api/admin/builds/characters/:id (server/builds/build-editor.mjs).
type Name = { cn: string; vi: string | null };
type Editor = {
  character: { id: string; job: number | null; styleIds: string[]; recommendedStyleId: string | null };
  builds: { id: string; revision: number; doc: BuildDoc }[];
  catalogue: {
    weapons: { id: string; rare: number; icon: string | null; name: Name; skills: { id: string; name: Name; detail: Name }[] }[];
    affixes: { id: string; percent: boolean; name: Name }[];
    styles: { id: string; name: Name; icon: string | null; sectors: { id: string; name: Name; talents: { id: string; text: Name }[][] }[] }[];
  };
};
// Skills and character names come from the site's own data.json (same source the public tab uses).
type SiteItem = { id: string; name: string; cn: string; icon: string };
type Site = { skills: SiteItem[]; characters: SiteItem[] };
type DirtyFlag = { __whmxAdminDirty?: boolean };

const nm = (n: Name | undefined) => n?.vi || n?.cn || '';
// VI with the in-game Chinese after it, so the owner can match what the game shows: "Tỉ lệ bạo kích (暴击率)".
const withCn = (n: Name | undefined) => (n?.vi && n.vi !== n.cn ? `${n.vi} (${n.cn})` : n?.cn ?? '');
const asset = (path?: string) => (path ? (path.startsWith('/') ? path : `/${path}`) : '');
const siteOption = (x: SiteItem): PickOption => ({ value: x.id, label: x.name, cn: x.cn, icon: x.icon || undefined });
const withDefaults = (doc: Partial<BuildDoc>): BuildDoc => ({ ...emptyBuild(null), ...doc });
// Phone jump list (the sections are long: one 深造 alone is ~1 000 px).
const SECTIONS = [['info', 'Thông tin'], ['weapons', 'Vũ khí'], ['affixes', 'Dòng thuộc tính'], ['deepens', 'Thâm tạo'], ['rotations', 'Xoay vòng kỹ năng'], ['teams', 'Đội hình']] as const;
const sectionClass = 'scroll-mt-16 max-md:scroll-mt-32'; // below the sticky bar (phones: record header + bar)

async function loadSite(characterId: string): Promise<Site> {
  const data = await loadGameData();
  if (data.characters[characterId]) await loadCharacterDetail(characterId); // skills: docs/DATA_SPLIT.md
  type Level = { name_vi?: string; name_cn?: string; icon?: string };
  const all = Object.values(data.characters) as { id: string; name_vi?: string; name_cn?: string; icon?: string }[];
  return {
    skills: (data.characters[characterId]?.skills ?? []).map((s: { group_id: string; levels?: Level[] }) => {
      const first = s.levels?.[0];
      return { id: s.group_id, name: first?.name_vi || first?.name_cn || s.group_id, cn: first?.name_cn ?? '', icon: asset(first?.icon) };
    }),
    characters: all.map((c) => ({ id: c.id, name: c.name_vi || c.name_cn || c.id, cn: c.name_cn ?? '', icon: asset(c.icon) })).sort((a, b) => a.name.localeCompare(b.name, 'vi')),
  };
}

// Build module: the character's builds as tabs; everything is picked from game data, only labels/notes are typed.
export function BuildModule({ data }: ModuleProps) {
  const id = data.character.characterId;
  const [editor, setEditor] = useState<Editor | null>(null);
  const [site, setSite] = useState<Site | null>(null);
  const [active, setActive] = useState(0); // index into editor.builds; builds.length = a new, unsaved build
  const [draft, setDraft] = useState<BuildDoc | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ReactNode>(null);
  const [loadError, setLoadError] = useState(false);
  const publish = usePublishStatus();

  const open = useCallback((next: Editor, index: number) => {
    setEditor(next);
    setActive(index);
    const build = next.builds[index];
    setDraft(build ? withDefaults(build.doc) : emptyBuild(next.character.recommendedStyleId));
  }, []);
  const load = useCallback(async (index = 0) => {
    setLoadError(false);
    try {
      const [next, nextSite] = await Promise.all([getBuilds(id) as Promise<Editor>, loadSite(id)]);
      setSite(nextSite);
      open(next, Math.min(index, next.builds.length));
    } catch { setLoadError(true); }
  }, [id, open]);
  useEffect(() => { void load(); }, [load]);

  const current = editor?.builds[active];
  const baseline = useMemo(() => (editor ? (current ? withDefaults(current.doc) : emptyBuild(editor.character.recommendedStyleId)) : null), [editor, current]);
  const dirty = Boolean(draft && baseline && !sameDoc(draft, baseline));

  // Same leave-page guard as the other modules (AdminApp's capture listener reads the flag).
  useEffect(() => {
    (window as DirtyFlag).__whmxAdminDirty = dirty;
    const onUnload = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    addEventListener('beforeunload', onUnload);
    return () => { removeEventListener('beforeunload', onUnload); (window as DirtyFlag).__whmxAdminDirty = false; };
  }, [dirty]);

  if (loadError) return <Notice className="m-4">Không tải được build của {id}. <Button variant="ghost" onClick={() => load(active)}>Thử lại</Button></Notice>;
  if (!editor || !site || !draft) return <SkeletonRows />;

  const choose = (index: number) => {
    if (index === active) return;
    if (dirty && !confirm('Có thay đổi chưa lưu. Bỏ và mở build khác?')) return;
    setProblem(null);
    open(editor, index);
  };
  const upd = (patch: Partial<BuildDoc>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const save = async () => {
    setBusy(true);
    setProblem(null);
    const doc = { ...draft, tips: draft.tips.map((t) => t.trim()).filter(Boolean) };
    try {
      if (current) await saveBuild(current.id, current.revision, doc);
      else await createBuild(id, doc);
      lorePublisher.schedule();
      await load(active);
    } catch (failure) {
      const details = (failure as { payload?: { error?: { details?: { path: string; code: string }[] } } }).payload?.error?.details;
      if (details) setProblem(<ul className="list-disc pl-5">{buildErrors(details).map((line) => <li key={line}>{line}</li>)}</ul>);
      else if (statusOf(failure) === 409) setProblem(<>Build này vừa được lưu ở nơi khác. <Button variant="ghost" onClick={() => load(active)}>Tải bản mới</Button> (thay đổi của bạn sẽ mất)</>);
      else setProblem(describeError(failure));
    } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!current || !confirm(`Xoá build "${current.doc.name || `Build ${active + 1}`}"? Lịch sử vẫn giữ bản cuối.`)) return;
    setBusy(true);
    try { await deleteBuild(current.id, current.revision); lorePublisher.schedule(); await load(0); }
    catch (failure) { setProblem(describeError(failure)); }
    finally { setBusy(false); }
  };
  const jump = (key: string) => {
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    document.getElementById(`build-${key}`)?.scrollIntoView({ behavior, block: 'start' });
  };

  const { catalogue } = editor;
  const weaponOf = (weaponId: string) => catalogue.weapons.find((w) => w.id === weaponId);
  const styleOf = (styleId: string | undefined) => catalogue.styles.find((s) => s.id === styleId);
  const skillOf = (skillId: string) => site.skills.find((s) => s.id === skillId);
  const skillName = (skillId: string) => skillOf(skillId)?.name ?? skillId;
  const characterOf = (characterId: string) => site.characters.find((c) => c.id === characterId);
  const weaponOptions: PickOption[] = catalogue.weapons.map((x) => ({ value: x.id, label: nm(x.name), cn: x.name.cn, icon: x.icon ? `/assets/items/${x.icon}.png` : undefined, meta: `★${x.rare}` }));
  const affixOptions: PickOption[] = catalogue.affixes.map((x) => ({ value: x.id, label: `${nm(x.name)}${x.percent ? ' %' : ''}`, cn: x.name.cn }));
  const styleOptions: PickOption[] = catalogue.styles.map((x) => ({ value: x.id, label: nm(x.name), cn: x.name.cn, icon: x.icon ? `/assets/styles/${x.icon}.png` : undefined, meta: x.id === editor.character.recommendedStyleId ? 'game gợi ý' : undefined }));
  const skillOptions = site.skills.map(siteOption);
  const characterOptions = site.characters.map(siteOption);
  const tabs = [...editor.builds.map((b, i) => b.doc.name || `Build ${i + 1}`), ...(active === editor.builds.length ? ['Build mới'] : [])];

  // Below lg the window scrolls (not this box), so the bar sticks to the window: under the record header on phones.
  return (
    <div className="min-h-0 flex-1 lg:overflow-y-auto max-md:[&_button]:min-h-11 max-md:[&_input:not([type=checkbox])]:h-11 max-md:[&_select]:h-11">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-(--border-color) bg-(--bg-main) px-4 py-2 max-md:top-14 max-md:flex-nowrap max-md:gap-1 max-md:px-1 max-md:py-1.5 lg:px-6">
        <Select aria-label="Chọn build" value={String(active)} onChange={(e) => choose(Number(e.target.value))} className="min-w-0 flex-1 md:hidden">
          {tabs.map((label, i) => <option key={i} value={i}>{label}</option>)}
          {active !== editor.builds.length && <option value={editor.builds.length}>+ Thêm build</option>}
        </Select>
        <Select aria-label="Đến phần" value="" onChange={(e) => jump(e.target.value)} className="min-w-0 flex-1 md:hidden">
          <option value="">Đến phần…</option>
          {SECTIONS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select>
        <nav aria-label="Các build" className="flex flex-wrap gap-1 max-md:hidden">
          {tabs.map((label, i) => (
            <button key={i} type="button" aria-current={i === active ? 'true' : undefined} onClick={() => choose(i)}
              className={cn('rounded-md px-3 py-1.5 text-[13px]', i === active ? 'bg-(--bg-elevated) text-(--text-main)' : 'text-(--text-muted) hover:text-(--text-main)')}>
              {label}
            </button>
          ))}
          {active !== editor.builds.length && <Button variant="ghost" onClick={() => choose(editor.builds.length)}>+ Thêm build</Button>}
        </nav>
        <span className="ml-auto text-xs text-(--text-muted) max-md:hidden" role="status">{publish.state !== 'idle' ? publish.message : dirty ? 'Chưa lưu' : ''}</span>
        {current && <Button variant="ghost" disabled={busy} onClick={remove} className="max-md:hidden">Xoá build</Button>}
        <Button variant="primary" disabled={busy || !dirty} onClick={save} className="flex-none">{busy ? 'Đang lưu…' : current ? 'Lưu' : 'Tạo build'}</Button>
      </div>
      {publish.state !== 'idle' && <p role="status" className="px-4 pt-2 text-xs text-(--text-muted) md:hidden">{publish.message}</p>}
      {problem && <Notice className="mx-4 mt-3 lg:mx-6">{problem}</Notice>}

      <div className="grid max-w-[1100px] gap-10 px-4 py-6 lg:px-6">
        <section id="build-info" className={sectionClass}>
          <SectionTitle>Thông tin</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
            <Field label="Tên build (tab)"><input className={cn(inputClass, 'h-9')} value={draft.name} maxLength={60} onChange={(e) => upd({ name: e.target.value })} placeholder="Chuẩn, Boss…" /></Field>
            <Field label="Đánh giá"><input className={cn(inputClass, 'h-9')} value={draft.rating} maxLength={20} onChange={(e) => upd({ rating: e.target.value })} placeholder="S, 9/10…" /></Field>
          </div>
          <Field label="Tóm tắt" className="mt-3"><textarea className={cn(inputClass, 'min-h-20 py-2')} value={draft.summary} maxLength={2000} onChange={(e) => upd({ summary: e.target.value })} /></Field>
        </section>

        <section id="build-weapons" className={sectionClass}>
          <SectionTitle aside={<span className="text-xs text-(--text-muted)">{draft.weapons.length}/{MAX_WEAPONS}</span>}>Vũ khí</SectionTitle>
          {draft.weapons.map((w, i) => {
            const weapon = weaponOf(w.weaponId);
            const set = (patch: Partial<typeof w>) => upd({ weapons: draft.weapons.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
            return (
              <div key={i} className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-(--border-color) pb-3 sm:grid-cols-[2fr_1fr_auto]">
                <span className="col-span-2 flex items-center gap-2 sm:col-span-1">
                  {weapon?.icon && <img src={`/assets/items/${weapon.icon}.png`} alt="" className="size-9 flex-none object-contain" />}
                  <Picker label={`Vũ khí ${i + 1}`} value={w.weaponId} onPick={(weaponId) => set({ weaponId })} className="min-w-0 max-w-none flex-1"
                    options={weapon ? weaponOptions : [{ value: w.weaponId, label: `${w.weaponId} (không có trong danh sách)` }, ...weaponOptions]} />
                </span>
                <input aria-label={`Nhãn vũ khí ${i + 1}`} className={cn(inputClass, 'h-9')} value={w.label} maxLength={60} placeholder="Chịu đòn, Hồi năng…" onChange={(e) => set({ label: e.target.value })} />
                <Mover index={i} count={draft.weapons.length} label={`vũ khí ${i + 1}`}
                  onMove={(d) => upd({ weapons: move(draft.weapons, i, d) })} onRemove={() => upd({ weapons: draft.weapons.filter((_, j) => j !== i) })} />
                {weapon?.skills.map((s) => <p key={s.id} className="col-span-2 text-xs text-(--text-muted) sm:col-span-3"><b className="font-medium text-(--text-main)">{withCn(s.name)}</b> — {nm(s.detail)}</p>)}
              </div>
            );
          })}
          <Picker label="Thêm vũ khí…" disabled={draft.weapons.length >= MAX_WEAPONS} options={weaponOptions} onPick={(weaponId) => setDraft(addWeapon(draft, weaponId))} />
          {!catalogue.weapons.length && <p className="text-sm text-(--text-muted)">Chưa có dữ liệu vũ khí (chạy importer kho game).</p>}
        </section>

        <section id="build-affixes" className={sectionClass}>
          <SectionTitle>Dòng thuộc tính</SectionTitle>
          <label className="mb-3 flex items-center gap-2 text-sm max-md:min-h-11"><input type="checkbox" className="max-md:size-5" checked={draft.affixes.noReroll} onChange={(e) => upd({ affixes: { ...draft.affixes, noReroll: e.target.checked } })} /> Không cần tẩy luyện vũ khí</label>
          {draft.affixes.groups.map((g, i) => {
            const set = (patch: Partial<typeof g>) => upd({ affixes: { ...draft.affixes, groups: draft.affixes.groups.map((x, j) => (j === i ? { ...x, ...patch } : x)) } });
            return (
              <div key={i} className="mb-3 grid gap-2 border-b border-(--border-color) pb-3">
                <span className="flex gap-2">
                  <input aria-label={`Nhãn nhóm ${i + 1}`} className={cn(inputClass, 'h-9')} value={g.label} maxLength={60} placeholder="Ưu tiên, Thay thế…" onChange={(e) => set({ label: e.target.value })} />
                  <Button variant="ghost" onClick={() => upd({ affixes: { ...draft.affixes, groups: draft.affixes.groups.filter((_, j) => j !== i) } })}>Bỏ nhóm</Button>
                </span>
                <PickList items={g.affixIds.map((a) => { const x = catalogue.affixes.find((y) => y.id === a); return { key: a, text: x ? `${withCn(x.name)}${x.percent ? ' %' : ''}` : a }; })} onRemove={(k) => set({ affixIds: g.affixIds.filter((_, j) => j !== k) })} onMove={(k, d) => set({ affixIds: move(g.affixIds, k, d) })} />
                <Picker label="Thêm dòng…" options={affixOptions} onPick={(a) => set({ affixIds: [...g.affixIds, a] })} />
              </div>
            );
          })}
          <Button onClick={() => upd({ affixes: { ...draft.affixes, groups: [...draft.affixes.groups, { label: '', affixIds: [] }] } })}>+ Thêm nhóm</Button>
        </section>

        <section id="build-deepens" className={sectionClass}>
          <SectionTitle>Thâm tạo</SectionTitle>
          {draft.deepens.map((d, n) => {
            const set = (patch: Partial<typeof d>) => upd({ deepens: draft.deepens.map((x, j) => (j === n ? { ...x, ...patch } : x)) });
            return (
              <div key={n} className="mb-3 grid gap-3 border-b border-(--border-color) pb-3">
                <span className="flex flex-wrap items-center gap-2">
                  <input aria-label={`Nhãn thâm tạo ${n + 1}`} className={cn(inputClass, 'h-9 max-w-48')} value={d.label} maxLength={60} placeholder="Chuẩn, Lục Trí…" onChange={(e) => set({ label: e.target.value })} />
                  <Picker label={`Hướng thâm tạo ${n + 1}`} className="w-72 max-md:w-full" value={d.styleId} options={styleOptions} onPick={(styleId) => set({ styleId })} />
                  <span className={cn('text-xs', totalPoints(d) === MAX_TOTAL ? 'text-(--accent)' : 'text-(--text-muted)')}>{totalPoints(d)}/{MAX_TOTAL} điểm</span>
                  <Button variant="ghost" onClick={() => upd({ deepens: draft.deepens.filter((_, j) => j !== n) })}>Bỏ</Button>
                </span>
                <div className="grid grid-cols-2 gap-x-2 gap-y-4 sm:grid-cols-4 sm:gap-3">
                  {(styleOf(d.styleId)?.sectors ?? []).map((sector, i) => {
                    const lit = d.points[i] ?? 0;
                    return (
                      <div key={sector.id} role="group" aria-label={`Thâm tạo ${n + 1} · ${nm(sector.name)}`}>
                        <p className="mb-1 flex justify-between gap-2 px-2 text-xs text-(--text-muted)"><span>{nm(sector.name)}{sector.name.vi && <span lang="zh" className="ml-1.5 opacity-70">{sector.name.cn}</span>}</span><span className="admin-num">{lit}/{MAX_COLUMN}</span></p>
                        <ol className="grid">
                          {sector.talents.map((point, p) => (
                            <li key={p}>
                              <button type="button" aria-pressed={p < lit} title={point.map((t) => t.text.cn).join(' / ')} onClick={() => setDraft(setPoint(draft, n, i, pickLevel(lit, p + 1)))}
                                className={cn('flex w-full items-start gap-2 rounded-md px-2 py-1 text-left text-xs focus-visible:outline-2 focus-visible:outline-(--accent) max-md:items-center',
                                  p < lit ? 'bg-(--admin-gold-bg) text-(--text-main)' : 'text-(--text-muted) hover:bg-(--bg-elevated) hover:text-(--text-main)')}>
                                <span className="admin-num w-3 flex-none">{p + 1}</span>{point.map((t) => nm(t.text)).join(' / ')}
                              </button>
                            </li>
                          ))}
                        </ol>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <Button disabled={draft.deepens.length >= MAX_DEEPENS || !catalogue.styles.length}
            onClick={() => setDraft(addDeepen(draft, editor.character.recommendedStyleId ?? catalogue.styles[0].id))}>+ Thêm thâm tạo</Button>
        </section>

        <section id="build-rotations" className={sectionClass}>
          <SectionTitle>Xoay vòng kỹ năng</SectionTitle>
          {draft.rotations.map((r, i) => {
            const set = (patch: Partial<typeof r>) => upd({ rotations: draft.rotations.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
            const setStep = (k: number, note: string) => set({ steps: r.steps.map((s, j) => (j === k ? { ...s, note } : s)) });
            return (
              <div key={i} className="mb-3 grid gap-2 border-b border-(--border-color) pb-3">
                <span className="flex gap-2">
                  <input aria-label={`Nhãn xoay vòng ${i + 1}`} className={cn(inputClass, 'h-9')} value={r.label} maxLength={60} placeholder="Lượt đầu, Tam Trí…" onChange={(e) => set({ label: e.target.value })} />
                  <Button variant="ghost" onClick={() => upd({ rotations: draft.rotations.filter((_, j) => j !== i) })}>Bỏ</Button>
                </span>
                <textarea aria-label={`Ghi chú xoay vòng ${i + 1}`} className={cn(inputClass, 'min-h-16 py-2')} value={r.note} maxLength={500} placeholder="Ghi chú cho cả vòng (tuỳ chọn): điều kiện, lượt đầu…" onChange={(e) => set({ note: e.target.value })} />
                {/* One row per step: phones put the note under the name, wider screens beside it. */}
                {r.steps.length > 0 && (
                  <ol className="grid min-w-0 gap-2 md:gap-1">
                    {r.steps.map((s, k) => (
                      <li key={k} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="flex min-w-0 flex-1 items-center gap-2 text-sm md:w-52 md:flex-none">{k + 1}.{skillOf(s.skillId)?.icon && <img src={skillOf(s.skillId)!.icon} alt="" className="size-7 flex-none object-contain" />}<span className="truncate">{skillName(s.skillId)}</span></span>
                        <input aria-label={`Ghi chú bước ${k + 1} của xoay vòng ${i + 1}`} className={cn(inputClass, 'h-8 min-w-0 max-md:order-last max-md:basis-full md:flex-1')} value={s.note} maxLength={60} placeholder="Ghi chú bước (tuỳ chọn), vd: dùng lên Thố Động" onChange={(e) => setStep(k, e.target.value)} />
                        <Mover index={k} count={r.steps.length} label={skillName(s.skillId)}
                          onMove={(d) => set({ steps: move(r.steps, k, d) })} onRemove={() => set({ steps: r.steps.filter((_, j) => j !== k) })} />
                      </li>
                    ))}
                  </ol>
                )}
                <Picker label="Thêm kỹ năng…" options={skillOptions} onPick={(s) => set({ steps: [...r.steps, { skillId: s, note: '' }] })} />
              </div>
            );
          })}
          <Button onClick={() => upd({ rotations: [...draft.rotations, { label: '', note: '', steps: [] }] })}>+ Thêm xoay vòng</Button>
          <Field label="Mẹo (mỗi dòng một mẹo)" className="mt-4"><textarea className={cn(inputClass, 'min-h-24 py-2')} value={draft.tips.join('\n')} onChange={(e) => upd({ tips: e.target.value.split('\n') })} /></Field>
        </section>

        <section id="build-teams" className={sectionClass}>
          <SectionTitle>Đội hình</SectionTitle>
          {draft.teams.map((t, i) => {
            const set = (patch: Partial<typeof t>) => upd({ teams: draft.teams.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
            return (
              <div key={i} className="mb-3 grid gap-2 border-b border-(--border-color) pb-3">
                <span className="flex gap-2">
                  <input aria-label={`Tên đội ${i + 1}`} className={cn(inputClass, 'h-9')} value={t.label} maxLength={60} placeholder="Đội chính…" onChange={(e) => set({ label: e.target.value })} />
                  <Button variant="ghost" onClick={() => upd({ teams: draft.teams.filter((_, j) => j !== i) })}>Bỏ đội</Button>
                </span>
                <PickList items={t.characterIds.map((c) => { const x = characterOf(c); return { key: c, text: x ? (x.cn && x.cn !== x.name ? `${x.name} (${x.cn})` : x.name) : c, icon: x?.icon }; })} onRemove={(k) => set({ characterIds: t.characterIds.filter((_, j) => j !== k) })} onMove={(k, d) => set({ characterIds: move(t.characterIds, k, d) })} />
                <Picker label="Thêm nhân vật…" wide options={characterOptions} onPick={(c) => set({ characterIds: [...t.characterIds, c] })} />
                <input aria-label={`Ghi chú đội ${i + 1}`} className={cn(inputClass, 'h-9')} value={t.note} maxLength={500} placeholder="Ghi chú" onChange={(e) => set({ note: e.target.value })} />
              </div>
            );
          })}
          <Button onClick={() => upd({ teams: [...draft.teams, { label: '', characterIds: [], note: '' }] })}>+ Thêm đội hình</Button>
          <Field label="Khác" className="mt-4"><input className={cn(inputClass, 'h-9')} value={draft.teamOther} maxLength={500} onChange={(e) => upd({ teamOther: e.target.value })} /></Field>
        </section>
        {/* Phones: delete lives at the end of the build, away from Lưu in the sticky bar. */}
        {current && <Button variant="ghost" disabled={busy} onClick={remove} className="justify-self-start md:hidden">Xoá build này</Button>}
      </div>
    </div>
  );
}

// ↑ ↓ reorder, ✕ removes (set apart so it is not hit by mistake). 44 px on phones.
function Mover({ index, count, label, onMove, onRemove }: { index: number; count: number; label: string; onMove: (delta: number) => void; onRemove: () => void }) {
  const btn = 'grid size-8 flex-none place-items-center rounded-md text-(--text-muted) hover:bg-(--bg-elevated) hover:text-(--text-main) focus-visible:outline-2 focus-visible:outline-(--accent) disabled:opacity-30 max-md:size-11';
  return (
    <span className="flex flex-none items-center">
      <button type="button" aria-label={`Đưa ${label} lên`} disabled={index === 0} onClick={() => onMove(-1)} className={btn}><ArrowUp size={16} aria-hidden /></button>
      <button type="button" aria-label={`Đưa ${label} xuống`} disabled={index === count - 1} onClick={() => onMove(1)} className={btn}><ArrowDown size={16} aria-hidden /></button>
      <button type="button" aria-label={`Bỏ ${label}`} onClick={onRemove} className={cn(btn, 'ml-2')}><X size={16} aria-hidden /></button>
    </span>
  );
}

// Ordered picks (affixes, team members): one row each.
function PickList({ items, onRemove, onMove }: { items: { key: string; text: string; icon?: string }[]; onRemove: (index: number) => void; onMove: (index: number, delta: number) => void }) {
  if (!items.length) return null;
  return (
    <ol className="grid min-w-0">
      {items.map(({ key, text, icon }, i) => (
        <li key={`${key}-${i}`} className="flex min-w-0 items-center gap-2 text-sm">
          <span className="flex min-w-0 flex-1 items-center gap-2">{i + 1}.{icon && <img src={icon} alt="" className="size-7 flex-none rounded-full object-cover" />}<span className="truncate">{text}</span></span>
          <Mover index={i} count={items.length} label={text} onMove={(d) => onMove(i, d)} onRemove={() => onRemove(i)} />
        </li>
      ))}
    </ol>
  );
}
