import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { registrationApi } from '@/api/registration.api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  getCommandsForActiveRole,
  filterCommandsByQuery,
  resolveCommandActiveRole,
} from './command-search.config';
import {
  Search,
  FileText,
  X,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { clsx } from 'clsx';

const SEARCH_DEBOUNCE_MS = 260;

export const CommandSearchDialog = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [regResults, setRegResults] = useState([]);
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState(null);

  const inputRef = useRef(null);
  const optionRefs = useRef([]);
  const searchSeqRef = useRef(0);

  const activeRole = resolveCommandActiveRole(currentUser);

  // Katalog menu & tab selalu mengikuti peran aktif (activeRole), bukan gabungan seluruh roles akun.
  const roleCommands = useMemo(() => getCommandsForActiveRole(activeRole), [activeRole]);
  const filteredCommands = useMemo(
    () => filterCommandsByQuery(roleCommands, query),
    [roleCommands, query]
  );

  const cleanQuery = query.trim().replace(/\s+/g, ' ');
  const shouldSearchRegistrations = isOpen && Boolean(activeRole) && cleanQuery.length >= 2;

  // Reset saat modal dibuka atau peran aktif berubah
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setRegResults([]);
      setRegLoading(false);
      setRegError(null);
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      searchSeqRef.current += 1;
      setRegResults([]);
      setRegLoading(false);
      setRegError(null);
    }
  }, [isOpen, activeRole]);

  // Debounced quick search nomor registrasi & judul naskah sesuai RBAC activeRole
  useEffect(() => {
    if (!shouldSearchRegistrations) {
      searchSeqRef.current += 1;
      setRegResults([]);
      setRegLoading(false);
      setRegError(null);
      return undefined;
    }

    const seq = ++searchSeqRef.current;
    const controller = new AbortController();
    setRegLoading(true);
    setRegError(null);

    const timer = setTimeout(async () => {
      try {
        const res = await registrationApi.quickSearchRegistrations(cleanQuery, activeRole, {
          signal: controller.signal,
          limit: 8,
        });
        if (seq !== searchSeqRef.current || controller.signal.aborted) return;
        const items = Array.isArray(res?.data) ? res.data : [];
        setRegResults(items);
      } catch (err) {
        if (seq !== searchSeqRef.current || controller.signal.aborted || err?.name === 'AbortError' || err?.status === 0) {
          return;
        }
        setRegResults([]);
        setRegError(err?.message || 'Gagal mencari nomor registrasi.');
      } finally {
        if (seq === searchSeqRef.current && !controller.signal.aborted) {
          setRegLoading(false);
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [cleanQuery, activeRole, shouldSearchRegistrations]);

  // Gabungan daftar item untuk navigasi panah ↑↓ dan Enter
  const flatItems = useMemo(() => {
    const commandItems = filteredCommands.map((cmd) => ({
      kind: 'command',
      key: `cmd::${cmd.path}::${cmd.label}`,
      targetPath: cmd.path,
      ...cmd,
    }));
    const registrationItems = regResults.map((reg) => ({
      kind: 'registration',
      key: `reg::${reg.id}`,
      targetPath: reg.target_path || (activeRole === 'PENERBIT' ? `/publisher/registrations/${reg.id}` : `/internal/archive?id=${reg.id}`),
      ...reg,
    }));
    return [...commandItems, ...registrationItems];
  }, [filteredCommands, regResults, activeRole]);

  // Jaga agar selectedIndex tetap berada dalam rentang item yang valid
  useEffect(() => {
    setSelectedIndex(0);
  }, [cleanQuery, activeRole]);

  useEffect(() => {
    if (flatItems.length === 0) {
      setSelectedIndex(0);
    } else if (selectedIndex >= flatItems.length) {
      setSelectedIndex(flatItems.length - 1);
    }
  }, [flatItems.length, selectedIndex]);

  useEffect(() => {
    optionRefs.current[selectedIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedIndex]);

  const handleSelect = (item) => {
    if (!item?.targetPath) return;
    setQuery('');
    onClose();
    navigate(item.targetPath);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatItems.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % flatItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatItems.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (flatItems[selectedIndex]) {
        handleSelect(flatItems[selectedIndex]);
      }
    }
  };

  if (!isOpen) return null;

  const hasCommands = filteredCommands.length > 0;
  const hasRegistrations = regResults.length > 0;
  const showRegSection = shouldSearchRegistrations;
  const nothingFound = !hasCommands && (!showRegSection || (!regLoading && !hasRegistrations && !regError));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian Global dan Perintah Cepat"
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 p-4 bg-ink/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl bg-surface rounded-2xl shadow-2xl border border-line overflow-hidden animate-slideUp"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-line bg-surface">
          <Search className="w-5 h-5 text-brand-700 mr-3 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ketik menu, tab, nomor registrasi (REG-...), atau judul mushaf..."
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted/70 outline-none"
            aria-label="Cari perintah atau halaman"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 text-ink-muted hover:text-ink mr-2 cursor-pointer"
              aria-label="Hapus kata kunci"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-xs font-mono text-ink-muted bg-surface-subtle border border-line rounded">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div className="max-h-96 overflow-y-auto p-2 space-y-3" role="listbox" aria-label="Hasil pencarian cepat">
          {nothingFound ? (
            <div className="py-8 px-4 text-center space-y-1">
              <p className="text-xs font-semibold text-ink">
                Tidak ada menu, tab, atau nomor registrasi yang cocok dengan &ldquo;{cleanQuery || query}&rdquo;.
              </p>
              <p className="text-xs text-ink-muted">
                Coba ketik kata kunci lain (mis. &ldquo;pnbp&rdquo;, &ldquo;stt&rdquo;, &ldquo;bast&rdquo;) atau nomor registrasi.
              </p>
            </div>
          ) : (
            <>
              {hasCommands && (
                <section aria-label="Menu dan Tab" className="space-y-1">
                  <div className="px-2.5 pt-1 text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                    Menu &amp; Tab
                  </div>
                  {filteredCommands.map((cmd, idx) => {
                    const Icon = cmd.icon || FileText;
                    const flatIdx = idx;
                    const isSelected = flatIdx === selectedIndex;
                    const item = flatItems[flatIdx];
                    return (
                      <div
                        key={item.key}
                        ref={(el) => { optionRefs.current[flatIdx] = el; }}
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => handleSelect(item)}
                        onMouseEnter={() => setSelectedIndex(flatIdx)}
                        className={clsx(
                          'flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer transition-colors',
                          isSelected
                            ? 'bg-brand-50 border border-brand-200 text-brand-900'
                            : 'hover:bg-surface-subtle text-ink border border-transparent'
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={clsx(
                              'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border',
                              isSelected
                                ? 'bg-brand-700 text-white border-brand-800'
                                : 'bg-surface-subtle text-ink-muted border-line'
                            )}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold truncate">{cmd.label}</span>
                              <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-surface-subtle text-ink-muted border border-line/60">
                                {cmd.category}
                              </span>
                            </div>
                            <p className="text-xs text-ink-muted truncate mt-0.5">{cmd.desc}</p>
                          </div>
                        </div>
                        <ArrowRight
                          className={clsx(
                            'w-4 h-4 ml-2 shrink-0 transition-opacity',
                            isSelected ? 'text-brand-700 opacity-100' : 'opacity-0'
                          )}
                        />
                      </div>
                    );
                  })}
                </section>
              )}

              {showRegSection && (
                <section aria-label="Nomor Registrasi" className="space-y-1">
                  <div className="px-2.5 pt-1 flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                    <span>Nomor Registrasi</span>
                    {regLoading && (
                      <span className="inline-flex items-center gap-1 font-semibold normal-case text-brand-fg">
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        <span>Mencari...</span>
                      </span>
                    )}
                  </div>

                  {regError ? (
                    <p className="px-3 py-2 text-xs text-civic-danger bg-civic-dangerSoft border border-civic-dangerLine rounded-lg">
                      {regError}
                    </p>
                  ) : !regLoading && !hasRegistrations ? (
                    <p className="px-3 py-2 text-xs text-ink-muted">
                      Tidak ditemukan nomor registrasi yang cocok untuk peran aktif Anda.
                    </p>
                  ) : (
                    regResults.map((reg, idx) => {
                      const flatIdx = filteredCommands.length + idx;
                      const isSelected = flatIdx === selectedIndex;
                      const item = flatItems[flatIdx];
                      return (
                        <div
                          key={item.key}
                          ref={(el) => { optionRefs.current[flatIdx] = el; }}
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => handleSelect(item)}
                          onMouseEnter={() => setSelectedIndex(flatIdx)}
                          className={clsx(
                            'flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer transition-colors',
                            isSelected
                              ? 'bg-brand-50 border border-brand-200 text-brand-900'
                              : 'hover:bg-surface-subtle text-ink border border-transparent'
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div
                              className={clsx(
                                'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border',
                                isSelected
                                  ? 'bg-brand-700 text-white border-brand-800'
                                  : 'bg-surface-subtle text-ink-muted border-line'
                              )}
                            >
                              <FileText className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-xs font-bold text-brand-900">
                                  {reg.registration_no || 'Draf'}
                                </span>
                                <StatusBadge status={reg.status} size="xs" />
                              </div>
                              <p className="text-xs font-semibold text-ink truncate mt-0.5">
                                {reg.title || 'Naskah Mushaf'}
                              </p>
                              {reg.publisher_name && (
                                <p className="text-[11px] text-ink-muted truncate">
                                  {reg.publisher_name}
                                </p>
                              )}
                            </div>
                          </div>
                          <ArrowRight
                            className={clsx(
                              'w-4 h-4 ml-2 shrink-0 transition-opacity',
                              isSelected ? 'text-brand-700 opacity-100' : 'opacity-0'
                            )}
                          />
                        </div>
                      );
                    })
                  )}
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="px-4 py-2 border-t border-line bg-surface-subtle/60 text-xs text-ink-muted flex items-center justify-between">
          <span>Gunakan panah ↑↓ untuk navigasi, Enter untuk memilih</span>
          <span className="font-mono">Ctrl+K / Esc</span>
        </div>
      </div>
    </div>
  );
};

export default CommandSearchDialog;
