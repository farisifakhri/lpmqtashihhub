import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { clsx } from 'clsx';

const normalizeOptions = (options = []) => (
  Array.isArray(options)
    ? options.map((item) => (
      Array.isArray(item)
        ? { value: String(item[0] ?? ''), label: String(item[1] ?? '') }
        : { value: String(item?.value ?? ''), label: String(item?.label ?? '') }
    ))
    : Object.entries(options).map(([value, label]) => ({ value: String(value), label: String(label) }))
);

/**
 * Dropdown pilihan dengan kotak pencarian sticky di bagian atas panel.
 * Mendukung navigasi keyboard (ArrowUp/ArrowDown/Enter/Escape), klik di luar panel,
 * serta menghentikan propagasi Escape agar tidak menutup Modal pembungkus.
 */
export const SearchableSelect = ({
  id,
  options = [],
  value = '',
  onChange,
  placeholder = 'Pilih opsi',
  searchPlaceholder = 'Cari...',
  clearLabel = 'Kosongkan pilihan',
  emptyMessage = 'Data tidak ditemukan.',
  allowClear = true,
  disabled = false,
  className = '',
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  'aria-label': ariaLabel,
}) => {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const listboxId = `${fieldId}-listbox`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const searchInputRef = useRef(null);
  const optionRefs = useRef([]);

  const normalizedOptions = useMemo(() => normalizeOptions(options), [options]);
  const selectedValue = String(value ?? '');
  const selectedOption = useMemo(
    () => normalizedOptions.find((item) => item.value === selectedValue) || null,
    [normalizedOptions, selectedValue],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filteredOptions = useMemo(() => {
    if (!normalizedQuery) return normalizedOptions;
    return normalizedOptions.filter((item) => item.label.toLowerCase().includes(normalizedQuery));
  }, [normalizedOptions, normalizedQuery]);

  const visibleItems = useMemo(() => {
    if (allowClear && !normalizedQuery) {
      return [{ value: '', label: clearLabel, isClear: true }, ...filteredOptions];
    }
    return filteredOptions;
  }, [allowClear, clearLabel, filteredOptions, normalizedQuery]);

  const closeDropdown = (restoreFocus = false) => {
    setOpen(false);
    setQuery('');
    setActiveIndex(-1);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const openDropdown = () => {
    if (disabled) return;
    setOpen(true);
    const initialIndex = visibleItems.findIndex((item) => item.value === selectedValue);
    setActiveIndex(initialIndex >= 0 ? initialIndex : (visibleItems.length > 0 ? 0 : -1));
  };

  const selectValue = (nextValue) => {
    onChange?.(nextValue);
    closeDropdown(true);
  };

  // Fokus otomatis ke kolom pencarian saat panel dibuka
  useEffect(() => {
    if (!open) return undefined;
    searchInputRef.current?.focus();
    return undefined;
  }, [open]);

  // Klik di luar dropdown menutup panel dan mereset kata kunci pencarian
  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
        setQuery('');
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  // Cegah Escape menutup Modal induk ketika dropdown sedang terbuka (capture phase lebih dulu dari Modal)
  useEffect(() => {
    if (!open) return undefined;
    const handleEscapeCapture = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        setOpen(false);
        setQuery('');
        setActiveIndex(-1);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleEscapeCapture, true);
    return () => window.removeEventListener('keydown', handleEscapeCapture, true);
  }, [open]);

  // Gulir item aktif agar tetap terlihat saat navigasi keyboard
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeIndex]);

  const handleQueryChange = (event) => {
    const nextQuery = event.target.value;
    setQuery(nextQuery);
    const nextTerm = nextQuery.trim().toLowerCase();
    const nextFiltered = nextTerm
      ? normalizedOptions.filter((item) => item.label.toLowerCase().includes(nextTerm))
      : normalizedOptions;
    const nextCount = (allowClear && !nextTerm ? 1 : 0) + nextFiltered.length;
    setActiveIndex(nextCount > 0 ? 0 : -1);
  };

  const handleTriggerKeyDown = (event) => {
    if (disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!open) {
        openDropdown();
      }
    }
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (visibleItems.length === 0) return;
      setActiveIndex((current) => (current + 1) % visibleItems.length);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (visibleItems.length === 0) return;
      setActiveIndex((current) => (current <= 0 ? visibleItems.length - 1 : current - 1));
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      if (activeIndex >= 0 && activeIndex < visibleItems.length) {
        selectValue(visibleItems[activeIndex].value);
      }
      return;
    }

    if (event.key === 'Tab') {
      closeDropdown(false);
    }
  };

  const activeOptionId = open && activeIndex >= 0 && activeIndex < visibleItems.length
    ? `${listboxId}-option-${activeIndex}`
    : undefined;

  return (
    <div ref={containerRef} className={clsx('relative', className)}>
      <button
        ref={triggerRef}
        id={fieldId}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        aria-label={ariaLabel}
        onClick={() => (open ? closeDropdown(false) : openDropdown())}
        onKeyDown={handleTriggerKeyDown}
        className={clsx(
          'flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border bg-surface px-3 py-2 text-left text-sm outline-none transition-colors',
          open
            ? 'border-brand-700 ring-2 ring-brand-700/20'
            : 'border-line hover:border-line-strong focus:border-brand-700 focus:ring-2 focus:ring-brand-700/20',
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        )}
      >
        <span className={clsx('truncate', selectedOption ? 'text-ink' : 'text-ink-muted')}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={clsx('h-4 w-4 shrink-0 text-ink-muted transition-transform duration-150', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-lg border border-line-strong bg-surface shadow-lg">
          <div className="sticky top-0 z-10 border-b border-line bg-surface p-2">
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-2.5 h-4 w-4 text-ink-muted"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                role="searchbox"
                autoFocus
                value={query}
                onChange={handleQueryChange}
                onKeyDown={handleSearchKeyDown}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                aria-controls={listboxId}
                aria-activedescendant={activeOptionId}
                className="min-h-[38px] w-full rounded-md border border-line bg-surface-subtle py-1.5 pl-8 pr-8 text-sm text-ink placeholder:text-ink-muted focus:border-brand-700 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-700/20"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    const nextCount = (allowClear ? 1 : 0) + normalizedOptions.length;
                    setActiveIndex(nextCount > 0 ? 0 : -1);
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Bersihkan pencarian"
                  className="absolute right-1.5 rounded p-1 text-ink-muted transition-colors hover:bg-surface-strong hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div
            id={listboxId}
            role="listbox"
            className="max-h-56 overflow-y-auto py-1"
          >
            {visibleItems.length > 0 ? (
              visibleItems.map((item, index) => {
                const isSelected = !item.isClear && item.value === selectedValue;
                const isActive = index === activeIndex;
                return (
                  <button
                    key={item.isClear ? '__clear__' : item.value}
                    ref={(el) => {
                      optionRefs.current[index] = el;
                    }}
                    id={`${listboxId}-option-${index}`}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={item.isClear ? selectedValue === '' : isSelected}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectValue(item.value)}
                    className={clsx(
                      'flex min-h-[38px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors cursor-pointer',
                      item.isClear && 'border-b border-line',
                      isSelected
                        ? (isActive ? 'bg-brand-100 font-semibold text-brand-900' : 'bg-brand-50 font-semibold text-brand-900')
                        : (isActive ? 'bg-surface-subtle text-ink' : (item.isClear ? 'text-ink-muted hover:bg-surface-subtle hover:text-ink' : 'text-ink hover:bg-surface-subtle')),
                    )}
                  >
                    <span className="truncate">{item.label}</span>
                    {isSelected && (
                      <Check className="h-4 w-4 shrink-0 text-brand-700" aria-hidden="true" />
                    )}
                  </button>
                );
              })
            ) : (
              <p role="status" className="px-3 py-4 text-center text-sm text-ink-muted">
                {emptyMessage}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SearchableSelect;
