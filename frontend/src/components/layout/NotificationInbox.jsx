import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { clsx } from 'clsx';
import {
  Award, Bell, Check, CheckCheck, ChevronDown, ClipboardCheck, CreditCard, Inbox, PackageCheck, RefreshCw, RotateCcw,
} from 'lucide-react';

// Satu jenis notifikasi = satu warna & ikon. Cocokkan awal kata saja: PAYMENT_SUBMITTED memuat 'TTE' di tengah kata.
const CATEGORIES = [
  { test: /(^|_)(SIGN|PARAF|STT|TTE)/, icon: Award, tone: 'bg-civicGold-100 text-civicGold-700' },
  { test: /(^|_)(PAYMENT|BILLING)/, icon: CreditCard, tone: 'bg-civic-infoSoft text-civic-info' },
  { test: /(^|_)(HANDOVER|DISTRIBUTION|EXEMPLAR)/, icon: PackageCheck, tone: 'bg-civic-successSoft text-civic-success' },
  { test: /(^|_)(REVISION|RETURN|REJECT|REVOKED)/, icon: RotateCcw, tone: 'bg-civic-dangerSoft text-civic-danger' },
  { test: /(^|_)(ASSIGN|VERIFICATION|APPROVAL|READY)/, icon: ClipboardCheck, tone: 'bg-brand-50 text-brand-700' },
];
const DEFAULT_CATEGORY = { icon: Bell, tone: 'bg-surface-subtle text-ink-muted' };

export function categoryFor(type = '') {
  return CATEGORIES.find((c) => c.test.test(type)) || DEFAULT_CATEGORY;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function dayGroupLabel(iso, now = new Date()) {
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t) || t >= startToday) return 'Hari ini';
  if (t >= startToday - DAY_MS) return 'Kemarin';
  if (t >= startToday - 6 * DAY_MS) return 'Minggu ini';
  return 'Lebih lama';
}

