import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, CircleDot, FileSearch, Loader2, Search, XCircle } from 'lucide-react';
import { complaintApi } from '@/api/complaint.api';
import { COMPLAINT_ACCEPT, COMPLAINT_MAX_EVIDENCE, COMPLAINT_ROUTES, ComplaintStatusPill, formatDate, formatDateTime, validateComplaintFile } from './complaint.constants';
import { ComplaintPublicShell, FormAlert, inputClass } from './ComplaintFormParts';

const NOT_FOUND = 'Kode pengaduan dan kontak tidak cocok. Periksa kode, lalu isi email atau nomor telepon yang dipakai saat mengirim pengaduan.';

const Info = ({ label, children }) => (
  <div>
    <dt className="text-xs text-ink-muted">{label}</dt>
    <dd className="mt-0.5 text-sm font-semibold text-ink">{children}</dd>
  </div>
);

function HistoryTimeline({ items }) {
  return (
    <ol className="relative ml-2 space-y-5 border-l border-line pl-6">
      {items.map((item, index) => {
        const last = index === items.length - 1;
        const Icon = item.status === 'DITOLAK' ? XCircle : item.status === 'SELESAI' ? CheckCircle2 : CircleDot;
        return (
          <li key={`${item.status}-${item.tanggal}-${index}`} className="relative">
            <span className={`absolute -left-[33px] flex h-5 w-5 items-center justify-center rounded-full bg-surface ${
              last ? 'text-lpmq-green' : 'text-ink-muted'
            }`} aria-hidden="true">
              <Icon className="h-5 w-5" />
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <ComplaintStatusPill status={item.status} />
              <time className="text-xs text-ink-muted" dateTime={item.tanggal}>{formatDateTime(item.tanggal)}</time>
            </div>
            {item.keterangan && <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink">{item.keterangan}</p>}
          </li>
        );
      })}
    </ol>
  );
}

/** Pengadu melengkapi bukti yang diminta petugas. */
function EvidenceForm({ request, credentials, onSent }) {
  const [files, setFiles] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    const invalid = files.length === 0 ? 'Pilih minimal satu berkas bukti.'
      : files.length > COMPLAINT_MAX_EVIDENCE ? `Maksimal ${COMPLAINT_MAX_EVIDENCE} berkas.`
        : files.map((file) => validateComplaintFile(file, 'Bukti')).find(Boolean);
    if (invalid) { setError(invalid); return; }
    const formData = new FormData();
    formData.append('kode', credentials.kode);
    formData.append('kontak', credentials.kontak);
    formData.append('keterangan', note.trim());
    files.forEach((file) => formData.append('bukti', file));
    setBusy(true);
    setError(null);
    try {
      const res = await complaintApi.submitEvidence(formData);
      onSent(res?.data);
    } catch (err) {
      setError(err?.message || 'Bukti belum dapat dikirim. Silakan coba lagi.');
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="lengkapi-bukti" className="rounded-2xl border border-civic-warningLine bg-civic-warningSoft p-5 sm:p-6">
      <h2 id="lengkapi-bukti" className="mb-2 text-base font-bold text-civic-warning">Lengkapi Bukti</h2>
      <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{request}</p>
      <form onSubmit={submit} className="mt-4 space-y-4">
        <div>
          <label htmlFor="bukti" className="mb-1.5 block text-[13px] font-semibold text-ink">Berkas bukti</label>
          <input id="bukti" type="file" multiple accept={COMPLAINT_ACCEPT} aria-describedby="bukti-info"
            onChange={(event) => { setFiles([...event.target.files]); setError(null); }} className={inputClass(false)} />
          <p id="bukti-info" className="mt-1.5 text-xs text-ink-muted">JPG, PNG, atau PDF. Maksimal {COMPLAINT_MAX_EVIDENCE} berkas, masing-masing 2 MB.</p>
        </div>
        <div>
          <label htmlFor="keterangan-bukti" className="mb-1.5 block text-[13px] font-semibold text-ink">Keterangan (opsional)</label>
          <textarea id="keterangan-bukti" rows={3} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} className={inputClass(false)} />
        </div>
        {error && <FormAlert>{error}</FormAlert>}
        <button type="submit" disabled={busy}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-lpmq-green px-6 py-2.5 text-sm font-bold text-white hover:bg-lpmq-dark disabled:opacity-70">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Kirim Bukti
        </button>
      </form>
    </section>
  );
}

