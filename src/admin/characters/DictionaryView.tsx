import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { BackToTop, Button, Notice, SkeletonRows } from '../layout/ui';
import { getGameTexts, getLoreTerms, patchGameText, patchLoreTerm } from './loreApi.js';
import { lorePublisher, usePublishStatus } from './lorePublish';
import { useEditor } from './useEditor';
import { recordHref } from './lib/route.mts';
import { byWeaponOrder, DICTIONARY_TABS, dictionaryHref, isDone, mergeSameText, nextTodo, outOfStep, parseDictionaryRoute, progress, sameNameSource, weaponSeries, type DictionaryTab } from './lib/dictionary.mts';
import { PairRow, ViCell } from './components/Pair';
import { SaveBar } from './components/SaveBar';

type Term = {
  code: string; kind: string; nameCn: string; detailCn: string; nameVi: string | null; detailVi: string | null;
  viOrigin: 'admin' | null; state: 'ok' | 'source_changed'; revision: number; usedBy: string[]; skillCodes?: string[];
  twins?: Term[]; // rows merged by identical Chinese (sameText tabs); saved together
};
type Vi = { expectedRevision: number; nameVi: string | null; detailVi: string | null };
// One tab = one source (lore_terms or game_texts) and the kinds it lists; `children` = terms edited with a row
// (a weapon's skills, owner choice 2026-09-27).
type TabConfig = {
  intro: string; kinds: [string, string][];
  load: () => Promise<Term[]>; save: (term: Term, vi: Vi) => Promise<unknown>;
  children?: (term: Term, all: Term[]) => Term[];
  sameText?: boolean; // one row per identical Chinese text of a kind (mergeSameText)
  series?: (term: Term) => string; // sub-groups inside a kind, rows ordered by byWeaponOrder (weapons: 301, 302…)
};

// Game texts are keyed kind + code; the page uses "kind:code" as the term code.
const loadGame = async () => ((await getGameTexts()) as Omit<Term, 'usedBy'>[]).map((t) => ({ ...t, code: `${t.kind}:${t.code}`, usedBy: [] }));
const saveGame = (t: Term, vi: Vi) => patchGameText(t.kind, t.code.slice(t.kind.length + 1), vi);
const TABS: Record<DictionaryTab, TabConfig> = {
  weapons: {
    intro: 'Mỗi vũ khí: tên và kỹ năng của nó (tên + mô tả) sửa cùng một chỗ.',
    kinds: [['weapon', 'Vũ khí']], load: loadGame, save: saveGame,
    children: (t, all) => (t.skillCodes ?? []).flatMap((c) => all.find((x) => x.code === `weapon_skill:${c}`) ?? []),
    series: (t) => weaponSeries(t.code),
  },
  affixes: { intro: 'Tên dòng thuộc tính vũ khí.', kinds: [['weapon_affix', 'Dòng thuộc tính']], load: loadGame, save: saveGame },
  deepen: {
    intro: 'Thâm tạo: hướng, cột và thiên phú theo điểm.',
    kinds: [['job_style', 'Hướng thâm tạo'], ['style_sector', 'Cột thâm tạo'], ['style_talent', 'Thiên phú thâm tạo']], load: loadGame, save: saveGame,
    sameText: true,
  },
  lore: {
    intro: 'Thuật ngữ lore: sửa ở đây đổi cho mọi nhân vật dùng thuật ngữ.',
    kinds: [
      ['organisation', 'Tổ chức'], ['relic_type', 'Loại hiện vật'], ['era', 'Triều đại'],
      ['museum', 'Bảo tàng'], ['era_range', 'Giai đoạn'], ['affinity_level', 'Mức thiện cảm'],
      ['relic_tag', 'Mục phụ hiện vật'],
      ['tea', 'Trà'], ['tea_text', 'Phòng trà'], ['voice_unlock', 'Lồng tiếng'],
    ],
    load: getLoreTerms, save: (t, vi) => patchLoreTerm(t.code, vi),
  },
};

const official = (t: Term) => t.viOrigin === 'admin' && t.state === 'ok';
const twinsOf = (t: Term) => t.twins ?? [t];
const behind = (t: Term) => (t.twins ? outOfStep({ ...t, twins: t.twins }) : []);
const field = (code: string, key: 'nameVi' | 'detailVi') => `${code}|${key}`;

