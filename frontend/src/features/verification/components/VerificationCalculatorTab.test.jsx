import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { VerificationCalculatorTab } from './VerificationCalculatorTab';
import { verificationApi } from '@/api/verification.api';

vi.mock('@/api/verification.api', () => ({ verificationApi: { saveFeeCalculation: vi.fn() } }));

beforeEach(() => { verificationApi.saveFeeCalculation.mockReset(); });

describe('B-01 Sesi 3: Verifier Workbench Calculator Tab (U-14)', () => {
  it('B-01 CALC-1: Menghitung T1 - 30 Juz murni = Rp 1.000.000, 15 HK', () => {
    render(<VerificationCalculatorTab />);

    // Default adalah 30 Juz
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/1\.000\.000/);
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('15'); // SLA Perdana 15 HK
    expect(screen.getByTestId('summary-sla-revision')).toHaveTextContent('7');  // SLA Revisi 7 HK
    expect(screen.getByTestId('summary-sla-dummy')).toHaveTextContent('3');     // SLA Dumi 3 HK
  });

  it('B-01 CALC-2: Menghitung T4 - 30 Juz + Perkata + Transliterasi + Tajwid = Rp 3.000.000, 59 HK', () => {
    render(<VerificationCalculatorTab />);

    // Toggle Perkata (2 unit = Rp 1.000.000, +30 HK)
    const perkataCheckbox = screen.getByRole('checkbox', { name: 'Terjemah/Transliterasi Perkata' });
    fireEvent.click(perkataCheckbox);

    // Toggle Transliterasi (1 unit = Rp 500.000, +7 HK)
    const transliterasiCheckbox = screen.getByRole('checkbox', { name: 'Transliterasi' });
    fireEvent.click(transliterasiCheckbox);

    // Toggle Tajwid Warna (1 unit = Rp 500.000, +7 HK)
    const tajwidCheckbox = screen.getByRole('checkbox', { name: 'Tajwid Warna' });
    fireEvent.click(tajwidCheckbox);

    // Total Fee: 1jt + 1jt + 500k + 500k = Rp 3.000.000
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/3\.000\.000/);
    // SLA Perdana: 15 + 30 + 7 + 7 = 59 HK
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('59');
    // SLA Revisi: 7 + 15 + 5 + 5 = 32 HK
    expect(screen.getByTestId('summary-sla-revision')).toHaveTextContent('32');
    // SLA Dumi: 3 + 9 + 4 + 4 = 20 HK
    expect(screen.getByTestId('summary-sla-dummy')).toHaveTextContent('20');
  });

  it('B-01 CALC-3: Menghitung T5 - Absorpsi Terjemah oleh Perkata/Tafsir (Terjemah Rp 0 & 0 HK)', () => {
    render(<VerificationCalculatorTab />);

    // Pilih Terjemah
    const terjemahCheckbox = screen.getByRole('checkbox', { name: 'Terjemah' });
    fireEvent.click(terjemahCheckbox);

    // Pilih Perkata -> Terjemah harus diserap
    const perkataCheckbox = screen.getByRole('checkbox', { name: 'Terjemah/Transliterasi Perkata' });
    fireEvent.click(perkataCheckbox);

    // Total tetap Rp 2.000.000 (Terjemah tidak ditagih ganda)
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/2\.000\.000/);
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('45'); // 15 + 30 = 45 HK

    // Muncul indikator absorpsi
    expect(
      screen.getByText(/Terjemah diserap \(Rp 0 & 0 HK\) oleh Perkata\/Tafsir/i)
    ).toBeInTheDocument();
  });

  it('B-01 CALC-4: Menghitung T6 & T5 Plafon - SLA perdana dibatasi maksimal 60 HK', () => {
    render(<VerificationCalculatorTab />);

    // 30 Juz (15) + Tafsir (30) + Perkata (30) -> Raw SLA = 75 HK -> Dicap 60 HK
    const tafsirCheckbox = screen.getByRole('checkbox', { name: 'Tafsir' });
    fireEvent.click(tafsirCheckbox);

    const perkataCheckbox = screen.getByRole('checkbox', { name: 'Terjemah/Transliterasi Perkata' });
    fireEvent.click(perkataCheckbox);

    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('60');
    expect(screen.getByText('(Maksimal 60 HK per aturan)')).toBeInTheDocument();

    // SLA Revisi tidak dicap (7 + 15 + 15 = 37 HK)
    expect(screen.getByTestId('summary-sla-revision')).toHaveTextContent('37');
  });

  it('B-01 CALC-5: Multi-naskah simulasi menjumlahkan tarif dan mengambil SLA terpanjang', () => {
    render(<VerificationCalculatorTab />);

    // Naskah 1: 30 Juz = Rp 1.000.000, 15 HK
    // Tambah naskah 2
    const addBtn = screen.getByRole('button', { name: /Tambah Naskah/i });
    fireEvent.click(addBtn);

    // Ubah naskah 2 jadi Yasin (Rp 500.000, 5 HK)
    const yasinButtons = screen.getAllByRole('button', { name: 'Surah Yasin dan Bacaan Tahlil' });
    fireEvent.click(yasinButtons[1]); // Klik tombol Yasin pada naskah ke-2

    // Total Tarif Pengajuan = 1.000.000 + 500.000 = Rp 1.500.000
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/1\.500\.000/);

    // SLA Pengajuan memakai naskah terpanjang = max(15, 5) = 15 HK
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('15');
  });

  it('B-21 CALC-6: Menampilkan label {n} Tanda Tashih (per ukuran naskah)', () => {
    render(<VerificationCalculatorTab />);
    expect(screen.getByText('1 Tanda Tashih (per ukuran naskah)')).toBeInTheDocument();

    const addBtn = screen.getByRole('button', { name: /Tambah Naskah/i });
    fireEvent.click(addBtn);
    expect(screen.getByText('2 Tanda Tashih (per ukuran naskah)')).toBeInTheDocument();
  });

  it('B-22 CALC-7: Menampilkan tombol simpan kalkulasi dan status terkunci jika tagihan sudah terbit', () => {
    const lockedRegistration = {
      payment_records: [{ id: 'p1', status: 'UNPAID', amount: 1000000 }],
    };

    render(
      <VerificationCalculatorTab
        registration={lockedRegistration}
        assignmentId="assign-123"
      />
    );

    // Tombol simpan dinonaktifkan karena terkunci
    const saveButton = screen.getByRole('button', { name: /Terapkan ke Pengajuan/i });
    expect(saveButton).toBeDisabled();
    expect(
      screen.getByText(/Kalkulasi tarif terkunci karena tagihan PNBP resmi telah diterbitkan/i)
    ).toBeInTheDocument();
  });

  it('memuat multi-naskah dari fee_sla_snapshot.manuscripts (detail verifikasi tidak menyertakan registration.manuscripts)', () => {
    const it_ = (code, role) => ({ code, role });
    const registration = {
      title: 'Mushaf Uji Multi',
      fee_sla_snapshot: {
        items: [], // snapshot asli: items dikosongkan bila lebih dari 1 naskah
        manuscripts: [
          { seq_number: 1, title: 'Naskah A', items: [it_('JUZ30', 'DASAR'), it_('PERKATA', 'TAMBAHAN'), it_('TERJEMAH', 'TAMBAHAN')] },
          { seq_number: 2, title: 'Naskah B', items: [it_('AMMA', 'DASAR'), it_('TRANSLITERASI', 'TAMBAHAN')] },
          { seq_number: 3, title: 'Naskah C', items: [it_('YASIN', 'DASAR')] },
        ],
      },
    };
    render(<VerificationCalculatorTab registration={registration} />);
    // 2.000.000 + 1.000.000 + 500.000; SLA = naskah terpanjang (45 HK)
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/3\.500\.000/);
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('45');
    expect(screen.getByDisplayValue('Naskah C')).toBeInTheDocument();
  });

  it('Tajwid Warna dan Kode Tajwid dipisah: masing-masing Rp 500.000 & +7 HK; item gabungan lama tersembunyi', () => {
    render(<VerificationCalculatorTab />);
    expect(screen.queryByRole('checkbox', { name: 'Tajwid Warna / Kode Tajwid' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tajwid Warna' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Kode Tajwid' }));
    // 1.000.000 + 500.000 + 500.000; SLA 15 + 7 + 7
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/2\.000\.000/);
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('29');
  });

  it('item gabungan lama (TAJWID) tetap tampil & terhitung bila sudah dipilih pada data lama', () => {
    const registration = { fee_sla_snapshot: { items: [{ code: 'JUZ30', role: 'DASAR' }, { code: 'TAJWID', role: 'TAMBAHAN' }] } };
    render(<VerificationCalculatorTab registration={registration} />);
    expect(screen.getByRole('checkbox', { name: 'Tajwid Warna / Kode Tajwid' })).toBeChecked();
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/1\.500\.000/);
  });

  it('memuat hasil simpanan verifikator (bukan item asli penerbit) dan mode perpanjangan tersimpan', () => {
    const registration = {
      registration_type: 'NEW',
      manuscripts: [{ id: 'm1', title: 'Asli Penerbit', items: [{ item: { code: 'JUZ30' } }] }],
      fee_sla_snapshot: {
        source: 'VERIFIKATOR_CALCULATION',
        is_extension: true,
        total_fee: 1500000,
        manuscripts: [{ title: 'Disimpan Verifikator', items: [{ code: 'JUZ30' }, { code: 'TERJEMAH' }] }],
      },
    };
    render(<VerificationCalculatorTab registration={registration} />);
    expect(screen.getByDisplayValue('Disimpan Verifikator')).toBeInTheDocument();
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/1\.500\.000/);
    // SLA perpanjangan memakai SLA dumi: 3 + 4
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('7');
  });

  it('menyimpan otomatis perubahan kalkulator sehingga billing tersimpan ikut berubah', async () => {
    vi.useFakeTimers();
    try {
      verificationApi.saveFeeCalculation.mockResolvedValueOnce({ data: { fee_sla_snapshot: { total_fee: 1500000 } } });
      const onUnsavedChange = vi.fn();
      const onFeeSaved = vi.fn();
      const registration = { fee_sla_snapshot: { total_fee: 1000000, sla_initial_days: 15, items: [{ code: 'JUZ30', role: 'DASAR' }] } };
      render(<VerificationCalculatorTab registration={registration} assignmentId="a1" onUnsavedChange={onUnsavedChange} onFeeSaved={onFeeSaved} />);
      expect(onUnsavedChange).toHaveBeenLastCalledWith(false);

      fireEvent.click(screen.getByRole('checkbox', { name: 'Kode Tajwid' }));
      expect(onUnsavedChange).toHaveBeenLastCalledWith(true);
      // Selama menunggu simpan otomatis, peringatan belum perlu muncul
      expect(screen.queryByText(/Kalkulasi belum disimpan/)).not.toBeInTheDocument();

      await act(async () => { await vi.advanceTimersByTimeAsync(700); });
      expect(verificationApi.saveFeeCalculation).toHaveBeenCalledTimes(1);
      expect(verificationApi.saveFeeCalculation.mock.calls[0][1].manuscripts[0].tambahan).toEqual(['TAJWID_KODE']);
      expect(onFeeSaved).toHaveBeenCalledWith({ total_fee: 1500000 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('bila simpan otomatis gagal, tidak mencoba ulang terus dan peringatan ditampilkan', async () => {
    vi.useFakeTimers();
    try {
      verificationApi.saveFeeCalculation.mockRejectedValue(new Error('Kalkulasi tarif telah terkunci.'));
      const registration = { fee_sla_snapshot: { total_fee: 1000000, sla_initial_days: 15, items: [{ code: 'JUZ30', role: 'DASAR' }] } };
      render(<VerificationCalculatorTab registration={registration} assignmentId="a1" />);

      fireEvent.click(screen.getByRole('checkbox', { name: 'Qiraat' }));
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(verificationApi.saveFeeCalculation).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Kalkulasi tarif telah terkunci.')).toBeInTheDocument();
      expect(screen.getByText(/Kalkulasi belum disimpan/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
