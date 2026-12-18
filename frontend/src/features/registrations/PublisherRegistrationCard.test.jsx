import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PublisherRegistrationCard } from './PublisherRegistrationCard';

const card = (overrides) => render(
  <MemoryRouter>
    <PublisherRegistrationCard registration={{
      id: 'r1', registration_no: 'REG-1', title: 'Mushaf Uji', status: 'IN_VERIFICATION', created_at: '2026-11-20T00:00:00Z', ...overrides,
    }} />
  </MemoryRouter>,
);
const inHours = (hours) => new Date(Date.now() + hours * 3600_000).toISOString();

describe('PublisherRegistrationCard SLA verifikasi', () => {
  it('shows draft action without official workflow progress', () => {
    card({ status: 'DRAFT', updated_at: '2026-11-25T00:00:00Z' });
    expect(screen.getByRole('link', { name: /Lanjutkan Draft/ })).toHaveAttribute('href', '/publisher/new-registration?draftId=r1');
    expect(screen.getByText(/Diperbarui/)).toBeInTheDocument();
    expect(screen.queryByText('2. Verifikasi Fisik')).not.toBeInTheDocument();
    expect(screen.queryByText('4. STT')).not.toBeInTheDocument();
  });
  it('draf belum bernomor registrasi; nomor tampil setelah dikirim', () => {
    card({ status: 'DRAFT', registration_no: null, updated_at: '2026-11-25T00:00:00Z' });
    expect(screen.getByText('Belum bernomor (draf)')).toBeInTheDocument();
  });

  it('STT terbit: rincian SLA & tahap dilipat, bisa dibuka', () => {
    const { container } = card({ status: 'COMPLETED' });
    const details = container.querySelector('details');
    expect(details).not.toHaveAttribute('open');
    expect(screen.getByText('Rincian SLA & tahap')).toBeInTheDocument();
    expect(details).toContainElement(screen.getByText('4. STT'));
  });

  it('belum terbit: pelacak tahap tidak dilipat', () => {
    const { container } = card({ status: 'TASHIH_IN_PROGRESS' });
    expect(container.querySelector('details')).toBeNull();
    expect(screen.getByText('4. STT')).toBeVisible();
  });

  it('menampilkan nomor registrasi setelah pengajuan dikirim', () => {
    card({ registration_no: 'REG-202612-0041' });
    expect(screen.getByText('REG-202612-0041')).toBeInTheDocument();
    expect(screen.queryByText('Belum bernomor (draf)')).not.toBeInTheDocument();
  });

  it('menampilkan sisa waktu SLA saat verifikator sudah ditugaskan', () => {
    card({ verification_assignments: [{ due_at: inHours(30) }] });
    expect(screen.getByText('SLA Verifikasi')).toBeInTheDocument();
    expect(screen.getByText(/^(Sisa|Mendekati batas · sisa) [\d jamenitHK]+ kerja$/)).toBeInTheDocument();
  });

  it('tetap menampilkan SLA saat menunggu pengesahan Kepala', () => {
    card({ status: 'WAITING_VERIFICATION_APPROVAL', verification_assignments: [{ due_at: inHours(30) }] });
    expect(screen.getByText('SLA Verifikasi')).toBeInTheDocument();
  });

  it('menghentikan indikator SLA setelah hasil disahkan Kepala', () => {
    card({ status: 'VERIFICATION_APPROVED', verification_assignments: [{ due_at: inHours(30) }] });
    expect(screen.queryByText('SLA Verifikasi')).not.toBeInTheDocument();
  });

  it('menandai SLA terlewati', () => {
    card({ status: 'VERIFICATION_ASSIGNED', verification_assignments: [{ due_at: inHours(-5) }] });
    expect(screen.getByText(/^Terlambat [\d jamenitHK]+ kerja$/)).toBeInTheDocument();
  });

  it('menulis keterlambatan panjang dalam jam kerja', () => {
    card({ verification_assignments: [{ due_at: inHours(-(14 * 24 + 9)) }] });
    // 14 hari kalender >= 9 hari kerja = 67 jam 30 menit kerja ke atas
    expect(screen.getByText(/^Terlambat \d+ HK .*kerja/)).toBeInTheDocument();
  });

  it('menjeda SLA saat menunggu perbaikan penerbit', () => {
    card({ status: 'REVISION_REQUIRED', verification_assignments: [{ due_at: inHours(-5) }] });
    expect(screen.getByText(/Jeda SLA/)).toBeInTheDocument();
  });

  it('memakai estimasi 2 HK selama verifikator belum ditugaskan', () => {
    card({ status: 'READY_FOR_VERIFICATION' });
    expect(screen.queryByText('SLA Verifikasi')).not.toBeInTheDocument();
    expect(screen.getByText(/Verifikasi: maks. 2 HK/)).toBeInTheDocument();
  });
});

