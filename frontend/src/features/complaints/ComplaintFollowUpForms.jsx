import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { ROLE_LABELS } from '@/lib/glossary';
import { COMPLAINT_MAX_FILE_BYTES } from './complaint.constants';
import { textareaClass } from './ComplaintDetailParts';

const MIN_NOTE = 10;

const validatePdf = (file) => {
  if (!file) return null;
  if (!/\.pdf$/i.test(file.name || '')) return 'Format berkas harus PDF.';
  if (file.size === 0) return 'Berkas kosong. Pilih berkas lain.';
  if (file.size > COMPLAINT_MAX_FILE_BYTES) return 'Ukuran berkas maksimal 2 MB.';
  return null;
};

const formClass = 'space-y-3 rounded-xl border border-brand-200 bg-brand-50/60 p-4';

const ErrorBox = ({ children }) => children && (
  <p role="alert" className="flex items-start gap-2 rounded-lg border border-civic-dangerLine bg-civic-dangerSoft px-3 py-2 text-xs text-civic-danger">
    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {children}
  </p>
);

const FormButtons = ({ busy, disabled, label, onCancel }) => (
  <div className="flex justify-end gap-2">
    <button type="button" onClick={onCancel} disabled={busy}
      className="rounded-lg border border-line px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle">Batal</button>
    <button type="submit" disabled={busy || disabled}
      className="inline-flex items-center gap-1.5 rounded-lg bg-lpmq-green px-4 py-2 text-xs font-bold text-white hover:bg-lpmq-dark disabled:opacity-50">
      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />} {label}
    </button>
  </div>
);

/** Admin memilih satu atau beberapa penindaklanjut; daftar kandidat mengikuti jenis pengaduan. */
export function AssignForm({ complaint, api, run, busy, error, onCancel }) {
  const [candidates, setCandidates] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [selected, setSelected] = useState(() => complaint.assignees?.map((user) => user.id) || []);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    api.listCandidates(complaint.id)
      .then((res) => {
        if (!active) return;
        const list = res?.data || [];
        setCandidates(list);
        // Petugas yang sudah nonaktif atau berganti peran tidak ikut dikirim ulang
        setSelected((ids) => ids.filter((id) => list.some((user) => user.id === id)));
      })
      .catch((err) => active && setLoadError(err?.message || 'Daftar penindaklanjut belum dapat dimuat.'));
    return () => { active = false; };
  }, [api, complaint.id]);

  const shown = (candidates || []).filter((user) => user.name.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id) => setSelected((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]));
  const allShown = shown.length > 0 && shown.every((user) => selected.includes(user.id));
  const toggleAll = () => {
    const ids = shown.map((user) => user.id);
    setSelected((current) => (allShown ? current.filter((id) => !ids.includes(id)) : [...new Set([...current, ...ids])]));
  };

  return (
    <form className={formClass} aria-label="Form pilih penindaklanjut"
      onSubmit={(e) => { e.preventDefault(); if (selected.length > 0) run(() => api.assign(complaint.id, selected)); }}>
      <p className="text-sm font-bold text-ink">Pilih Penindaklanjut</p>
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Cari penindaklanjut"
        placeholder="Cari nama" className={textareaClass} />
      {!candidates && !loadError && <p className="text-xs text-ink-muted">Memuat daftar penindaklanjut...</p>}
      {candidates && (
        <>
          <div className="flex items-center justify-between text-xs">
            <span className="text-ink-muted">{selected.length} dipilih</span>
            <button type="button" onClick={toggleAll} disabled={shown.length === 0} className="font-semibold text-ink underline disabled:opacity-50">
              {allShown ? 'Batalkan semua' : 'Pilih semua'}
            </button>
          </div>
          <div className="max-h-60 space-y-1 overflow-y-auto rounded-lg border border-line bg-surface p-2">
            {shown.length === 0 && <p className="px-2 py-3 text-xs text-ink-muted">Tidak ada petugas yang sesuai.</p>}
            {shown.map((user) => (
              <label key={user.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink hover:bg-surface-subtle">
                <input type="checkbox" checked={selected.includes(user.id)} onChange={() => toggle(user.id)} className="h-4 w-4 accent-lpmq-green" />
                <span>{user.name}</span>
                <span className="text-xs text-ink-muted">{user.roles.map((role) => ROLE_LABELS[role] || role).join(', ')}</span>
              </label>
            ))}
          </div>
        </>
      )}
      <ErrorBox>{error || loadError}</ErrorBox>
      <FormButtons busy={busy} disabled={selected.length === 0} label="Simpan Penindaklanjut" onCancel={onCancel} />
    </form>
  );
}

