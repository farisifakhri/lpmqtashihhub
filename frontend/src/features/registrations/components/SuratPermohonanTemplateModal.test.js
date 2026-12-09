import { describe, expect, it } from 'vitest';
import { buildSuratPermohonanContent, buildSuratPermohonanText } from './SuratPermohonanTemplateModal';

const labels = (c) => c.rows.map(([label]) => label);

describe('buildSuratPermohonanContent mengikuti pilihan penerbit', () => {
  it('Mushaf Baru: hal standar, ada data percetakan', () => {
    const c = buildSuratPermohonanContent({ kategori: 'Mushaf Baru', jenisNaskah: ['Cetak'], sizes: [{ ukuran: '15 x 21', oplah: 1000 }] });
    expect(c.hal).toBe('Permohonan Tanda Tashih');
    expect(labels(c)).toContain('Nama Percetakan');
    expect(c.rows.find(([l]) => l === 'Jenis Naskah')[1]).toBe('Cetak');
    expect(c.rows.find(([l]) => l === 'Rincian Ukuran & Oplah')[1][0]).toContain('15 x 21 cm');
  });

  it('Perpanjangan: hal perpanjangan dan nomor pendaftaran lama', () => {
    const c = buildSuratPermohonanContent({ kategori: 'Perpanjangan Tanda Tashih', nomorPendaftaranLama: 'P-123' });
    expect(c.hal).toBe('Permohonan Perpanjangan Tanda Tashih');
    expect(c.pembuka).toContain('P-123');
    expect(labels(c)).toContain('Nomor Kode Ukuran Lama');
    expect(buildSuratPermohonanContent({ kategori: 'Perpanjangan' }).isPerpanjangan).toBe(true);
  });

  it('Luar Negeri: data asal mushaf, tanpa percetakan', () => {
    const c = buildSuratPermohonanContent({ kategori: 'Mushaf Luar Negeri', negaraAsal: 'Mesir' });
    expect(c.hal).toBe('Permohonan Tanda Tashih Mushaf Luar Negeri');
    expect(labels(c)).not.toContain('Nama Percetakan');
    expect(buildSuratPermohonanText({ kategori: 'Mushaf Luar Negeri', negaraAsal: 'Mesir' })).toContain('Mesir');
  });
});
