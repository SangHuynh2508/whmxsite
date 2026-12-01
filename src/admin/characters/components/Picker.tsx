import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { inputClass } from '../../layout/ui';
import { matches } from '../lib/fold.mts';

// One choice: VI label, the Chinese as seen in game, an icon, and a short tag (★5, %…).
export type PickOption = { value: string; label: string; cn?: string; icon?: string; meta?: string };

// Searchable picker for game data (weapons, affixes, 深造, skills, characters), in place of a long native select:
// type to filter (no marks needed, Chinese works), ↑ ↓ Enter, Esc closes. With `value` it shows the pick;
// without, it is an "add" button that resets after each pick.
export function Picker({ label, options, value, onPick, disabled, wide, className }: {
  label: string; options: PickOption[]; value?: string; onPick: (value: string) => void; disabled?: boolean;
  wide?: boolean; // two columns on wider screens (characters)
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const picked = options.find((o) => o.value === value);
  const shown = useMemo(() => options.filter((o) => matches(`${o.label} ${o.cn ?? ''} ${o.value} ${o.meta ?? ''}`, query)), [options, query]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  useEffect(() => { list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' }); }, [active]);
  // Opened near the bottom of the screen, the list would hang off it: bring the whole panel into view.
  useEffect(() => { if (open) list.current?.parentElement?.scrollIntoView({ block: 'nearest' }); }, [open]);

  const show = () => { setQuery(''); setActive(Math.max(0, options.findIndex((o) => o.value === value))); setOpen(true); };
  const pick = (option: PickOption | undefined) => { if (!option) return; onPick(option.value); setOpen(false); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(shown[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
  };

  return (
    <div ref={box} className={cn('relative max-w-sm', className)}>
      <button type="button" aria-label={label} aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={() => (open ? setOpen(false) : show())}
        className={cn(inputClass, 'flex h-9 w-full items-center gap-2 pr-8 text-left disabled:opacity-50')}>
        {picked ? <OptionText option={picked} /> : <span className="truncate text-(--text-muted)">{label}</span>}
        <ChevronDown size={14} aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-(--text-muted)" />
      </button>
      {open && (
        <div className={cn('absolute left-0 top-full z-30 mt-1 w-[min(28rem,calc(100vw-2rem))] rounded-[6px] border border-(--border-strong) bg-(--bg-elevated)', wide && 'sm:w-[min(40rem,calc(100vw-2rem))]')}>
          <input autoFocus role="combobox" aria-expanded aria-controls={listId} aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined} aria-label={`Tìm: ${label}`}
            value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKey} placeholder="Gõ tên Việt, Trung hoặc mã…"
            className="h-11 w-full border-0 border-b border-(--border-color) bg-transparent px-3 text-sm text-(--text-main) outline-none placeholder:text-(--text-muted)" />
          <ul ref={list} id={listId} role="listbox" aria-label={label} className={cn('grid max-h-[min(26rem,60vh)] overflow-y-auto p-1', wide && 'sm:grid-cols-2')}>
            {shown.map((o, i) => (
              <li key={o.value} id={`${listId}-${i}`} data-index={i} role="option" aria-selected={o.value === value}
                onPointerEnter={() => setActive(i)} onClick={() => pick(o)}
                className={cn('flex min-h-12 cursor-pointer items-center gap-3 rounded-[6px] px-2 py-1.5', i === active && 'bg-(--bg-surface-hover)', o.value === value && 'text-(--accent)')}>
                <OptionText option={o} big />
              </li>
            ))}
            {!shown.length && <li className="px-3 py-4 text-sm text-(--text-muted)">Không có mục khớp.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function OptionText({ option, big }: { option: PickOption; big?: boolean }) {
  return (
    <>
      {option.icon && <img src={option.icon} alt="" loading="lazy" className={cn('flex-none object-contain', big ? 'size-10' : 'size-6')} />}
      <span className={cn('min-w-0 flex-1', !big && 'truncate')}>
        <span className={cn(big ? 'block text-sm' : 'text-sm')}>{option.label}</span>
        {option.cn && option.cn !== option.label && <span lang="zh" className={cn('text-(--text-muted)', big ? 'block text-xs' : 'ml-2 text-xs')}>{option.cn}</span>}
      </span>
      {option.meta && <span className="flex-none text-xs tabular-nums text-(--text-muted)">{option.meta}</span>}
    </>
  );
}
