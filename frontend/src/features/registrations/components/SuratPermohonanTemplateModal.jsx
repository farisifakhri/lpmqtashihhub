import React, { useState } from 'react';
import { X, Copy, Check, Download, FileText, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';

const DOTS = '........................................';
const MATERI_HINT = '(cantumkan seluruh materi dalam mushaf. Contoh: terjemah dan terjemah perkata, transliterasi, kode tajwid, tajwid warna, hadis, asbabunnuzul, tafsir, pelajaran tajwid, dzikir, doa khotmil qur’an, asmaul husna, dll)';
const filled = (value, fallback = DOTS) => (typeof value === 'string' ? value.trim() : value) || fallback;
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// Satu sumber isi surat untuk teks (salin) dan .doc (unduh), mengikuti pilihan penerbit di formulir.
export function buildSuratPermohonanContent({
  namaPenerbit,
  idPenerbit,
  namaMushaf,
  penanggungJawab,
  materi = '',
  sizes = [],
  namaPercetakan,
  alamatPercetakan,
  rencanaPencetakan,
  nomorSurat,
  tanggalSurat = null,
  kategori = 'Mushaf Baru',
  jenisNaskah = [],
  jenisMushaf = '',
  nomorPendaftaranLama = '',
  nomorKodeUkuranLama = '',
  negaraAsal = '',
  penerbitAsal = '',
  lembagaPentashihAsal = '',
} = {}) {
  const isPerpanjangan = String(kategori).startsWith('Perpanjangan');
  const isLuarNegeri = kategori === 'Mushaf Luar Negeri';
  const penerbit = filled(namaPenerbit);
  const mushaf = filled(namaMushaf);
  const date = tanggalSurat || new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });

  const sizeLines = Array.isArray(sizes) && sizes.some((s) => s?.ukuran || s?.oplah || (s?.panjang_cm && s?.lebar_cm))
    ? sizes.filter((s) => s?.ukuran || s?.oplah || (s?.panjang_cm && s?.lebar_cm)).map((s, idx) => {
        const ukuran = s.ukuran ? `${String(s.ukuran).trim()} cm`.replace(/cm\s*cm$/i, 'cm') : (s.panjang_cm && s.lebar_cm ? `${s.panjang_cm} x ${s.lebar_cm} cm` : '....................');
        const oplah = s.oplah ? `${Number(s.oplah).toLocaleString('id-ID')} eksemplar` : '.................... eksemplar';
        return `${idx + 1}. Ukuran: ${ukuran} | Oplah: ${oplah}`;
      })
    : ['1. Ukuran: .................... | Oplah: .................... eksemplar'];

  const hal = isPerpanjangan ? 'Permohonan Perpanjangan Tanda Tashih' : isLuarNegeri ? 'Permohonan Tanda Tashih Mushaf Luar Negeri' : 'Permohonan Tanda Tashih';
  const lampiran = isPerpanjangan
    ? 'Surat pernyataan tidak ada perubahan pada master mushaf dan bukti registrasi'
    : isLuarNegeri
      ? 'Bukti tanda tashih dari lembaga pentashih asal dan bukti registrasi'
      : 'Print out master mushaf Al-Qur’an dan bukti registrasi';
  const pembukaInti = isPerpanjangan
    ? `bermaksud memohon perpanjangan Surat Tanda Tashih untuk mushaf Al-Qur’an ${mushaf} dengan nomor pendaftaran lama ${filled(nomorPendaftaranLama, '....................')}. Kami menyatakan bahwa tidak terdapat perubahan apa pun pada master mushaf tersebut.`
    : isLuarNegeri
      ? `bermaksud memohon Surat Tanda Tashih untuk mushaf Al-Qur’an ${mushaf} terbitan luar negeri yang akan kami edarkan di Indonesia.`
      : `bermaksud memohon Surat Tanda Tashih untuk mushaf Al-Qur’an ${mushaf} yang akan kami terbitkan.`;
  const pembuka = `Dengan hormat kami sampaikan bahwa kami dari penerbit ${penerbit} dengan ID penerbit Al-Qur’an nomor ${filled(idPenerbit, '....................')} (nomor ID penerbit dapat dilihat pada aplikasi Layanan Tashih Online) ${pembukaInti} Adapun rincian mushaf tersebut adalah sebagai berikut:`;

  const rows = [
    ['Nama Mushaf', mushaf],
    ['Kategori Pendaftaran', filled(kategori)],
    ...(jenisMushaf ? [['Standar Mushaf', jenisMushaf]] : []),
    ...(Array.isArray(jenisNaskah) && jenisNaskah.length ? [['Jenis Naskah', jenisNaskah.join(', ')]] : []),
    ...(isPerpanjangan ? [
      ['Nomor Pendaftaran Lama', filled(nomorPendaftaranLama)],
      ['Nomor Kode Ukuran Lama', filled(nomorKodeUkuranLama)],
    ] : []),
    ...(isLuarNegeri ? [
      ['Negara Asal Mushaf', filled(negaraAsal)],
      ['Penerbit Asal Mushaf', filled(penerbitAsal)],
      ['Lembaga Pentashih Asal', filled(lembagaPentashihAsal)],
    ] : []),
    ['Penanggung Jawab Mushaf', filled(penanggungJawab)],
    ['Materi dalam Mushaf', filled(materi, MATERI_HINT)],
    ['Rincian Ukuran & Oplah', sizeLines],
    ...(isLuarNegeri ? [] : [
      ['Rencana Pencetakan', filled(rencanaPencetakan)],
      ['Nama Percetakan', filled(namaPercetakan)],
      ['Alamat Percetakan', filled(alamatPercetakan)],
    ]),
  ];

  return { penerbit, date, nomorSurat: filled(nomorSurat, '......................'), hal, lampiran, pembuka, rows, isPerpanjangan };
}

