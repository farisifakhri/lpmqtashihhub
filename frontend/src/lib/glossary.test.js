import { describe, it, expect } from 'vitest';
import {
  formatDocumentType,
  formatDocumentStatus,
  formatRegistrationStatus,
  layananLabel,
  formatHandoverStatus,
  formatRevisionKind,
  formatStage,
  formatPhysicalCondition,
  formatRecapScope,
  formatCourier,
  formatFileType,
  formatRole,
  formatUserStatus,
} from './glossary';

describe('Glosarium & Formatters Narasi Resmi (B-12)', () => {
  it('formats document types accurately to friendly Indonesian text', () => {
    expect(formatDocumentType('SURAT_TANDA_TASHIH')).toBe('Surat Tanda Tashih (STT)');
    expect(formatDocumentType('SURAT_HASIL_VERIFIKASI')).toBe('Surat Hasil Verifikasi Berkas & Naskah');
    expect(formatDocumentType('REVISION_RETURN_LETTER')).toBe('Surat Hasil Sidang Perbaikan');
    expect(formatDocumentType('REVISION_RETURN_LETTER', 'NASKAH_DUMI')).toBe('Surat Hasil Sidang Dumi');
    expect(formatDocumentType('REVISION_RETURN_LETTER', { revision_kind: 'NASKAH_DUMI', sidang_stage: 'INITIAL' })).toBe('Surat Hasil Sidang Naskah Awal');
    expect(formatDocumentType('REVISION_RETURN_LETTER', { revision_kind: 'NASKAH_DUMI', revision_round: 1 })).toBe('Surat Hasil Sidang Naskah Awal');
    expect(formatDocumentType('REVISION_RETURN_LETTER', { revision_kind: 'NASKAH_PERBAIKAN', sidang_stage: 'REVISION' })).toBe('Surat Hasil Sidang Perbaikan');
    expect(formatDocumentType(null)).toBe('-');
    expect(formatDocumentType('UNKNOWN_DOC')).toBe('UNKNOWN DOC');
  });

  it('menampilkan kondisi master fisik tanpa kode sistem dan tanpa mengarang bila belum ada data', () => {
    expect(formatPhysicalCondition('LENGKAP_CATATAN')).toBe('Ada catatan');
    expect(formatPhysicalCondition('BAIK')).toBe('Baik & lengkap');
    expect(formatPhysicalCondition(null)).toBe('-');
  });

  it('formats document status properly without raw system codes', () => {
    expect(formatDocumentStatus('DRAFT')).toBe('Draf Dokumen');
    expect(formatDocumentStatus('ISSUED')).toBe('Resmi Diterbitkan');
    expect(formatDocumentStatus('SUPERSEDED')).toBe('Digantikan Versi Baru');
    // Status pengiriman surat hasil verifikasi (VerificationDocumentStatus)
    expect(formatDocumentStatus('EMAIL_FAILED')).toBe('Gagal Terkirim ke Penerbit');
    expect(formatDocumentStatus('EMAIL_QUEUED')).toBe('Sedang Dikirim ke Penerbit');
    expect(formatDocumentStatus('SENT')).toBe('Terkirim ke Penerbit');
    expect(formatDocumentStatus('RETURNED')).toBe('Dikembalikan');
    expect(formatDocumentStatus(null)).toBe('-');
  });

  it('formats registration status with Indonesian official terms', () => {
    expect(formatRegistrationStatus('READY_FOR_VERIFICATION')).toBe('Menunggu Penugasan Verifikator');
    expect(formatRegistrationStatus('IN_VERIFICATION')).toBe('Sedang Diverifikasi');
    expect(formatRegistrationStatus('AWAITING_PAYMENT')).toBe('Menunggu Pembayaran PNBP');
    expect(formatRegistrationStatus('TASHIH_IN_PROGRESS')).toBe('Sidang Tashih Berjalan');
    expect(formatRegistrationStatus(null)).toBe('Proses Verifikasi');
  });

  it('formats handover status, stage, revision kind and recap scope', () => {
    expect(formatHandoverStatus('CONFIRMED')).toBe('Dikonfirmasi / Selesai');
    expect(formatRevisionKind('NASKAH_DUMI')).toBe('Naskah Dumi (Pra-Cetak)');
    expect(formatStage('DUMMY')).toBe('Tashih Tahap Dumi (Pra-Cetak)');
    expect(formatRecapScope('TEAM')).toBe('Mewakili Tim (Kolektif)');
    expect(formatCourier('LOKET_LPMQ')).toBe('Serah Langsung ke Kantor LPMQ');
    expect(formatCourier('LAINNYA')).toBe('Ekspedisi Lainnya');
    expect(formatFileType('COVER')).toBe('Sampul / Cover Naskah');
    expect(formatRole('ADMIN_INTERNAL')).toBe('Helper Admin');
    expect(formatUserStatus('ACTIVE')).toBe('Aktif');
  });
});


describe('layananLabel', () => {
  it('mengutamakan layanan hasil kalkulasi, lalu nama jenis layanan, lalu fallback', () => {
    const service_type = { name: "Mushaf Al-Qur'an 30 Juz" };
    expect(layananLabel({ service_type, fee_sla_snapshot: { layanan_display: "Al-Qur'an 30 Juz (+ Qiraat)" } })).toBe("Al-Qur'an 30 Juz (+ Qiraat)");
    expect(layananLabel({ service_type })).toBe("Mushaf Al-Qur'an 30 Juz");
    expect(layananLabel(null, 'Mushaf Standar')).toBe('Mushaf Standar');
  });
});