const steps = (current) => ['SUBMITTED', 'PARAF', 'APPROVED', 'SENT', 'PAYMENT', 'HANDOVER'].map((key, i, all) => ({
  key,
  label: {
    SUBMITTED: 'Diajukan Verifikator', PARAF: 'Paraf Pemaraf', APPROVED: 'Disahkan Kepala LPMQ',
    SENT: 'Dikirim ke Penerbit', PAYMENT: 'Pembayaran PNBP', HANDOVER: 'Serah Terima ke Distributor',
  }[key],
  state: i < all.indexOf(current) ? 'DONE' : key === current ? 'CURRENT' : 'PENDING',
}));

describe('PublisherRegistrationCard SLA verifikasi dari server (terkunci saat TTD Kepala LPMQ)', () => {
  it('menampilkan Tepat Waktu yang terkunci beserta progres sampai Serah Terima ke Distributor', () => {
    card({
      status: 'WAITING_DISTRIBUTOR_RECEIPT',
      verification_sla: {
        status: 'ON_TIME', status_label: 'Tepat Waktu', locked: true, cutoff_at: '2026-11-17T08:00:00Z',
        working_days_used: 2, target_working_days: 2, due_at: '2026-11-17T16:59:59Z',
        summary: 'Selesai dalam 2/2 hari kerja (Tepat Waktu).',
        progress: { steps: steps('HANDOVER'), current_step: 'HANDOVER', current_label: 'Menunggu konfirmasi distributor' },
      },
    });
    expect(screen.getByTestId('verification-sla-badge')).toHaveTextContent('Tepat Waktu');
    expect(screen.getByText('Selesai dalam 2/2 hari kerja (Tepat Waktu).')).toBeInTheDocument();
    expect(screen.getByText(/Terkunci saat disahkan Kepala LPMQ/)).toBeInTheDocument();
    expect(screen.getByText('Menunggu konfirmasi distributor')).toBeInTheDocument();
    expect(screen.getByText('Serah Terima ke Distributor')).toBeInTheDocument();
    expect(screen.getByText('Pembayaran PNBP')).toBeInTheDocument();
  });

  it('menampilkan Mendekati Batas Waktu saat verifikasi masih berjalan', () => {
    card({
      verification_sla: {
        status: 'NEAR_DUE', status_label: 'Mendekati Batas Waktu', locked: false, due_at: inHours(10),
        working_days_used: 2, target_working_days: 2, summary: 'Berjalan 2/2 hari kerja.',
        progress: { steps: steps('SUBMITTED'), current_label: 'Menunggu pemeriksaan verifikator' },
      },
    });
    expect(screen.getByTestId('verification-sla-badge')).toHaveTextContent('Mendekati Batas Waktu');
    expect(screen.getByText(/Hitungan berhenti saat disahkan Kepala LPMQ/)).toBeInTheDocument();
  });

  it('menampilkan Terlambat beserta jumlah hari kerja keterlambatan', () => {
    card({
      status: 'AWAITING_PAYMENT',
      verification_sla: {
        status: 'OVERDUE', status_label: 'Terlambat', locked: true, cutoff_at: '2026-11-20T04:00:00Z',
        working_days_used: 5, target_working_days: 2, days_late: 3,
        summary: 'Selesai dalam 5/2 hari kerja, terlambat 3 hari kerja.',
        progress: { steps: steps('PAYMENT'), current_label: 'Menunggu pembayaran PNBP' },
      },
    });
    expect(screen.getByTestId('verification-sla-badge')).toHaveTextContent('Terlambat');
    expect(screen.getByText(/terlambat 3 hari kerja/)).toBeInTheDocument();
    expect(screen.getByText('Menunggu pembayaran PNBP')).toBeInTheDocument();
  });
});

