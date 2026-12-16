import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReceiptFields, renderRegistrationReceiptPdf } from '../../src/services/registration-receipt-pdf.service.js';

// Tanda terima harus sama persis dengan isian penerbit, tanpa nilai contoh/karangan.
const reg = {
  registration_no: 'REG-202612-0021', title: 'AL-Quran', registration_category: 'NEW',
  publisher: { legal_name: 'PT Pustaka Mushaf Uji Coba', nomor_induk_penerbit: 'NIP-001' },
  manuscripts: [{ title: 'AL-Quran', variants: [{ ukuran: '29,7  x 30', oplah: 8876 }], items: [] }],
  foreign_metadata: {
    jenis_naskah: ["1. Al-Qur'an 30 Juz", '3. Qiraat', '2. Cetak', "3. Waqaf Ibtida'"],
    materi_tambahan: ['Hadis'], penanggung_jawab_materi_tambahan: 'afdhal',
    penanggung_jawab_produk: 'Afdhal', penanggung_jawab_wa: '+6285273875479', penanggung_jawab_email: 'mushaf@penerbit.com',
    jenis_mushaf: 'Mushaf Standar Usmani', nama_percetakan: 'Al-quran nur', alamat_percetakan: 'legoso',
    rencana_pencetakan: 'kapan kapann', deskripsi_mushaf: 'tes',
    sudah_tashih_internal: false, bukti_tashih_internal_file_id: null,
    surat_permohonan_file_id: 'f1', cover_file_id: 'f2', contoh_halaman_file_id: null,
  },
  uploaded_files: { f1: { file_name: 'permohonan.pdf' }, f2: { file_name: 'cover.jpg' } },
};

test('buildReceiptFields memakai isian penerbit apa adanya', () => {
  const f = buildReceiptFields(reg);
  const data = Object.fromEntries(f.dataMushaf);
  assert.equal(data['Nomor Induk Penerbit'], 'NIP-001');
  assert.equal(data['Ukuran'], '29,7 x 30');
  assert.equal(data['Oplah'], '8.876');
  assert.equal(data['Jenis Naskah'], "Al-Qur'an 30 Juz");
  assert.equal(data['Fitur / Konten Tambahan Naskah'], "Qiraat, Waqaf Ibtida'");
  assert.equal(data['Media Penerbitan'], 'Cetak');
  assert.equal(data['Alamat Percetakan'], 'legoso');
  assert.equal(data['No. WhatsApp Penanggung Jawab'], '+6285273875479');
  assert.deepEqual(f.materiTambahan, [['Materi tambahan pada mushaf', 'Hadis'], ['Penanggung Jawab materi tambahan', 'afdhal']]);
  const dok = Object.fromEntries(f.dokumen);
  assert.equal(dok['Surat Permohonan Tanda tashih mushaf baru *'], 'permohonan.pdf');
  assert.equal(dok['Gambar cover mushaf *'], 'cover.jpg');
  assert.equal(dok['Gambar contoh halaman naskah *'], 'Belum diunggah');
  assert.equal(dok['Apakah Sudah dilakukan Tashih Internal? *'], 'Belum');
  assert.equal(dok['Bukti Tashih Internal'], undefined);
});

test('buildReceiptFields tidak mengarang nilai saat isian kosong', () => {
  const f = buildReceiptFields({ registration_category: 'NEW' });
  for (const [, value] of f.dataMushaf) assert.ok(!/CORDOBA|Gramedia|Usman|10\.000|21,0/.test(value), value);
  assert.equal(Object.fromEntries(f.dataMushaf)['Nama Percetakan'], '-');
});

test('buildReceiptFields merinci oplah per ukuran, tidak dijumlahkan', () => {
  const multi = { ...reg, manuscripts: [{ title: 'AL-Quran', items: [], variants: [{ ukuran: '21 x 29', oplah: 1000 }, { ukuran: '15 x 21', oplah: 1000 }, { ukuran: '10 x 14', oplah: 1000 }] }] };
  const data = Object.fromEntries(buildReceiptFields(multi).dataMushaf);
  assert.equal(data['Oplah'], '1.000 / 1.000 / 1.000');
});

test('dokumen mushaf memakai nama berkas asli kiriman penerbit, bukan URL', () => {
  const dokumen = Object.fromEntries(buildReceiptFields(reg).dokumen);
  assert.equal(dokumen['Surat Permohonan Tanda tashih mushaf baru *'], 'permohonan.pdf');
  assert.equal(dokumen['Gambar cover mushaf *'], 'cover.jpg');
  assert.equal(dokumen['Gambar contoh halaman naskah *'], 'Belum diunggah');
  for (const value of Object.values(dokumen)) assert.ok(!/https?:\/\//.test(value), value);
});

test('nama berkas sangat panjang tetap dapat dirender (dibungkus ke baris berikut)', async () => {
  const long = { ...reg, uploaded_files: { f1: { file_name: `${'Surat_Permohonan_Tanda_Tashih_'.repeat(6)}.pdf` }, f2: { file_name: 'cover.jpg' } } };
  const buffer = await renderRegistrationReceiptPdf(long);
  assert.ok(buffer.length > 1000);
});