// Shared translations, one tab per part of the game (Vũ khí, Dòng thuộc tính, Thâm tạo, Lore).
export function DictionaryView() {
  const [route, setRoute] = useState(() => parseDictionaryRoute(location.hash));
  useEffect(() => {
    const onHash = () => setRoute(parseDictionaryRoute(location.hash));
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  const scroller = useRef<HTMLDivElement>(null);
  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto max-md:overflow-visible">
      <div className="mx-auto max-w-[1100px] px-4 pb-24 pt-6 md:px-10 md:pt-10">
        <nav aria-label="Phần" className="mb-2 flex flex-wrap gap-x-7 gap-y-2 border-b border-(--border-color) max-md:gap-x-5 max-md:gap-y-0">
          {DICTIONARY_TABS.map(([id, label]) => (
            <a key={id} href={dictionaryHref(id)} aria-current={route.tab === id ? 'page' : undefined}
              className={cn('-mb-px border-b-2 pb-2 text-sm transition-colors max-md:flex max-md:min-h-11 max-md:items-center max-md:pb-0', route.tab === id ? 'border-(--accent) text-(--text-main)' : 'border-transparent text-(--text-muted) hover:text-(--text-main)')}>{label}</a>
          ))}
        </nav>
        <TermsTab key={route.tab} tab={route.tab} code={route.code} />
      </div>
      <BackToTop scroller={scroller} />
    </div>
  );
}

function TermsTab({ tab, code }: { tab: DictionaryTab; code?: string }) {
  const config = TABS[tab];
  const [terms, setTerms] = useState<Term[] | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [todoOnly, setTodoOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(code ?? null);
  const publish = usePublishStatus();

  const load = useCallback(async () => { const all = await config.load(); setTerms(all); return all; }, [config]);
  useEffect(() => { load().catch(() => setError(true)); }, [load]);
  useEffect(() => { if (code) setOpen(code); }, [code]);

  const kinds = useMemo(() => new Set(config.kinds.map(([k]) => k)), [config]);
  const listed = useMemo(() => {
    const rows = (terms ?? []).filter((t) => kinds.has(t.kind));
    const merged = config.sameText ? mergeSameText(rows) : rows;
    return config.series ? [...merged].sort(byWeaponOrder) : merged;
  }, [terms, kinds, config]);
  const sourceOf = useMemo(() => sameNameSource(terms ?? []), [terms]);
  const childrenOf = useCallback((t: Term) => (config.children ? config.children(t, terms ?? []) : []), [config, terms]);
  // The editor's record must keep its identity across re-renders (search, publish status): a new array makes
  // useEditor treat it as a freshly loaded record — typing reset to the saved value, "bản nháp" prompt.
  const groups = useMemo(() => new Map(listed.map((t) => [t.code, [t, ...childrenOf(t)]])), [listed, childrenOf]);
  // A link to a weapon skill (old game-terms links, history) opens the weapon that has it.
  const openRow = useMemo(() => {
    if (!open || listed.some((t) => t.code === open)) return open;
    return listed.find((t) => [...twinsOf(t), ...childrenOf(t)].some((c) => c.code === open))?.code ?? open;
  }, [open, listed, childrenOf]);
  useEffect(() => {
    if (terms && openRow) document.getElementById(`term-${openRow}`)?.scrollIntoView({ block: 'start' });
  }, [terms, openRow]);

  const count = useMemo(() => progress(listed.flatMap((t) => [...twinsOf(t), ...childrenOf(t)])), [listed, childrenOf]);
  const todoOf = useCallback((t: Term) => [...twinsOf(t), ...childrenOf(t)].some((x) => !isDone(x)), [childrenOf]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return listed.filter((t) => {
      const group = [...twinsOf(t), ...childrenOf(t)];
      return (!q || group.some((x) => [x.code, x.nameCn, x.nameVi].some((v) => v?.toLowerCase().includes(q))))
        && (!todoOnly || todoOf(t));
    });
  }, [listed, childrenOf, todoOf, query, todoOnly]);
  // Page order (kind sections in tab order), for "Chưa dịch tiếp" and the series index.
  const ordered = useMemo(() => config.kinds.flatMap(([kind]) => shown.filter((t) => t.kind === kind)), [config, shown]);
  const next = nextTodo(ordered, openRow, todoOf);
  const seriesList = useMemo(() => {
    if (!config.series) return [];
    const by = new Map<string, Term[]>();
    for (const t of ordered) by.set(config.series(t), [...(by.get(config.series(t)) ?? []), t]);
    return [...by].map(([id, rows]) => ({ id, rows, ...progress(rows.flatMap((t) => [...twinsOf(t), ...childrenOf(t)])) }));
  }, [config, ordered, childrenOf]);

  const toggle = (next: string) => {
    if (next === openRow) return;
    if ((window as { __whmxAdminDirty?: boolean }).__whmxAdminDirty && !confirm('Có thay đổi chưa lưu. Rời mục này?')) return;
    history.replaceState(null, '', dictionaryHref(tab, next));
    setOpen(next);
  };

  const row = (t: Term) => {
    const children = childrenOf(t);
    const childTodo = children.filter((c) => !isDone(c)).length;
    return (
      <div key={t.code} id={`term-${t.code}`} className="scroll-mt-20 max-md:scroll-mt-32 border-b border-(--border-color)">
        <button type="button" aria-expanded={openRow === t.code} onClick={() => toggle(t.code)}
          className={cn('grid w-full grid-cols-[1fr_auto] items-baseline gap-3 py-3 text-left transition-colors hover:bg-[linear-gradient(90deg,transparent,var(--bg-surface),transparent)]', openRow === t.code && 'text-(--accent)')}>
          <span className="min-w-0">
            <span lang="zh" className="admin-cn text-[17px]">{t.nameCn}</span>
            <span className="ml-3 text-sm text-(--text-muted)">{t.nameVi ?? <span className="italic text-(--text-muted)">chưa dịch{sourceOf(t) && `, trùng tên ${sourceOf(t)!.code.split(':')[1]}`}</span>}</span>
            {t.nameVi && t.detailCn && !t.detailVi && <span className="ml-3 text-xs italic text-(--text-muted)">chưa dịch mô tả</span>}
            {childTodo > 0 && <span className="ml-3 text-xs italic text-(--text-muted)">{childTodo}/{children.length} kỹ năng chưa dịch</span>}
            {twinsOf(t).length > 1 && <span className="ml-3 text-xs text-(--text-muted)">{twinsOf(t).length} mục{behind(t).length > 0 && `, ${behind(t).length} chưa theo bản dịch này`}</span>}
            {[...twinsOf(t), ...children].some((x) => x.state === 'source_changed') && <span className="ml-3 text-xs text-(--rarity-ssr-text)">Tiếng Trung đã đổi</span>}
          </span>
          <span className="font-mono text-xs text-(--text-muted)">{t.code.split(':').pop()}</span>
        </button>
        {t.usedBy.length > 0 && (
          <details className="pb-2 text-xs text-(--text-muted)">
            <summary className="cursor-pointer max-md:py-3.5">đang dùng bởi {t.usedBy.length} nhân vật</summary>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1">{t.usedBy.map((id) => <a key={id} href={recordHref(id, 'lore')} className="font-mono hover:text-(--text-main) max-md:py-1.5">{id}</a>)}</p>
          </details>
        )}
        {openRow === t.code && <GroupEditor key={t.code} terms={groups.get(t.code)!} reload={load} config={config} sourceOf={sourceOf} />}
      </div>
    );
  };

  return (
    <>
      <p className="mb-6 mt-4 text-sm text-(--text-muted)">
        {config.intro} Chưa dịch thì trang công khai hiện tiếng Trung.{' '}
        {terms && <span className={cn('tabular-nums', count.done < count.total && 'text-(--accent)')}>Đã dịch {count.done}/{count.total}.</span>}{' '}
        {publish.state !== 'idle' && <span role="status" className="text-(--text-muted)">{publish.message}</span>}
      </p>
      <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-baseline gap-x-6 gap-y-2 border-b border-(--border-strong) bg-(--bg-main) pb-3 pt-2 transition-colors focus-within:border-(--accent) max-md:gap-x-4">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm mã, tên Trung hoặc Việt" aria-label="Tìm trong từ điển"
          className="max-md:min-h-11 max-md:basis-full min-w-0 flex-1 border-0 bg-transparent text-lg text-(--text-main) outline-none placeholder:text-(--text-muted) focus-visible:outline-none" />
        <label className="flex items-center gap-2 text-[13px] text-(--text-muted) max-md:min-h-11"><input type="checkbox" className="max-md:size-5" checked={todoOnly} onChange={(e) => setTodoOnly(e.target.checked)} /> Chỉ hiện chưa dịch</label>
        {terms && <button type="button" disabled={!next} onClick={() => next && toggle(next.code)} className="text-[13px] text-(--accent) transition-colors hover:text-(--text-main) disabled:text-(--text-muted) max-md:min-h-11">{next ? 'Chưa dịch tiếp →' : 'Đã dịch hết'}</button>}
      </div>
      {seriesList.length > 1 && (
        <nav aria-label="Bộ vũ khí" className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] tabular-nums">
          {seriesList.map((g) => (
            <button key={g.id} type="button" onClick={() => document.getElementById(`series-${g.id}`)?.scrollIntoView({ block: 'start' })}
              className={cn('transition-colors hover:text-(--text-main) max-md:min-h-11', g.done < g.total ? 'text-(--text-main)' : 'text-(--text-muted)')}>
              {g.id} <span className={g.done < g.total ? 'text-(--accent)' : undefined}>{g.done}/{g.total}</span>
            </button>
          ))}
        </nav>
      )}
      {error && <Notice className="my-4">Không tải được từ điển. <Button variant="ghost" onClick={() => { setError(false); load().catch(() => setError(true)); }}>Thử lại</Button></Notice>}
      {!terms && !error && <SkeletonRows count={8} />}
      {terms && config.kinds.map(([kind, heading]) => {
        const group = shown.filter((t) => t.kind === kind);
        if (!group.length) return null;
        return (
          <section key={kind} aria-label={heading} className="mt-10">
            <h3 className="mb-1 text-[13px] uppercase tracking-[.3em] text-(--accent)">{heading}</h3>
            {config.series
              ? seriesList.filter((g) => g.rows[0].kind === kind).map((g) => (
                <section key={g.id} id={`series-${g.id}`} aria-label={`Bộ ${g.id}`} className="mt-6 scroll-mt-20 max-md:scroll-mt-32 first-of-type:mt-2">
                  <h4 className="flex items-baseline gap-3 border-b border-(--border-strong) pb-1.5 text-sm">
                    <span>Bộ {g.id}</span>
                    <span className={cn('text-xs tabular-nums', g.done < g.total ? 'text-(--accent)' : 'text-(--text-muted)')}>{g.done}/{g.total}</span>
                  </h4>
                  {g.rows.map(row)}
                </section>
              ))
              : group.map(row)}
          </section>
        );
      })}
    </>
  );
}