export function buildSuratPermohonanText(data = {}) {
  const c = buildSuratPermohonanContent(data);
  const rowText = c.rows.map(([label, value]) => Array.isArray(value)
    ? `${label.padEnd(24)}:\n${value.map((line) => `   ${line}`).join('\n')}`
    : `${label.padEnd(24)}: ${value}`).join('\n');

  return `KOP SURAT RESMI PENERBIT
================================================================================

Nomor       : ${c.nomorSurat}                                 Jakarta, ${c.date}
Lampiran    : ${c.lampiran}
Hal         : ${c.hal}

Yth. Kepala Lajnah Pentashihan Mushaf Al-Qur’an
BMBPSDM Kementerian Agama Republik Indonesia
di Jakarta

Assalamu’alaikum wr. wb.

${c.pembuka}

${rowText}

Demikian surat permohonan ini kami sampaikan, atas perhatian dan perkenannya kami ucapkan terima kasih.

Wassalamu’alaikum wr. wb.

Pimpinan Penerbit
${c.penerbit}


(Tanda tangan, nama lengkap pimpinan, dan stempel basah penerbit)

--------------------------------------------------------------------------------
PETUNJUK KELENGKAPAN PENDAFTARAN TASHIH:
1. Surat ini wajib dicetak di atas kop surat resmi penerbit, ditandatangani oleh pimpinan penerbit, dan dibubuhi stempel basah resmi.
2. Surat yang telah ditandatangani dan distempel dipindai (scan berwarna) sebagai format PDF (maks. 2 MB) dan diunggah pada Langkah 3 (Berkas Persyaratan).
3. Naskah master mushaf Al-Qur’an dikirimkan ke Kantor LPMQ (Gedung Bayt Al-Qur'an & Museum Istiqlal, TMII Jakarta Timur) bersama bukti registrasi permohonan tanda tashih.
================================================================================`;
}

export function buildSuratPermohonanDocHtml(data = {}) {
  const c = buildSuratPermohonanContent(data);
  const e = escapeHtml;
  const rowHtml = c.rows.map(([label, value]) => `
    <tr>
      <td style="width: 30%;">${e(label)}</td>
      <td style="width: 3%;">:</td>
      <td style="width: 67%;">${Array.isArray(value) ? value.map((line) => `<p style="margin: 0 0 2pt 0;">${e(line)}</p>`).join('') : e(value)}</td>
    </tr>`).join('');

  return `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head>
  <meta charset='utf-8'>
  <title>${e(c.hal)}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page Section1 {
      size: 21.0cm 29.7cm;
      margin: 2.5cm 2.5cm 2.5cm 2.5cm;
    }
    div.Section1 { page: Section1; }
    body {
      font-family: 'Times New Roman', Times, serif;
      font-size: 12pt;
      line-height: 1.35;
      color: #000;
    }
    p { margin: 0 0 6pt 0; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8pt; }
    td { vertical-align: top; padding: 2pt 3pt; font-size: 12pt; }
  </style>
</head>
<body>
<div class="Section1">
  <div style="text-align: center; border-bottom: 3px double #000; padding-bottom: 6pt; margin-bottom: 14pt;">
    <p style="font-size: 14pt; font-weight: bold; margin: 0; text-transform: uppercase;">[KOP SURAT RESMI PENERBIT]</p>
    <p style="font-size: 10pt; margin: 0; color: #555;">[Alamat Lengkap Kantor, Telepon, Email Resmi, dan Website]</p>
  </div>

  <table style="margin-bottom: 12pt;">
    <tr>
      <td style="width: 15%;">Nomor</td>
      <td style="width: 2%;">:</td>
      <td style="width: 48%;">${e(c.nomorSurat)}</td>
      <td style="width: 35%; text-align: right;">Jakarta, ${e(c.date)}</td>
    </tr>
    <tr>
      <td>Lampiran</td>
      <td>:</td>
      <td colspan="2">${e(c.lampiran)}</td>
    </tr>
    <tr>
      <td>Hal</td>
      <td>:</td>
      <td colspan="2"><strong>${e(c.hal)}</strong></td>
    </tr>
  </table>

  <p style="margin-bottom: 12pt;">
    Yth. <strong>Kepala Lajnah Pentashihan Mushaf Al-Qur’an</strong><br/>
    BMBPSDM Kementerian Agama Republik Indonesia<br/>
    di Jakarta
  </p>

  <p style="margin-bottom: 8pt;">Assalamu’alaikum wr. wb.</p>

  <p style="text-align: justify; text-indent: 30pt; margin-bottom: 10pt;">${e(c.pembuka)}</p>

  <table style="margin-left: 15pt; width: 96%; margin-bottom: 12pt;">${rowHtml}
  </table>

  <p style="text-align: justify; text-indent: 30pt; margin-bottom: 14pt;">
    Demikian surat permohonan ini kami sampaikan, atas perhatian dan perkenannya kami ucapkan terima kasih.
  </p>

  <p style="margin-bottom: 10pt;">Wassalamu’alaikum wr. wb.</p>

  <table style="width: 100%; margin-top: 18pt;">
    <tr>
      <td style="width: 55%;"></td>
      <td style="width: 45%; text-align: center;">
        <p style="margin-bottom: 50pt;">
          Pimpinan Penerbit<br/>
          <strong>${e(c.penerbit)}</strong>
        </p>
        <p style="margin-bottom: 2pt; font-weight: bold; text-decoration: underline;">
          ( .......................................................... )
        </p>
        <p style="font-size: 10pt; color: #555;">Tanda tangan &amp; Stempel Basah</p>
      </td>
    </tr>
  </table>

  <div style="margin-top: 30pt; padding: 8pt; border: 1pt dashed #888; font-size: 9pt; color: #444; background-color: #f9f9f9;">
    <strong>Petunjuk Kelengkapan Berkas LPMQ Kemenag RI:</strong>
    <ol style="margin: 4pt 0 0 16pt; padding: 0;">
      <li>Surat ini dicetak pada kop surat resmi penerbit, ditandatangani oleh pimpinan, dan distempel basah.</li>
      <li>Surat dipindai (scan berwarna) sebagai berkas <strong>PDF</strong> (maksimal 2 MB) dan diunggah pada Langkah 3 formulir pendaftaran tashih online.</li>
      <li>Naskah master fisik mushaf Al-Qur’an dikirimkan ke Kantor Layanan LPMQ bersama cetakan bukti registrasi pendaftaran.</li>
    </ol>
  </div>
</div>
</body>
</html>`;
}

