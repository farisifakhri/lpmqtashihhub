import { useEffect, useRef, useState } from 'react';
import { CloudUpload, FileText, Minus, Plus, RefreshCw, Replace, ScanLine, ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import { diffLines, compareVerdict } from '@/lib/letter-diff';
import { checkLabel } from '@/lib/stt-label';

export const MAX_LETTER_BYTES = 10 * 1024 * 1024;
export const isPdfFile = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

const VERDICTS = {
  same: {
    Icon: ShieldCheck, box: 'bg-brand-50 border-brand-100', icon: 'bg-brand-100 text-brand-700', title: 'text-brand-900',
    heading: 'Sama dengan surat asli',
    text: 'Isi teks dan tampilan berkas Anda sama dengan surat asli yang tercatat di sistem LPMQ.',
  },
  visual: {
    Icon: ShieldAlert, box: 'bg-civic-warningSoft border-civic-warningLine', icon: 'bg-surface text-civic-warning', title: 'text-civic-warning',
    heading: 'Teks sama, tetapi tampilan berbeda',
    text: 'Seluruh teks sama dengan surat asli, namun ada bagian tampilan yang berbeda (ditandai merah), misalnya tanda tangan, stempel, gambar, atau jumlah halaman. Periksa area bertanda.',
  },
  changed: {
    Icon: ShieldX, box: 'bg-civic-dangerSoft border-civic-dangerLine', icon: 'bg-surface text-civic-danger', title: 'text-civic-danger',
    heading: 'Berkas BERBEDA dari surat asli',
    text: 'Isi surat telah diubah. Daftar di bawah menunjukkan bagian yang berbeda; yang berlaku adalah surat asli dari sistem.',
  },
  scan: {
    Icon: ScanLine, box: 'bg-civic-warningSoft border-civic-warningLine', icon: 'bg-surface text-civic-warning', title: 'text-civic-warning',
    heading: 'Berkas tidak memuat teks (hasil pindai/foto)',
    text: 'Teks tidak dapat dibaca dari berkas ini sehingga hanya tampilannya yang dibandingkan. Area yang berbeda dari surat asli ditandai merah.',
  },
};

const LABEL_VERDICTS = {
  same: {
    ...VERDICTS.same, heading: 'Label cocok dengan STT ini',
    text: 'QR dan kode pada label sama dengan data LPMQ. Label bisa disalin, jadi cocokkan juga judul, penerbit, dan status di bagian atas halaman ini dengan mushafnya.',
  },
  changed: {
    ...VERDICTS.changed, heading: 'Label TIDAK COCOK dengan STT ini',
    text: 'QR atau kode pada label berbeda dari data LPMQ. Periksa label yang bertanda di bawah.',
  },
  unreadable: {
    ...VERDICTS.scan, heading: 'Label belum dapat dipastikan',
    text: 'Ada QR atau kode yang tidak terbaca. Gunakan PDF label asli yang diunduh dari sistem, atau pindai QR label dengan kamera ponsel.',
  },
};

const CHANGE_STYLES = {
  changed: { Icon: Replace, label: 'Diubah', tone: 'text-civic-warning' },
  removed: { Icon: Minus, label: 'Dihapus', tone: 'text-civic-danger' },
  added: { Icon: Plus, label: 'Ditambahkan', tone: 'text-civic-info' },
};

function LabelReport({ label, headingRef }) {
  const { Icon, box, icon, title, heading, text } = LABEL_VERDICTS[label.verdict];
  return (
    <section className="space-y-4" aria-label="Hasil pemeriksaan label tashih">
      <div className={`flex items-start gap-4 rounded-2xl border p-5 ${box}`}>
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${icon}`}><Icon className="h-6 w-6" aria-hidden="true" /></span>
        <div className="min-w-0">
          <h3 ref={headingRef} tabIndex={-1} className={`text-lg font-bold outline-none ${title}`}>{heading}</h3>
          <p className="mt-1 text-sm text-ink-muted">{text}</p>
        </div>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {label.items.map(({ code, image, problem, danger }, index) => (
          <li key={index} className="flex items-center gap-4 p-4 text-sm">
            <img src={image} alt={`Label ${index + 1}`} className="h-32 max-w-[50%] shrink-0 object-contain" />
            <div className="min-w-0">
              <p className="break-words font-mono font-semibold text-ink">{code || 'Tanpa kode'}</p>
              <p className={problem ? `font-semibold ${danger ? 'text-civic-danger' : 'text-civic-warning'}` : 'text-ink-muted'}>{problem || 'QR dan kode cocok.'}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Membandingkan surat unggahan dengan surat asli: perubahan teks per baris dan area tampilan yang berbeda.
 * Bila `stt` ({ token, codes }) diisi (halaman tujuan QR STT), PDF label tashih dikenali dan diperiksa sebagai label,
 * dan gambar STT asli tidak ditampilkan.
 */
export function LetterDiffReport({ original, uploaded, stt, autoFocus = true }) {
  const [state, setState] = useState({ status: 'loading' });
  const headingRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    (async () => {
      const lib = await import('@/lib/pdf-qr');
      const [originalBytes, uploadedBytes] = await Promise.all([bytesOf(original), bytesOf(uploaded)]);
      // pdfjs memindahkan buffer ke worker, jadi tiap pemanggilan diberi salinan sendiri.
      const labelPages = stt && await lib.readLabelPages(uploadedBytes.slice());
      if (labelPages) return { label: checkLabel(labelPages, stt) };
      const [originalLines, uploadedLines, visual] = await Promise.all([
        lib.extractPdfLines(originalBytes.slice()),
        lib.extractPdfLines(uploadedBytes.slice()),
        lib.comparePdfVisual(originalBytes.slice(), uploadedBytes.slice()),
      ]);
      const changes = uploadedLines.length ? diffLines(originalLines, uploadedLines) : [];
      return { changes, visual, verdict: compareVerdict({ uploadedLines, changes, ...visual }) };
    })()
      .then((result) => { if (!cancelled) setState({ status: 'done', ...result }); })
      .catch(() => { if (!cancelled) setState({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [original, uploaded, stt]);

  // Fokus ke kesimpulan agar hasil langsung terbaca (juga oleh pembaca layar).
  useEffect(() => { if (autoFocus && state.status === 'done') headingRef.current?.focus(); }, [autoFocus, state.status]);

  if (state.status === 'loading') {
    return (
      <p role="status" className="flex items-center gap-2 rounded-xl border border-line bg-surface-subtle p-4 text-sm text-ink-muted">
        <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> Membandingkan berkas Anda dengan surat asli…
      </p>
    );
  }
  if (state.status === 'error') {
    return (
      <p role="alert" className="rounded-xl border border-civic-dangerLine bg-civic-dangerSoft p-4 text-sm text-civic-danger">
        Berkas tidak dapat dibaca sebagai PDF, sehingga belum dapat dibandingkan. Pastikan berkas tidak rusak atau terkunci kata sandi.
      </p>
    );
  }

  if (state.label) return <LabelReport label={state.label} headingRef={headingRef} />;

  const verdict = VERDICTS[state.verdict];
  const { Icon } = verdict;
  const { changes, visual } = state;

  return (
    <section className="space-y-4" aria-label="Hasil perbandingan dengan surat asli">
      <div className={`flex items-start gap-4 rounded-2xl border p-5 ${verdict.box}`}>
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${verdict.icon}`}>
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 ref={headingRef} tabIndex={-1} className={`text-lg font-bold outline-none ${verdict.title}`}>{verdict.heading}</h3>
          <p className="mt-1 text-sm text-ink-muted">{verdict.text}</p>
          {visual.pageCountDiffers && (
            <p className="mt-1 text-sm font-semibold text-ink">Jumlah halaman berkas Anda berbeda dari surat asli.</p>
          )}
        </div>
      </div>

      {changes.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <h4 className="border-b border-line bg-surface-subtle px-4 py-3 text-sm font-semibold">
            {changes.length} bagian teks berbeda
          </h4>
          <ol className="divide-y divide-line">
            {changes.map((change, index) => {
              const style = CHANGE_STYLES[change.type];
              return (
                <li key={index} className="grid gap-2 px-4 py-3 text-sm sm:grid-cols-[7rem_1fr_1fr]">
                  <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${style.tone}`}>
                    <style.Icon className="h-3.5 w-3.5" aria-hidden="true" /> {style.label}
                  </span>
                  <div className="min-w-0">
                    <span className="block text-2xs font-semibold uppercase tracking-wide text-ink-muted">Surat asli</span>
                    <span className="break-words">{change.before ?? <em className="text-ink-muted">tidak ada</em>}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-2xs font-semibold uppercase tracking-wide text-ink-muted">Berkas Anda</span>
                    <span className={`break-words ${change.after ? 'font-semibold text-civic-danger' : ''}`}>
                      {change.after ?? <em className="text-ink-muted">dihapus</em>}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <div className={`grid gap-4 ${stt ? '' : 'lg:grid-cols-2'}`}>
        {[
          ['Berkas Anda (area berbeda ditandai merah)', 'uploaded'],
          ...(stt ? [] : [['Surat asli dari sistem', 'original']]),
        ].map(([title, key]) => (
          <figure key={key} className="space-y-2 rounded-2xl border border-line bg-surface p-3">
            <figcaption className="text-sm font-semibold">{title}</figcaption>
            <div className="max-h-[75vh] space-y-2 overflow-auto rounded-xl border border-line bg-canvas p-2">
              {visual.pages.map((page, index) => (page[key] ? (
                <img key={index} src={page[key]} alt={`${title}, halaman ${index + 1}`} className="w-full rounded-md bg-white shadow-sm" />
              ) : (
                <p key={index} className="rounded-md border border-dashed border-line p-6 text-center text-xs text-ink-muted">
                  Halaman {index + 1} tidak ada pada surat asli.
                </p>
              )))}
            </div>
          </figure>
        ))}
      </div>
    </section>
  );
}

/** Area unggah surat yang dipegang pengguna + laporan perbandingannya. `original` wajib sudah dimuat. */
export function LetterCompare({ original, stt }) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);

  const pick = (picked) => {
    if (!picked) return;
    if (!isPdfFile(picked) || picked.size > MAX_LETTER_BYTES) {
      setFile(null);
      setError('Pilih berkas PDF berukuran maksimal 10 MB.');
      return;
    }
    setError('');
    setFile(picked);
  };

  return (
    <section className="space-y-4">
      <div
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
        onDrop={(event) => { event.preventDefault(); setDragging(false); pick(event.dataTransfer.files?.[0]); }}
        className={`rounded-2xl border-2 border-dashed p-5 transition-colors ${dragging ? 'border-brand-700 bg-brand-50' : 'border-line-strong bg-canvas'}`}
      >
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700 ring-1 ring-brand-100">
            <CloudUpload className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="text-base font-semibold">{stt ? 'Bandingkan surat atau label yang Anda pegang' : 'Bandingkan surat yang Anda pegang'}</h2>
          <p className="max-w-lg text-xs text-ink-muted">
            Unggah PDF surat{stt && ' atau label tashih'} (asli maupun yang sudah diedit). Berkas dibandingkan langsung di peramban Anda dan tidak dikirim ke server.
          </p>
        </div>
        <div className="mx-auto mt-4 flex max-w-lg flex-col gap-2 sm:flex-row">
          <div className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm">
            <FileText className={`h-4 w-4 shrink-0 ${file ? 'text-brand-700' : 'text-ink-muted'}`} aria-hidden="true" />
            <span className={`truncate ${file ? 'font-medium' : 'text-ink-muted'}`}>{file ? file.name : 'Belum ada berkas'}</span>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
          >
            <CloudUpload className="h-4 w-4" aria-hidden="true" /> {file ? 'Ganti Berkas' : 'Pilih PDF'}
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          aria-label="Unggah PDF surat untuk dibandingkan"
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => { pick(event.target.files?.[0]); event.target.value = ''; }}
        />
      </div>
      {error && <p role="alert" className="rounded-lg border border-civic-dangerLine bg-civic-dangerSoft p-3 text-sm text-civic-danger">{error}</p>}
      {file && <LetterDiffReport original={original} uploaded={file} stt={stt} />}
    </section>
  );
}
