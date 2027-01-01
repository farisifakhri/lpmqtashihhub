import React, { useRef, useState } from 'react';
import { FileText, Loader2, Trash2, Upload } from 'lucide-react';
import { fileApi } from '@/api/file.api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { FormField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/toast';
import { SEVERITY, formatTime, inputClass } from './supervision.constants';

export const Status = ({ map, value }) => {
  const [label, variant] = map[value] || [value, 'default'];
  return <Badge variant={variant}>{label}</Badge>;
};

export const Loading = () => (
  <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-ink-muted"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat data…</p>
);

/** Tampilkan muat/galat, lalu isi setelah data tersedia. */
export const Loaded = ({ state, children }) => {
  if (state.error) return <ErrorState message={state.error} savedStatus={null} onRetry={state.reload} />;
  return state.data ? children(state.data) : <Loading />;
};

export const Facts = ({ items }) => (
  <dl className="grid gap-4 sm:grid-cols-2">
    {items.filter(Boolean).map(([label, value, wide]) => (
      <div key={label} className={wide ? 'sm:col-span-2' : ''}>
        <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
        <dd className="mt-0.5 whitespace-pre-line break-words text-sm text-ink">{value || '-'}</dd>
      </div>
    ))}
  </dl>
);

export const Stat = ({ label, value, danger }) => (
  <div className="rounded-xl border border-line bg-surface p-4">
    <p className="text-xs font-semibold text-ink-muted">{label}</p>
    <p className={`mt-1 text-2xl font-bold ${danger && value ? 'text-civic-danger' : 'text-ink'}`}>{value ?? '-'}</p>
  </div>
);