export function TrackComplaintPage() {
  const location = useLocation();
  const initialCode = location.state?.kode || '';
  const initialContact = location.state?.kontak || '';
  const [code, setCode] = useState(initialCode);
  const [contact, setContact] = useState(initialContact);
  const [credentials, setCredentials] = useState(null); // kode + kontak yang menghasilkan `result`
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const autoTracked = useRef(false);

  const track = async (codeValue, contactValue) => {
    const kode = codeValue.trim().toUpperCase();
    const kontak = contactValue.trim();
    setSent(false);
    if (!kode || !kontak) {
      setError(kode ? 'Masukkan email atau nomor telepon pengadu.' : 'Masukkan kode pengaduan terlebih dahulu.');
      setResult(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await complaintApi.track(kode, kontak);
      setResult(res?.data || null);
      setCredentials({ kode, kontak });
    } catch (err) {
      setResult(null);
      setError(err?.status === 404 ? NOT_FOUND : err?.message || 'Pelacakan belum dapat diproses. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  // Datang dari dialog konfirmasi pengiriman: langsung lacak kode yang baru dibuat
  useEffect(() => {
    if (initialCode && initialContact && !autoTracked.current) {
      autoTracked.current = true;
      track(initialCode, initialContact);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  const onSubmit = (event) => {
    event.preventDefault();
    track(code, contact);
  };

  return (
    <ComplaintPublicShell
      title="Lacak Pengaduan"
      description="Pantau perkembangan pengaduan Anda tanpa perlu masuk akun. Masukkan kode pengaduan beserta email atau nomor telepon yang Anda isi pada formulir."
      activeHref={COMPLAINT_ROUTES.LACAK}
    >
      <form onSubmit={onSubmit} role="search" className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="kode-pengaduan" className="mb-1.5 block text-[13px] font-semibold text-ink">Kode Pengaduan</label>
            <input
              id="kode-pengaduan"
              type="text"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              maxLength={40}
              autoComplete="off"
              spellCheck={false}
              placeholder="Masukkan kode pengaduan Anda"
              className={`${inputClass(false)} font-mono tracking-wide`}
            />
            <p className="mt-2 text-2xs text-ink-muted">Contoh format: ADU-KC-20261111-XXXXXXXX</p>
          </div>
          <div>
            <label htmlFor="kontak-pengadu" className="mb-1.5 block text-[13px] font-semibold text-ink">Email atau Nomor Telepon</label>
            <input id="kontak-pengadu" type="text" value={contact} onChange={(event) => setContact(event.target.value)} maxLength={255}
              autoComplete="email" spellCheck={false} placeholder="Yang diisi pada formulir pengaduan" className={inputClass(false)} />
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button type="submit" disabled={loading}
            className="inline-flex w-full shrink-0 sm:w-auto items-center justify-center gap-2 rounded-xl bg-lpmq-green px-6 py-2.5 text-sm font-bold text-white hover:bg-lpmq-dark disabled:opacity-70">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
            Lacak Pengaduan
          </button>
        </div>
      </form>

      <div className="mt-6 space-y-5" aria-live="polite">
        {error && <FormAlert>{error}</FormAlert>}

        {!result && !error && !loading && (
          <div className="rounded-2xl border border-dashed border-line px-5 py-12 text-center text-sm text-ink-muted">
            <FileSearch className="mx-auto mb-3 h-8 w-8" aria-hidden="true" />
            Hasil pelacakan akan tampil di sini.
          </div>
        )}

        {sent && (
          <p role="status" className="flex items-center gap-2 rounded-xl border border-civic-successLine bg-civic-successSoft px-4 py-3 text-sm text-civic-success">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> Bukti berhasil dikirim dan akan ditelaah petugas LPMQ.
          </p>
        )}

        {result && (
          <>
            {result.status === 'BUTUH_BUKTI' && (
              <EvidenceForm credentials={credentials} request={(result.riwayat || []).filter((item) => item.status === 'BUTUH_BUKTI').pop()?.keterangan}
                onSent={(data) => { setResult(data); setSent(true); }} />
            )}

            <section aria-labelledby="info-pengaduan" className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <h2 id="info-pengaduan" className="mb-4 text-base font-bold text-ink">Informasi Pengaduan</h2>
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Info label="Kode Pengaduan"><span className="font-mono">{result.kode_pengaduan}</span></Info>
                <Info label="Jenis Pengaduan">{result.jenis_pengaduan_label}</Info>
                <Info label="Tanggal Pengaduan">{formatDateTime(result.tanggal_pengaduan)}</Info>
                <Info label="Nama Pengadu">{result.nama_pengadu}</Info>
                <Info label="Status Terbaru"><ComplaintStatusPill status={result.status} /></Info>
              </dl>
            </section>

            {result.status === 'DITOLAK' && result.alasan_penolakan && (
              <section aria-labelledby="alasan-penolakan" className="rounded-2xl border border-civic-dangerLine bg-civic-dangerSoft p-5 sm:p-6">
                <h2 id="alasan-penolakan" className="mb-2 text-base font-bold text-civic-danger">Alasan Penolakan</h2>
                <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{result.alasan_penolakan}</p>
              </section>
            )}

            {result.hasil_penanganan && (
              <section aria-labelledby="hasil-penanganan" className="rounded-2xl border border-civic-successLine bg-civic-successSoft p-5 sm:p-6">
                <h2 id="hasil-penanganan" className="mb-4 text-base font-bold text-civic-success">Hasil Penanganan</h2>
                <dl className="space-y-3">
                  <Info label="Hasil Penanganan">{result.hasil_penanganan.hasil}</Info>
                  <div>
                    <dt className="text-xs text-ink-muted">Keterangan atau Penjelasan</dt>
                    <dd className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-ink">{result.hasil_penanganan.keterangan}</dd>
                  </div>
                  <Info label="Tanggal Penyelesaian">{formatDate(result.hasil_penanganan.tanggal_selesai)}</Info>
                </dl>
              </section>
            )}

            <section aria-labelledby="riwayat-status" className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <h2 id="riwayat-status" className="mb-5 text-base font-bold text-ink">Riwayat Status Pengaduan</h2>
              <HistoryTimeline items={result.riwayat || []} />
            </section>
          </>
        )}
      </div>
    </ComplaintPublicShell>
  );
}

export default TrackComplaintPage;