// One editor for a row and its children (one Lưu, one Ctrl+S, one unsaved-changes flag); each changed term is
// saved with its own revision.
function GroupEditor({ terms, reload, config, sourceOf }: { terms: Term[]; reload: () => Promise<Term[]>; config: TabConfig; sourceOf: (t: Term) => Term | undefined }) {
  const toRecord = useCallback((list: Term[]) => Object.fromEntries(list.flatMap((t) => [
    [field(t.code, 'nameVi'), { value: t.nameVi ?? '', source: null, official: official(t) }],
    [field(t.code, 'detailVi'), { value: t.detailVi ?? '', source: null, official: official(t) }],
  ])), []);
  const record = useMemo(() => toRecord(terms), [terms, toRecord]);
  const keys = useMemo(() => Object.keys(record), [record]);
  const pick = useCallback((all: Term[]) => {
    const found = terms.map((t) => all.find((x) => x.code === t.code));
    return found.every(Boolean) ? toRecord(found as Term[]) : null;
  }, [terms, toRecord]);
  const save = useCallback(async (c: Record<string, string | null>) => {
    for (const t of terms) {
      const name = field(t.code, 'nameVi'); const detail = field(t.code, 'detailVi');
      if (!(name in c) && !(detail in c)) continue;
      const vi = { nameVi: name in c ? c[name] : t.nameVi, detailVi: detail in c ? c[detail] : t.detailVi };
      for (const x of twinsOf(t)) {
        if (official(x) && x.nameVi === vi.nameVi && x.detailVi === vi.detailVi) continue; // already this translation
        await config.save(x, { expectedRevision: x.revision, ...vi });
      }
    }
    lorePublisher.schedule();
  }, [terms, config]);
  const find = useCallback(async () => pick(await reload()), [pick, reload]);
  const peek = useCallback(async () => pick(await config.load()), [pick, config]);
  const editor = useEditor({ scope: 'term', id: terms[0].code, record, keys, save, reload: find, peek });
  const lagging = behind(terms[0]);
  const [applying, setApplying] = useState<string | null>(null);
  const applyAll = async () => {
    setApplying('Đang áp dụng…');
    try {
      for (const x of lagging) await config.save(x, { expectedRevision: x.revision, nameVi: terms[0].nameVi, detailVi: terms[0].detailVi });
      lorePublisher.schedule();
      setApplying(null);
    } catch { setApplying('Áp dụng chưa xong. Tải lại trang rồi thử lại.'); }
    await reload().catch(() => undefined);
  };
  const labels = Object.fromEntries(terms.flatMap((t, i) => {
    const who = i === 0 ? '' : `Kỹ năng ${t.nameVi || t.nameCn}: `;
    return [[field(t.code, 'nameVi'), `${who}Tên`], [field(t.code, 'detailVi'), `${who}Mô tả`]];
  }));
  const notes = (t: Term, key: string) => {
    const same = key === field(t.code, 'nameVi') && !editor.draft[key] ? sourceOf(t) : undefined;
    return (
    <>
      {same && (
        <button type="button" onClick={() => editor.setField(key, same.nameVi ?? '')} className="text-(--accent) hover:text-(--text-main)">Dùng “{same.nameVi}” như {same.code.split(':')[1]}</button>
      )}
      {!official(t) && Boolean(t.nameVi || t.detailVi) && t.state === 'source_changed' && key === field(t.code, 'nameVi') && !editor.confirmed.includes(key) && (
        <button type="button" onClick={() => { editor.confirm(field(t.code, 'nameVi')); editor.confirm(field(t.code, 'detailVi')); }} className="hover:text-(--text-main)">Giữ bản dịch</button>
      )}
      <span className="ml-auto tabular-nums">{(editor.draft[key] ?? '').length} ký tự</span>
    </>
    );
  };
  return (
    <div className="-mx-4 mb-3 bg-(--bg-surface) md:-mx-8">
      {twinsOf(terms[0]).length > 1 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3 text-xs text-(--text-muted) md:px-8">
          <span>Dùng chung cho {twinsOf(terms[0]).length} mục cùng chữ Trung: <span className="font-mono">{twinsOf(terms[0]).map((x) => x.code.split(':')[1]).join(', ')}</span>.</span>
          {lagging.length > 0 && official(terms[0]) && (
            <Button variant="ghost" disabled={Boolean(editor.dirtyCount) || applying === 'Đang áp dụng…'} onClick={() => void applyAll()}>Áp dụng bản dịch này cho {lagging.length} mục còn lại</Button>
          )}
          {applying && <span role="status">{applying}</span>}
        </p>
      )}
      {terms.map((t, i) => (
        <div key={t.code} className={cn(i > 0 && 'border-t border-(--border-color)')}>
          {i > 0 && <p className="px-4 pt-3 text-[11px] uppercase tracking-[.2em] text-(--text-muted) md:px-8">Kỹ năng {i}</p>}
          <PairRow id={`${t.code}-name`} label="Tên" original={t.nameCn}>
            <ViCell id={`${t.code}-name`} value={editor.draft[field(t.code, 'nameVi')] ?? ''} dirty={field(t.code, 'nameVi') in editor.changes} placeholder="Tên tiếng Việt…" onChange={(v) => editor.setField(field(t.code, 'nameVi'), v)} notes={notes(t, field(t.code, 'nameVi'))} />
          </PairRow>
          {t.detailCn && (
            <PairRow id={`${t.code}-detail`} label="Mô tả" original={t.detailCn}>
              <ViCell id={`${t.code}-detail`} value={editor.draft[field(t.code, 'detailVi')] ?? ''} dirty={field(t.code, 'detailVi') in editor.changes} multiline placeholder="Mô tả tiếng Việt…" onChange={(v) => editor.setField(field(t.code, 'detailVi'), v)} notes={notes(t, field(t.code, 'detailVi'))} />
            </PairRow>
          )}
        </div>
      ))}
      <SaveBar {...editor} labels={labels} />
    </div>
  );
}