export function downloadWordDoc(filename, htmlContent) {
  const blob = new Blob(['\ufeff', htmlContent], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.doc') ? filename : `${filename}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SuratPermohonanTemplateModal({
  isOpen,
  onClose,
  data = {},
}) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const letterText = buildSuratPermohonanText(data);
  const letterDocHtml = buildSuratPermohonanDocHtml(data);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(letterText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = letterText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDownloadDoc = () => {
    const filename = `Format-Surat-${buildSuratPermohonanContent(data).hal.replace(/\s+/g, '-')}-${(data.namaMushaf || 'Mushaf').replace(/[^a-zA-Z0-9_-]/g, '_')}.doc`;
    downloadWordDoc(filename, letterDocHtml);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-xs animate-fadeIn overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-3xl rounded-2xl bg-white shadow-2xl border border-line overflow-hidden my-8 max-h-[90vh] flex flex-col animate-scaleUp">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-4 bg-surface">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-200 text-brand-800 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-brand-700" />
            </div>
            <div>
              <h3 id="template-modal-title" className="text-sm sm:text-base font-bold text-ink">
                Format Baku Surat Permohonan Tanda Tashih
              </h3>
              <p className="text-xs text-ink-muted">
                Standar resmi Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ) Kementerian Agama RI
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-ink-muted hover:text-ink hover:bg-canvas rounded-lg transition-colors cursor-pointer"
            aria-label="Tutup jendela format surat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body: Styled Letter Paper */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4 bg-canvas/40">
          <div className="p-3.5 rounded-xl bg-brand-50/70 border border-brand-200 text-xs text-brand-900 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-brand-800 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Petunjuk:</strong> Unduh format surat Microsoft Word (<strong>.doc</strong>) di bawah ini atau salin teksnya. Cetak di atas kop resmi penerbit Anda, lengkapi data mushaf, bubuhkan tanda tangan pimpinan &amp; stempel basah, lalu <strong>scan sebagai PDF</strong> untuk diunggah pada Langkah 3.
            </p>
          </div>

          <div className="p-6 sm:p-8 rounded-xl bg-white border border-line shadow-xs font-serif text-xs sm:text-sm text-ink space-y-4 leading-relaxed whitespace-pre-wrap select-all">
            {letterText}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3.5 bg-surface">
          <span className="text-xs text-ink-muted font-sans">
            Format file unduhan: Microsoft Word (.doc)
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopy}
              className="text-xs font-semibold"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 mr-1.5 text-civic-success" />
                  <span className="text-civic-success">Format Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 mr-1.5" />
                  Salin Teks Format
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleDownloadDoc}
              className="text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Unduh Dokumen (.doc)
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="text-xs"
            >
              Tutup
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