/** Tindak lanjut berupa teks; pengaduan kesalahan cetak boleh dilampiri PDF. */
export function FollowUpForm({ complaint, api, run, busy, error, onCancel }) {
  const [note, setNote] = useState('');
  const [file, setFile] = useState(null);
  const fileInput = useRef(null);
  const fileError = validatePdf(file);
  const invalid = note.trim().length < MIN_NOTE || Boolean(fileError);

  const clearFile = () => {
    setFile(null);
    if (fileInput.current) fileInput.current.value = '';
  };

  return (
    <form className={formClass} aria-label="Form tindak lanjut"
      onSubmit={(e) => { e.preventDefault(); if (!invalid) run(() => api.submitFollowUp(complaint.id, note.trim(), file)); }}>
      <div>
        <label htmlFor="tindak-lanjut" className="mb-1 block text-xs font-semibold text-ink">
          Tindak Lanjut <span className="text-civic-danger" aria-hidden="true">*</span>
        </label>
        <textarea id="tindak-lanjut" rows={5} maxLength={5000} required value={note} onChange={(e) => setNote(e.target.value)}
          className={textareaClass} placeholder={`Uraikan tindak lanjut aduan (minimal ${MIN_NOTE} karakter).`} />
      </div>
      {complaint.type === 'KESALAHAN_CETAK' && (
        <div>
          <label htmlFor="berkas-tindak-lanjut" className="mb-1 block text-xs font-semibold text-ink">Unggah PDF (opsional)</label>
          <input id="berkas-tindak-lanjut" ref={fileInput} type="file" accept=".pdf,application/pdf"
            aria-describedby="berkas-tindak-lanjut-info" aria-invalid={Boolean(fileError)}
            onChange={(e) => setFile(e.target.files?.[0] || null)} className={textareaClass} />
          <div className="mt-1 flex items-center justify-between gap-3 text-2xs">
            <p id="berkas-tindak-lanjut-info" className={fileError ? 'text-civic-danger' : 'text-ink-muted'}>
              {fileError || 'Format PDF, maksimal 2 MB.'}
            </p>
            {file && <button type="button" onClick={clearFile} className="font-semibold text-ink underline">Hapus berkas</button>}
          </div>
        </div>
      )}
      <ErrorBox>{error}</ErrorBox>
      <FormButtons busy={busy} disabled={invalid} label="Simpan Tindak Lanjut" onCancel={onCancel} />
    </form>
  );
}

/** Minta pengadu melengkapi bukti; pengadu mengunggahnya lewat Lacak Pengaduan. */
export function RequestEvidenceForm({ complaint, api, run, busy, error, onCancel }) {
  const [note, setNote] = useState('');
  const invalid = note.trim().length < MIN_NOTE;
  return (
    <form className={formClass} aria-label="Form minta bukti"
      onSubmit={(e) => { e.preventDefault(); if (!invalid) run(() => api.requestEvidence(complaint.id, note.trim())); }}>
      <p className="text-sm font-bold text-ink">Minta bukti untuk {complaint.complaint_code}</p>
      <p className="text-xs text-ink-muted">Status menjadi <strong>Butuh Bukti</strong> sampai pengadu mengunggah bukti. Permintaan dikirim ke email pengadu.</p>
      <label htmlFor="bukti-dibutuhkan" className="block text-xs font-semibold text-ink">
        Bukti yang dibutuhkan <span className="text-civic-danger" aria-hidden="true">*</span>
      </label>
      <textarea id="bukti-dibutuhkan" rows={3} maxLength={2000} required value={note} onChange={(e) => setNote(e.target.value)} className={textareaClass}
        placeholder={`Contoh: Foto halaman 12 yang lebih jelas dan halaman keterangan penerbit (minimal ${MIN_NOTE} karakter).`} />
      <ErrorBox>{error}</ErrorBox>
      <FormButtons busy={busy} disabled={invalid} label="Kirim Permintaan" onCancel={onCancel} />
    </form>
  );
}

export function CompleteForm({ complaint, api, run, busy, error, onCancel }) {
  const [note, setNote] = useState('');
  return (
    <form className={formClass} aria-label="Form selesaikan aduan"
      onSubmit={(e) => { e.preventDefault(); run(() => api.complete(complaint.id, note.trim())); }}>
      <p className="text-sm font-bold text-ink">Selesaikan tindak lanjut aduan {complaint.complaint_code}?</p>
      <p className="text-xs text-ink-muted">Pengaduan akan masuk ke tab <strong>Selesai</strong> dan tidak dapat ditindaklanjuti lagi.</p>
      <label htmlFor="keterangan-selesai" className="block text-xs font-semibold text-ink">Keterangan untuk pengadu (opsional)</label>
      <textarea id="keterangan-selesai" rows={3} maxLength={5000} value={note} onChange={(e) => setNote(e.target.value)} className={textareaClass}
        placeholder="Dapat dibaca pengadu melalui Lacak Pengaduan. Isi tindak lanjut tidak ditampilkan kepada pengadu." />
      <ErrorBox>{error}</ErrorBox>
      <FormButtons busy={busy} label="Ya, Selesaikan" onCancel={onCancel} />
    </form>
  );
}