describe('PublisherRegistrationCard pelacak 4 tahap', () => {
  const tahap = () => screen.getAllByRole('listitem').map((li) => li.textContent);

  it('menampilkan empat tahap dengan STT sebagai tahap ke-4', () => {
    card({ status: 'TASHIH_IN_PROGRESS' });
    expect(tahap()).toEqual([
      '1. Permohonan TerdaftarTerdaftar',
      '2. Verifikasi FisikLolos',
      '3. Proses Pentashihan NaskahSidang Tashih',
      '4. STTBelum Aktif',
    ]);
  });

  it('tahap ke-3 menjadi Pengembalian Naskah saat naskah dikembalikan dari sidang', () => {
    card({ status: 'REVISION_REQUIRED', revision_source: 'TASHIH_REVISION' });
    expect(screen.getByText('3. Pengembalian Naskah')).toBeInTheDocument();
    expect(screen.getByText('Perlu Perbaikan')).toBeInTheDocument();
    // Verifikasi fisik sudah lolos; revisi ini berasal dari sidang tashih.
    expect(screen.getByText('Lolos')).toBeInTheDocument();
    expect(screen.queryByText('Perlu Revisi')).toBeNull();
  });

  it('revisi berkas verifikasi tetap di tahap ke-2', () => {
    card({ status: 'REVISION_REQUIRED' });
    expect(screen.getByText('Perlu Revisi')).toBeInTheDocument();
    expect(screen.getByText('3. Proses Pentashihan Naskah')).toBeInTheDocument();
  });

  it('menampilkan penolakan verifikasi sebagai status terminal dan mengarahkan ke permohonan baru', () => {
    card({ status: 'REJECTED' });
    expect(screen.getByText('Naskah Ditolak')).toBeInTheDocument();
    expect(screen.getByText('Ditolak')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ajukan Permohonan Baru' })).toHaveAttribute('href', '/publisher/new-registration');
  });

  it('pembayaran PNBP berada di tahap pentashihan', () => {
    card({ status: 'AWAITING_PAYMENT' });
    expect(tahap()[2]).toBe('3. Proses Pentashihan NaskahMenunggu Bayar');
  });

  it('STT aktif saat siap terbit, pentashihan selesai', () => {
    card({ status: 'READY_FOR_STT' });
    expect(tahap()[2]).toBe('3. Proses Pentashihan NaskahSelesai');
    expect(tahap()[3]).toBe('4. STTPenerbitan STT');
  });
});

describe('PublisherRegistrationCard SLA pentashihan', () => {
  const sla = {
    stage: 'INITIAL', sla_status: 'ON_TIME', started_at: '2026-12-16T05:21:00Z', completed_at: null,
    target_minutes: 37 * 450, used_minutes: 120, sla_due_at: '2027-02-12T09:00:00Z', holidays: [], workdays: [],
  };

  it('menampilkan SLA pentashihan setelah naskah diterima distributor', () => {
    card({ status: 'WAITING_DISTRIBUTION', sla });
    expect(screen.getByRole('region', { name: 'SLA Pentashihan' })).toBeInTheDocument();
    expect(screen.getByText(/SLA Pentashihan · Naskah Awal/)).toBeInTheDocument();
    expect(screen.getByText('Target 37 HK · Berjalan 2 jam')).toBeInTheDocument();
    expect(screen.getByTestId('pentashihan-sla-badge')).toHaveTextContent(/Tepat Waktu/);
  });

  it('dijeda saat naskah perbaikan di tangan penerbit', () => {
    card({ status: 'REVISION_REQUIRED', revision_source: 'TASHIH_REVISION', sla: { ...sla, sla_status: 'PAUSED' } });
    expect(screen.getByTestId('pentashihan-sla-badge')).toHaveTextContent('Jeda');
  });

  it('tidak tampil saat masih verifikasi', () => {
    card({ status: 'IN_VERIFICATION', sla });
    expect(screen.queryByRole('region', { name: 'SLA Pentashihan' })).not.toBeInTheDocument();
  });
});