export const Select = ({ options, placeholder, ...props }) => (
  <select className={inputClass} {...props}>
    {placeholder !== undefined && <option value="">{placeholder}</option>}
    {(Array.isArray(options) ? options : Object.entries(options)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
  </select>
);

/** Tabel yang dapat digulir ke samping pada layar kecil. columns: [label, render, className?]; footer: baris <tr> untuk total */
export const DataTable = ({ caption, columns, rows, empty = 'Belum ada data.', footer }) => (
  <div className="overflow-x-auto rounded-xl border border-line bg-surface">
    <table className="w-full min-w-[640px] text-left text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead className="border-b border-line bg-surface-subtle text-xs text-ink-muted">
        <tr>{columns.map(([label]) => <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((row, index) => (
          <tr key={row.id || index} className="align-top">
            {columns.map(([label, render, className = '']) => <td key={label} className={`px-4 py-3 text-ink ${className}`}>{render(row, index)}</td>)}
          </tr>
        ))}
        {!rows.length && <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-sm text-ink-muted">{empty}</td></tr>}
      </tbody>
      {footer && <tfoot className="border-t border-line bg-surface-subtle font-bold text-ink">{footer}</tfoot>}
    </table>
  </div>
);

export const Pager = ({ pagination, onPage }) => pagination.totalPages > 1 && (
  <nav aria-label="Navigasi halaman" className="flex items-center justify-between gap-3 text-xs text-ink-muted">
    <span aria-live="polite">Halaman {pagination.page} dari {pagination.totalPages} · {pagination.total} data</span>
    <span className="flex gap-2">
      <Button variant="outline" size="sm" disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}>Sebelumnya</Button>
      <Button variant="outline" size="sm" disabled={pagination.page >= pagination.totalPages} onClick={() => onPage(pagination.page + 1)}>Selanjutnya</Button>
    </span>
  </nav>
);

export const FileList = ({ files, onRemove }) => (files.length ? (
  <ul className="grid gap-2 sm:grid-cols-2">
    {files.map(item => (
      <li key={item.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-semibold text-brand-fg hover:underline"
          onClick={() => fileApi.viewPrivateFile(item.file_id, item.file).catch(error => showToast(error.message))}>
          <FileText className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="truncate">{item.file?.file_name || 'Berkas'}</span>
        </button>
        {onRemove && (
          <button type="button" aria-label={`Hapus ${item.file?.file_name || 'berkas'}`} onClick={() => onRemove(item)} className="rounded p-1 text-ink-muted hover:text-civic-danger">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </li>
    ))}
  </ul>
) : <p className="text-sm text-ink-muted">Belum ada berkas.</p>);

/** Foto untuk laporan PDF: jadikan JPEG tegak maksimal 1600 px, karena PDF tidak mendukung WEBP dan mengabaikan arah foto ponsel. */
export async function toReportPhoto(file, maxSide = 1600) {
  if (!file.type.startsWith('image/')) return file;
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`Foto ${file.name} tidak dapat dibaca. Pilih foto lain.`); });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise(resolve => { canvas.toBlob(resolve, 'image/jpeg', 0.85); });
  if (!blob) throw new Error(`Foto ${file.name} tidak dapat diproses. Pilih foto lain.`);
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
}

/** Unggah langsung ke penyimpanan privat; `prepare` mengolah berkas sebelum dikirim, `onUploaded` menerima daftar StoredFile. */
export function UploadButton({ label = 'Unggah berkas', accept = 'image/jpeg,image/png,image/webp,application/pdf', capture, prepare = file => file, onUploaded, disabled, multiple = true }) {
  const input = useRef(null);
  const [uploading, setUploading] = useState(false);
  const change = async event => {
    const files = [...event.target.files];
    event.target.value = '';
    if (!files.length) return;
    setUploading(true);
    const uploaded = [];
    try {
      for (const file of files) uploaded.push(await fileApi.upload(await prepare(file)));
    } catch (error) {
      showToast(error.message);
    }
    setUploading(false);
    if (uploaded.length) onUploaded(uploaded);
  };
  return (
    <>
      <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={label} accept={accept} capture={capture} multiple={multiple} onChange={change} />
      <Button type="button" variant="outline" size="sm" disabled={disabled || uploading} icon={uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : Upload} onClick={() => input.current.click()}>
        {uploading ? 'Mengunggah…' : label}
      </Button>
    </>
  );
}

/** Pemilih berkas di dalam formulir: berkas terunggah disimpan pada state formulir sampai dikirim. */
export const FilePicker = ({ files, onChange, label }) => (
  <div className="space-y-2">
    <UploadButton label={label} onUploaded={added => onChange([...files, ...added.filter(item => !files.some(file => file.id === item.id))])} />
    {files.length > 0 && (
      <FileList files={files.map(file => ({ id: file.id, file_id: file.id, file }))} onRemove={item => onChange(files.filter(file => file.id !== item.id))} />
    )}
  </div>
);

const AUDIT_LABELS = {
  SUPERVISION_CREATED: 'Rencana dibuat', SUPERVISION_UPDATED: 'Rencana diubah', SUPERVISION_PARTICIPANTS_ADDED: 'Peserta ditambah', SUPERVISION_PARTICIPANT_REMOVED: 'Peserta dihapus',
  SUPERVISION_ATTENDANCE_RECORDED: 'Kehadiran dicatat', SUPERVISION_INVITATION_ANSWERED: 'Undangan ditanggapi', SUPERVISION_MATERIALS_SET: 'Materi diatur',
  SUPERVISION_DOCUMENTATION_ADDED: 'Dokumentasi diunggah', SUPERVISION_DOCUMENTATION_REMOVED: 'Dokumentasi dihapus', SUPERVISION_REPORT_SAVED: 'Laporan disimpan', INSPECTION_RECORDED: 'Pemeriksaan dicatat',
  FINDING_RECORDED: 'Temuan dicatat', FINDING_EVIDENCE_ADDED: 'Bukti ditambah', COMPLAINT_LINKED_TO_FINDING: 'Aduan ditautkan', FINDING_VERIFIER_APPOINTED: 'Verifikator pengganti ditunjuk',
  FINDING_COACHING_LINKED: 'Pembinaan ditautkan', SANCTION_PROPOSED: 'Sanksi diusulkan', SANCTION_DECIDED: 'Sanksi diputus',
};

export const Timeline = ({ items, statusMap }) => (
  <ol className="space-y-3">
    {items.map(item => (
      <li key={item.id} className="border-l-2 border-line pl-3">
        <p className="text-sm font-semibold text-ink">
          {item.action === 'STATUS_TRANSITION' ? `${statusMap[item.from]?.[0] || item.from} → ${statusMap[item.to]?.[0] || item.to}` : AUDIT_LABELS[item.action] || item.action}
        </p>
        {item.note && <p className="whitespace-pre-line text-xs text-ink">{item.note}</p>}
        <p className="text-xs text-ink-muted">{item.actor_name} · {formatTime(item.created_at)}</p>
      </li>
    ))}
  </ol>
);

/**
 * Dialog konfirmasi aksi dengan isian seperlunya.
 * config: { title, message?, confirmLabel, danger?, note?: { label, required }, due?: boolean, severity?: string }
 */
export function ActionDialog({ config, blockers = [], blockerActions = [], busy, onClose, onResolveBlocker, onSubmit }) {
  const [note, setNote] = useState('');
  const [due, setDue] = useState('');
  const [severity, setSeverity] = useState(config.severity || '');
  const hasBlockers = blockers.length > 0;
  const actions = blockerActions.length ? blockerActions : blockers.map(item => ({ label: item.actionLabel, target: item.target }));
  const submit = event => {
    event.preventDefault();
    if (hasBlockers) return;
    onSubmit({ ...(note.trim() && { note: note.trim() }), ...(config.due && { due_on: due }), ...(config.severity && { severity }) });
  };
  return (
    <Modal isOpen onClose={onClose} title={config.title}>
      <form onSubmit={submit} className="space-y-4">
        {config.message && <p className="text-sm leading-relaxed text-ink-muted">{config.message}</p>}
        {hasBlockers && (
          <div role="alert" className="space-y-2.5 rounded-xl border border-civic-warningLine bg-civic-warningSoft p-3.5 text-sm text-civic-warning">
            <p className="font-semibold">Rencana belum dapat diajukan:</p>
            <ul className="list-disc space-y-1 pl-5">
              {blockers.map(item => <li key={item.key}>{item.message}</li>)}
            </ul>
            {onResolveBlocker && actions.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {actions.map(action => (
                  <Button key={action.target} type="button" variant="outline" size="sm" onClick={() => onResolveBlocker(action)}>
                    {action.label}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
        {config.severity && (
          <FormField label="Tingkat temuan" required><Select options={Object.entries(SEVERITY).map(([key, [label]]) => [key, label])} value={severity} onChange={event => setSeverity(event.target.value)} /></FormField>
        )}
        {config.due && <FormField label="Tenggat penerbit" required><input type="date" required className={inputClass} value={due} onChange={event => setDue(event.target.value)} /></FormField>}
        {config.note && (
          <FormField label={config.note.label} required={config.note.required}>
            <textarea rows={4} maxLength={2000} required={config.note.required} className={inputClass} value={note} onChange={event => setNote(event.target.value)} />
          </FormField>
        )}
        <div className="flex justify-end gap-2.5">
          <Button type="button" variant="outline" onClick={onClose}>Batal</Button>
          <Button type="submit" variant={config.danger ? 'danger' : 'primary'} disabled={busy || hasBlockers}>{config.confirmLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}
