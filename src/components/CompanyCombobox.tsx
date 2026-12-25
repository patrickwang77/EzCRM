import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type { Company } from '../services/db';

const RECENT_STORAGE_KEY = 'arm_recent_company_ids';
const MAX_RECENT = 5;
const MAX_VISIBLE_OPTIONS = 50;
const PANEL_EST_HEIGHT = 280;
const PANEL_MIN_WIDTH = 288;

const readRecentIds = (): string[] => {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(id => typeof id === 'string').slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
};

const pushRecentId = (id: string): string[] => {
  if (!id) return readRecentIds();
  const next = [id, ...readRecentIds().filter(item => item !== id)].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
};

type OptionItem =
  | { kind: 'empty'; id: ''; label: string }
  | { kind: 'company'; id: string; company: Company; isRecent: boolean };

export interface CompanyComboboxProps {
  companies: Company[];
  value: string;
  onChange: (companyId: string) => void;
  allowEmpty?: boolean;
  emptyLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  ariaLabel?: string;
  id?: string;
  className?: string;
  priorityIds?: Iterable<string>;
}

export const CompanyCombobox: React.FC<CompanyComboboxProps> = ({
  companies,
  value,
  onChange,
  allowEmpty = true,
  emptyLabel = '全部客戶公司',
  placeholder = '搜尋公司名稱或產業...',
  disabled = false,
  size = 'md',
  ariaLabel,
  id,
  className = '',
  priorityIds,
}) => {
  const reactId = useId();
  const listboxId = `${reactId}-listbox`;
  const getOptionId = (index: number) => `${reactId}-opt-${index}`;

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => readRecentIds());
  const [placement, setPlacement] = useState<{ openUp: boolean; alignRight: boolean }>({
    openUp: false,
    alignRight: false,
  });

  const selectedCompany = useMemo(
    () => companies.find(c => c.id === value) || null,
    [companies, value]
  );

  const prioritySet = useMemo(() => {
    const set = new Set<string>();
    if (priorityIds) {
      for (const pid of priorityIds) {
        if (pid) set.add(pid);
      }
    }
    return set;
  }, [priorityIds]);

  const recentRank = useMemo(() => {
    const map = new Map<string, number>();
    recentIds.forEach((rid, idx) => map.set(rid, idx));
    return map;
  }, [recentIds]);

  const { visibleOptions, totalCompanyMatches, hiddenCount } = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const tokens = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];

    const filtered = tokens.length
      ? companies.filter(c => {
          const haystack = `${c.name} ${c.industry || ''}`.toLowerCase();
          return tokens.every(tok => haystack.includes(tok));
        })
      : [...companies];

    if (!trimmed) {
      filtered.sort((a, b) => {
        const ra = recentRank.has(a.id) ? recentRank.get(a.id)! : Number.POSITIVE_INFINITY;
        const rb = recentRank.has(b.id) ? recentRank.get(b.id)! : Number.POSITIVE_INFINITY;
        if (ra !== rb) return ra - rb;

        const pa = prioritySet.has(a.id) ? 0 : 1;
        const pb = prioritySet.has(b.id) ? 0 : 1;
        if (pa !== pb) return pa - pb;

        return a.name.localeCompare(b.name, 'zh-Hant');
      });
    } else {
      filtered.sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(trimmed) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(trimmed) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.name.localeCompare(b.name, 'zh-Hant');
      });
    }

    const total = filtered.length;
    const sliced = filtered.slice(0, MAX_VISIBLE_OPTIONS);
    const items: OptionItem[] = [];

    if (allowEmpty && !trimmed) {
      items.push({ kind: 'empty', id: '', label: emptyLabel });
    }
    for (const company of sliced) {
      items.push({
        kind: 'company',
        id: company.id,
        company,
        isRecent: !trimmed && recentRank.has(company.id),
      });
    }

    return {
      visibleOptions: items,
      totalCompanyMatches: total,
      hiddenCount: Math.max(0, total - sliced.length),
    };
  }, [companies, query, recentRank, prioritySet, allowEmpty, emptyLabel]);

  const computePlacement = () => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUp = spaceBelow < PANEL_EST_HEIGHT && spaceAbove > spaceBelow;
    const alignRight = rect.left + PANEL_MIN_WIDTH > window.innerWidth - 12;
    setPlacement({ openUp, alignRight });
  };

  const openPanel = () => {
    if (disabled) return;
    setRecentIds(readRecentIds());
    setQuery('');
    computePlacement();
    setIsOpen(true);
  };

  const closePanel = (restoreFocus = false) => {
    setIsOpen(false);
    setQuery('');
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const selectOption = (item: OptionItem) => {
    if (item.kind === 'empty') {
      onChange('');
    } else {
      setRecentIds(pushRecentId(item.id));
      onChange(item.id);
    }
    closePanel(true);
  };

  const handleClear = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onChange('');
    if (isOpen) {
      setIsOpen(false);
      setQuery('');
    }
    triggerRef.current?.focus();
  };

  // Focus search input and highlight currently selected option on open
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    const selectedIdx = visibleOptions.findIndex(opt => opt.id === value);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
    return () => window.cancelAnimationFrame(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Clamp activeIndex when filtered list shrinks
  useEffect(() => {
    if (!isOpen) return;
    if (activeIndex >= visibleOptions.length) {
      setActiveIndex(Math.max(0, visibleOptions.length - 1));
    }
  }, [isOpen, visibleOptions.length, activeIndex]);

  // Scroll active option into view during keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, activeIndex]);

  // Outside pointerdown dismissal
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (visibleOptions.length === 0) return;
      setActiveIndex(prev => (prev + 1) % visibleOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (visibleOptions.length === 0) return;
      setActiveIndex(prev => (prev - 1 + visibleOptions.length) % visibleOptions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const active = visibleOptions[activeIndex];
      if (active) selectOption(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closePanel(true);
    } else if (e.key === 'Tab') {
      setIsOpen(false);
      setQuery('');
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openPanel();
    }
  };

  const showClear = allowEmpty && Boolean(value) && !disabled;
  const triggerText = selectedCompany ? selectedCompany.name : allowEmpty ? emptyLabel : '請選擇公司';
  const isPlaceholder = !selectedCompany;

  const sizeClasses =
    size === 'sm'
      ? 'py-1.5 pl-2.5 rounded-xl text-xs font-semibold'
      : 'py-2 pl-3 rounded-xl text-xs font-medium';

  const bgClasses =
    size === 'sm'
      ? 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'
      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700';

  const activeDescendant =
    isOpen && visibleOptions[activeIndex] ? getOptionId(activeIndex) : undefined;

  return (
    <div ref={containerRef} className={`relative ${className || 'w-full'}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        onClick={() => (isOpen ? closePanel(false) : openPanel())}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full flex items-center justify-between gap-1.5 border text-left transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:opacity-60 disabled:cursor-not-allowed ${sizeClasses} ${bgClasses} ${
          showClear ? 'pr-12' : 'pr-7'
        } ${
          isPlaceholder
            ? 'text-slate-500 dark:text-slate-400'
            : 'text-slate-800 dark:text-slate-100'
        }`}
      >
        <span className="truncate">{triggerText}</span>
      </button>

      {/* Sibling clear + chevron icons (never nest button inside button) */}
      <div className="absolute inset-y-0 right-0 flex items-center gap-0.5 pr-1.5 pointer-events-none">
        {showClear && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="清除已選客戶公司"
            title="清除選擇"
            className="pointer-events-auto p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors"
          >
            <X className="w-3 h-3" aria-hidden="true" />
          </button>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </div>

      {isOpen && (
        <div
          className={`absolute z-50 w-72 sm:w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden ${
            placement.openUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          } ${placement.alignRight ? 'right-0' : 'left-0'}`}
        >
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={isOpen}
                aria-controls={listboxId}
                aria-activedescendant={activeDescendant}
                aria-label={ariaLabel ? `搜尋${ariaLabel}` : '搜尋客戶公司名稱或產業'}
                value={query}
                onChange={e => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleInputKeyDown}
                placeholder={placeholder}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>
          </div>

          <div
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel || '客戶公司清單'}
            className="max-h-64 overflow-y-auto py-1"
          >
            {visibleOptions.length === 0 ? (
              <div className="px-3 py-5 text-center text-xs text-slate-400">
                找不到符合「{query.trim()}」的客戶公司
              </div>
            ) : (
              visibleOptions.map((item, idx) => {
                const isActive = idx === activeIndex;
                const isSelected = item.id === value;
                return (
                  <button
                    key={item.kind === 'empty' ? '__empty__' : item.id}
                    ref={el => {
                      optionRefs.current[idx] = el;
                    }}
                    id={getOptionId(idx)}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectOption(item)}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors ${
                      isActive
                        ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-200'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Check
                        className={`w-3.5 h-3.5 flex-shrink-0 ${
                          isSelected ? 'opacity-100 text-blue-600 dark:text-blue-400' : 'opacity-0'
                        }`}
                        aria-hidden="true"
                      />
                      <span
                        className={`truncate ${
                          item.kind === 'empty'
                            ? 'text-slate-500 dark:text-slate-400 italic'
                            : isSelected
                            ? 'font-bold'
                            : 'font-medium'
                        }`}
                      >
                        {item.kind === 'empty' ? item.label : item.company.name}
                      </span>
                      {item.kind === 'company' && item.isRecent && (
                        <span className="flex-shrink-0 px-1.5 py-0.5 rounded bg-amber-100/80 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 text-[9px] font-bold leading-none">
                          近期
                        </span>
                      )}
                    </div>
                    {item.kind === 'company' && item.company.industry && (
                      <span className="flex-shrink-0 max-w-[100px] truncate text-[10px] text-slate-400 dark:text-slate-500">
                        {item.company.industry}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {hiddenCount > 0 && (
            <div className="px-3 py-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-[10px] text-slate-500 dark:text-slate-400 text-center">
              僅顯示前 {MAX_VISIBLE_OPTIONS} 筆（共 {totalCompanyMatches} 筆符合），請繼續輸入關鍵字縮小範圍
            </div>
          )}
        </div>
      )}
    </div>
  );
};