function relativeTime(iso) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const mins = Math.floor((Date.now() - t) / 60000);
  if (mins < 1) return 'Baru saja';
  if (mins < 60) return `${mins} mnt`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)} jam`;
  if (mins < 7 * 24 * 60) return `${Math.floor(mins / (24 * 60))} hari`;
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

const fullTime = (iso) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? d.toLocaleString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';
};

const regNo = (item) => item.registration?.registration_no || item.payload?.registration_no || '';
const regTitle = (item) => item.registration?.title || item.payload?.title || '';

/**
 * Kelompokkan per hari, lalu gabungkan notifikasi berjenis & berjudul sama dalam satu hari
 * (mis. "2 naskah siap penetapan STT"). Urutan mengikuti notifikasi terbaru.
 */
export function buildSections(items, now = new Date()) {
  const sections = [];
  for (const item of items) {
    const label = dayGroupLabel(item.created_at, now);
    let section = sections.find((s) => s.label === label);
    if (!section) sections.push((section = { label, rows: [] }));
    const key = `${item.type}|${item.title}`;
    const row = section.rows.find((r) => r.key === key);
    if (row) row.items.push(item);
    else section.rows.push({ key, items: [item] });
  }
  return sections;
}

function TimeStamp({ iso }) {
  return (
    <time dateTime={iso} title={fullTime(iso)} className="shrink-0 text-[11px] tabular-nums text-ink-muted">
      {relativeTime(iso)}
    </time>
  );
}

function Subtitle({ item, descFor, nested }) {
  const no = regNo(item);
  const title = regTitle(item);
  if (nested) return title ? <span className="mt-0.5 block truncate text-xs text-ink-muted">{title}</span> : null;
  if (no || title) {
    return (
      <span className="mt-0.5 block truncate text-xs text-ink-muted">
        {no && <span className="font-mono">{no}</span>}
        {no && title ? ' · ' : ''}
        {title}
      </span>
    );
  }
  const desc = descFor(item);
  return desc && desc !== item.title ? <span className="mt-0.5 block line-clamp-2 text-xs text-ink-muted">{desc}</span> : null;
}

function SingleRow({ item, linkFor, descFor, onMarkRead, onNavigate, nested = false }) {
  const unread = !item.read_at;
  const { icon: Icon, tone } = categoryFor(item.type);
  const content = (
    <>
      {!nested && (
        <span className={clsx('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', tone)}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3 pr-7">
          <span className={clsx('truncate text-[13px]', unread ? 'font-semibold text-ink' : 'font-medium text-ink-muted')}>
            {nested ? regNo(item) || item.title : item.title}
          </span>
          <TimeStamp iso={item.created_at} />
        </span>
        <Subtitle item={item} descFor={descFor} nested={nested} />
      </span>
    </>
  );
  const link = linkFor(item);
  return (
    <div className="group relative">
      {unread && !nested && <span aria-hidden="true" className="absolute left-0 top-3 bottom-3 w-0.5 rounded-full bg-brand-700" />}
      {link ? (
        <Link
          to={link}
          onClick={(e) => { if (unread) onMarkRead(e, item.id); onNavigate(); }}
          className={clsx(
            'flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-surface-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/30',
            nested && 'pl-14 py-2',
          )}
        >
          {content}
        </Link>
      ) : (
        <div className={clsx('flex items-start gap-3 px-3 py-2.5', nested && 'pl-14 py-2')}>{content}</div>
      )}
      {unread && (
        <button
          type="button"
          onClick={(e) => onMarkRead(e, item.id)}
          title="Tandai dibaca"
          aria-label={`Tandai dibaca: ${item.title}`}
          className="absolute right-2 top-8 flex h-6 w-6 items-center justify-center rounded-md border border-line bg-surface text-ink-muted opacity-100 transition-opacity hover:text-brand-700 focus:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <Check className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function GroupRow({ row, linkFor, descFor, onMarkRead, onNavigate }) {
  const [open, setOpen] = useState(false);
  const first = row.items[0];
  const unread = row.items.some((i) => !i.read_at);
  const { icon: Icon, tone } = categoryFor(first.type);
  const numbers = row.items.map(regNo).filter(Boolean);
  return (
    <div className="relative">
      {unread && <span aria-hidden="true" className="absolute left-0 top-3 h-8 w-0.5 rounded-full bg-brand-700" />}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-surface-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700/30"
      >
        <span className={clsx('relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', tone)}>
          <Icon className="h-4 w-4" aria-hidden="true" />
          <span className="absolute -bottom-1 -right-1 rounded-full border border-surface bg-ink px-1 text-[10px] font-bold leading-4 text-surface">
            {row.items.length}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className={clsx('truncate text-[13px]', unread ? 'font-semibold text-ink' : 'font-medium text-ink-muted')}>
              {row.items.length} × {first.title}
            </span>
            <TimeStamp iso={first.created_at} />
          </span>
          <span className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted">
            <span className="truncate font-mono">
              {numbers.slice(0, 2).join(', ')}{numbers.length > 2 ? ` +${numbers.length - 2}` : ''}
            </span>
            <ChevronDown className={clsx('h-3.5 w-3.5 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden="true" />
          </span>
        </span>
      </button>
      {open && (
        <div className="pb-1">
          {row.items.map((item) => (
            <SingleRow key={item.id} item={item} nested linkFor={linkFor} descFor={descFor} onMarkRead={onMarkRead} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </div>
  );
}

export function NotificationInbox({
  items, tab, setTab, unreadCount, infoCount, loading, error, linkFor, descFor, onRefresh, onMarkRead, onMarkAll, onNavigate,
}) {
  const sections = buildSections(items);
  const tabs = [
    ['ACTION_REQUIRED', 'Perlu Tindakan', unreadCount],
    ['INFO', 'Informasi', infoCount],
  ];
  return (
    <div className="absolute right-0 z-50 mt-2 flex max-h-[min(36rem,80vh)] w-[22rem] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl sm:w-[26rem] animate-slideUp">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 pt-4 pb-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-ink">Pemberitahuan</h3>
          {unreadCount > 0 && (
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">{unreadCount} baru</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onMarkAll}
            disabled={unreadCount === 0}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50 disabled:cursor-not-allowed disabled:text-ink-muted disabled:hover:bg-transparent"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Tandai semua dibaca
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Muat ulang pemberitahuan"
            aria-label="Muat ulang pemberitahuan"
            className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <RefreshCw className={clsx('h-3.5 w-3.5', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      <div className="px-4 pt-3" role="tablist" aria-label="Kategori pemberitahuan">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-subtle p-1">
          {tabs.map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={clsx(
                'flex items-center justify-center gap-2 rounded-md py-1.5 text-xs font-semibold transition-all',
                tab === key ? 'bg-surface text-ink shadow-2xs' : 'text-ink-muted hover:text-ink',
              )}
            >
              {label}
              <span className={clsx('min-w-5 rounded-full px-1.5 text-[10px] leading-5', tab === key && count > 0 ? 'bg-brand-800 text-surface' : 'bg-line text-ink-muted')}>
                {count}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-2 pb-3">
        {loading && items.length === 0 ? (
          <div className="space-y-2 px-3 py-2" aria-label="Memuat pemberitahuan">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex animate-pulse gap-3 py-1.5">
                <div className="h-8 w-8 rounded-lg bg-surface-subtle" />
                <div className="flex-1 space-y-2 pt-1">
                  <div className="h-3 w-3/4 rounded bg-surface-subtle" />
                  <div className="h-2.5 w-1/2 rounded bg-surface-subtle" />
                </div>
              </div>
            ))}
          </div>
        ) : error && items.length === 0 ? (
          <div className="space-y-2 py-8 text-center text-xs text-civic-danger">
            <p>{error}</p>
            <button type="button" onClick={onRefresh} className="font-semibold text-brand-700 underline">Coba lagi</button>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-700">
              <Inbox className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="text-sm font-semibold text-ink">{tab === 'ACTION_REQUIRED' ? 'Semua beres' : 'Belum ada informasi'}</p>
            <p className="text-xs text-ink-muted">
              {tab === 'ACTION_REQUIRED'
                ? 'Tidak ada pekerjaan yang menunggu Anda saat ini.'
                : 'Pemberitahuan yang sudah dibaca tampil di sini selama 24 jam.'}
            </p>
          </div>
        ) : (
          sections.map((section) => (
            <section key={section.label} className="pt-1">
              <h4 className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-ink-muted">{section.label}</h4>
              {section.rows.map((row) => (row.items.length > 1 ? (
                <GroupRow key={row.key} row={row} linkFor={linkFor} descFor={descFor} onMarkRead={onMarkRead} onNavigate={onNavigate} />
              ) : (
                <SingleRow key={row.key} item={row.items[0]} linkFor={linkFor} descFor={descFor} onMarkRead={onMarkRead} onNavigate={onNavigate} />
              )))}
            </section>
          ))
        )}
      </div>
    </div>
  );
}

export default NotificationInbox;
