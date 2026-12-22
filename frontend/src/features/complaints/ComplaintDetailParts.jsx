import React, { useState } from 'react';
import { FileImage, FileText, Loader2 } from 'lucide-react';
import { formatDateTime, formatFileSize } from './complaint.constants';

// Bagian detail pengaduan yang dipakai bersama oleh halaman admin dan halaman pentashih

const ATTACHMENT_LABELS = {
  SURAT_TANDA_TASHIH: 'Gambar Surat Tanda Tashih',
  COVER_MUSHAF: 'Gambar Cover Mushaf',
  HALAMAN_SALAH: 'Gambar Halaman Salah',
  TINDAK_LANJUT: 'Berkas Tindak Lanjut',
  BUKTI_TAMBAHAN: 'Bukti Tambahan',
};

export const textareaClass = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-lpmq-green focus:ring-4 focus:ring-lpmq-green/10';

export const Detail = ({ label, children, wide = false }) => (
  <div className={wide ? 'sm:col-span-2' : ''}>
    <dt className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">{label}</dt>
    <dd className="mt-0.5 whitespace-pre-line break-words text-sm text-ink">{children || '-'}</dd>
  </div>
);

export const Block = ({ title, children }) => (
  <section className="rounded-xl border border-line p-4">
    <h3 className="mb-3 text-sm font-bold text-ink">{title}</h3>
    {children}
  </section>
);

/** @param {{ onOpen: (attachmentId: string) => Promise<void> }} props */
export function AttachmentButton({ attachment, onOpen, onError }) {
  const [opening, setOpening] = useState(false);
  const Icon = attachment.mime_type === 'application/pdf' ? FileText : FileImage;
  const open = async () => {
    setOpening(true);
    try {
      await onOpen(attachment.id);
    } catch (err) {
      onError(err?.message || 'Lampiran belum dapat dibuka.');
    } finally {
      setOpening(false);
    }
  };
  return (
    <button type="button" onClick={open} disabled={opening}
      aria-label={`Buka ${ATTACHMENT_LABELS[attachment.attachment_type] || 'lampiran'} ${attachment.original_filename}`}
      className="flex w-full items-center gap-2 rounded-lg border border-line px-3 py-2 text-left text-xs hover:border-lpmq-green hover:bg-lpmq-soft/40 disabled:opacity-60">
      {opening ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /> : <Icon className="h-4 w-4 shrink-0 text-lpmq-green" aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{ATTACHMENT_LABELS[attachment.attachment_type]}</span>
        <span className="block truncate text-ink-muted">{attachment.original_filename} · {formatFileSize(attachment.file_size)}</span>
      </span>
    </button>
  );
}

/** Data mushaf yang diadukan beserta daftar kesalahan cetak dan lampirannya. */
export function PrintErrorBlocks({ complaint: c, onOpen, onError }) {
  return (
    <>
      <Block title="Data Penerbit dan Mushaf">
        <dl className="grid gap-3 sm:grid-cols-2">
          <Detail label="Nama Penerbit">{c.publisher_name}</Detail>
          <Detail label="Nama Mushaf">{c.mushaf_name}</Detail>
          <Detail label="Nomor Surat Tanda Tashih" wide>{c.tashih_number}</Detail>
        </dl>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {c.attachments.filter((a) => !a.error_item_id && !a.follow_up_id).map((attachment) => (
            <AttachmentButton key={attachment.id} attachment={attachment} onOpen={onOpen} onError={onError} />
          ))}
        </div>
      </Block>
      <Block title={`Informasi Kesalahan Cetak (${c.error_items.length})`}>
        <ol className="space-y-3">
          {c.error_items.map((item) => (
            <li key={item.id} className="rounded-lg border border-line p-3">
              <p className="mb-2 text-xs font-bold text-ink">Kesalahan {item.position}</p>
              <dl className="grid gap-3 sm:grid-cols-2">
                <Detail label="Surah dan Ayat">{item.surah_ayat}</Detail>
                <Detail label="Kategori Kesalahan">{item.error_type}</Detail>
                <Detail label="Deskripsi Kesalahan" wide>{item.description}</Detail>
              </dl>
              <div className="mt-2 sm:w-1/2">
                {item.attachments.map((attachment) => (
                  <AttachmentButton key={attachment.id} attachment={attachment} onOpen={onOpen} onError={onError} />
                ))}
              </div>
            </li>
          ))}
        </ol>
      </Block>
    </>
  );
}

export function FollowUpsBlock({ followUps = [], onOpen, onError }) {
  return (
    <Block title={`Tindak Lanjut (${followUps.length})`}>
      {followUps.length === 0 ? (
        <p className="text-xs text-ink-muted">Belum ada tindak lanjut.</p>
      ) : (
        <ol className="space-y-3">
          {followUps.map((item) => (
            <li key={item.id} className="rounded-lg border border-line p-3">
              <p className="text-xs text-ink-muted">
                <span className="font-bold text-ink">{item.user?.name || 'Petugas'}</span> · {formatDateTime(item.created_at)}
              </p>
              <p className="mt-1.5 whitespace-pre-line break-words text-sm text-ink">{item.note}</p>
              {item.attachments.length > 0 && (
                <div className="mt-2 sm:w-1/2">
                  {item.attachments.map((attachment) => (
                    <AttachmentButton key={attachment.id} attachment={attachment} onOpen={onOpen} onError={onError} />
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </Block>
  );
}
