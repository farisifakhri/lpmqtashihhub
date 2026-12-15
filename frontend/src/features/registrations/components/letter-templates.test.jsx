import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  SuratPermohonanTemplateModal,
  buildSuratPermohonanDocHtml,
  buildSuratPermohonanText,
  suratPermohonanFilename,
} from './SuratPermohonanTemplateModal';
import {
  buildSuratPendaftaranDocHtml,
  buildSuratPendaftaranText,
  suratPendaftaranFilename,
} from '@/features/auth/components/SuratPendaftaranTemplateModal';
import { escapeHtml, letterFileSlug } from './letter-template-utils';

describe('format surat unduhan (.doc)', () => {
  it('meng-escape isian penerbit agar karakter HTML tidak merusak surat Word', () => {
    const html = buildSuratPermohonanDocHtml({
      namaPenerbit: 'PT Cahaya <Ilmu> & Co',
      namaMushaf: 'Mushaf "Al-Qur’an" & Terjemah',
      materi: '<script>alert(1)</script>',
    });

    expect(html).toContain('PT Cahaya &lt;Ilmu&gt; &amp; Co');
    expect(html).toContain('Mushaf &quot;Al-Qur’an&quot; &amp; Terjemah');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<Ilmu>');

    const pendaftaran = buildSuratPendaftaranDocHtml({ alamatKantor: 'Jl. A <No. 1> & 2' });
    expect(pendaftaran).toContain('Jl. A &lt;No. 1&gt; &amp; 2');
  });

  it('isian kosong atau hanya spasi diganti titik-titik, bukan dibiarkan kosong', () => {
    const text = buildSuratPendaftaranText({ namaPenerbit: '', npwp: '   ', nib: null });
    expect(text).toContain('Bertindak atas nama : ........................................ (Perusahaan / Yayasan / Lembaga)');
    expect(text).toContain('NPWP Badan Hukum    : ..............................');
    expect(text).toContain('NIB (jika ada)      : ..............................');

    const permohonan = buildSuratPermohonanText({ namaMushaf: '', materi: '' });
    expect(permohonan).toContain('Nama Mushaf             : ........................................');
    expect(permohonan).toContain('Materi dalam Mushaf     : (cantumkan seluruh materi');
  });

  it('teks salinan tetap memakai karakter asli (tanpa escape HTML)', () => {
    const text = buildSuratPermohonanText({ namaPenerbit: 'PT A & B' });
    expect(text).toContain('penerbit PT A & B dengan');
  });

  it('status tashih internal mengikuti pilihan penerbit', () => {
    expect(buildSuratPermohonanText({ sudahTashihInternal: true })).toContain('Sudah ditashih internal');
    expect(buildSuratPermohonanDocHtml({})).toContain('Belum ditashih internal');
  });

  it('mencantumkan ukuran dan oplah dengan format Indonesia', () => {
    const html = buildSuratPermohonanDocHtml({ sizes: [{ panjang_cm: 21, lebar_cm: 29.7, oplah: 10000 }] });
    expect(html).toContain('1. Ukuran: 21 x 29.7 cm &nbsp;|&nbsp; Oplah: 10.000 eksemplar');
  });

  it('nama berkas rapi dan tidak berisi deretan garis bawah dari titik-titik', () => {
    expect(suratPermohonanFilename('Mushaf Al-Qur’an Terjemah')).toBe('Format-Surat-Permohonan-Tanda-Tashih-Mushaf_Al-Qur_an_Terjemah.doc');
    expect(suratPermohonanFilename('........................................')).toBe('Format-Surat-Permohonan-Tanda-Tashih-Mushaf.doc');
    expect(suratPermohonanFilename(undefined)).toBe('Format-Surat-Permohonan-Tanda-Tashih-Mushaf.doc');
    expect(suratPendaftaranFilename('PT. Cahaya Ilmu')).toBe('Format-Surat-Pendaftaran-Penerbit-PT_Cahaya_Ilmu.doc');
    expect(letterFileSlug('   ', 'X')).toBe('X');
    expect(escapeHtml("A'B")).toBe('A&#39;B');
  });

  it('modal menampilkan data permohonan yang dikirim lewat prop data', () => {
    render(
      <SuratPermohonanTemplateModal
        isOpen
        onClose={() => {}}
        data={{ namaPenerbit: 'PT Cahaya Ilmu', idPenerbit: 'NIP-2026-001', namaMushaf: 'Mushaf Cahaya' }}
      />,
    );
    const preview = screen.getByText(/ID penerbit Al-Qur’an nomor NIP-2026-001/);
    expect(preview.textContent).toContain('PT Cahaya Ilmu');
    expect(preview.textContent).toContain('Mushaf Cahaya');
  });
});
