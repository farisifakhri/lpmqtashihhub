import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { VerificationCalculatorTab } from './VerificationCalculatorTab';
import { verificationApi } from '@/api/verification.api';

describe('B-01 Sesi 3: Verifier Workbench Calculator Tab (U-14)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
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

    // Toggle Tajwid (1 unit = Rp 500.000, +7 HK)
    const tajwidCheckbox = screen.getByRole('checkbox', { name: 'Tajwid Warna / Kode Tajwid' });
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

  it('Skenario 1: Naskah dengan 1 ukuran & oplah menghitung 1x tarif dasar (1 Tanda Tashih)', () => {
    const regOneVariant = {
      id: 'reg-one',
      title: 'Mushaf 1 Ukuran',
      registration_type: 'NEW',
      manuscripts: [
        {
          id: 'ms-1',
          title: 'Mushaf 30 Juz Perkata',
          items: [{ item: { code: 'JUZ30' } }, { item: { code: 'PERKATA' } }],
          variants: [{ ukuran: '30 x 20', oplah: 500 }],
        },
      ],
    };

    render(<VerificationCalculatorTab registration={regOneVariant} />);

    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/2\.000\.000/);
    expect(screen.getByTestId('summary-tanda-tashih-label')).toHaveTextContent(
      '1 Tanda Tashih (per ukuran naskah)'
    );
    expect(screen.getByTestId('registered-variants-totals')).toHaveTextContent(
      '1 Ukuran • Total Oplah: 500 eks'
    );
    expect(screen.getByText(/1\. 30 x 20 cm/i)).toBeInTheDocument();
    expect(screen.getByText('500 eks')).toBeInTheDocument();
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('45');
  });

  it('Skenario 2: Naskah dengan 3 ukuran & oplah menghitung 3x tarif dasar (3 Tanda Tashih), SLA tidak dikalikan, termasuk pada mode Perpanjangan', () => {
    const regThreeVariants = {
      id: 'reg-three',
      title: 'Mushaf 3 Ukuran',
      registration_type: 'NEW',
      manuscripts: [
        {
          id: 'ms-3',
          title: 'Mushaf 30 Juz Perkata',
          items: [{ item: { code: 'JUZ30' } }, { item: { code: 'PERKATA' } }],
          variants: [
            { ukuran: '30 x 20', oplah: 500 },
            { ukuran: '30 x 25', oplah: 200 },
            { ukuran: '40 x 15', oplah: 300 },
          ],
        },
      ],
    };

    render(<VerificationCalculatorTab registration={regThreeVariants} />);

    // Tarif: Rp 2.000.000 x 3 = Rp 6.000.000
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/6\.000\.000/);
    expect(screen.getByTestId('summary-tanda-tashih-label')).toHaveTextContent(
      '3 Tanda Tashih (per ukuran naskah)'
    );
    expect(screen.getByTestId('summary-fee-multiplier-detail')).toHaveTextContent(
      /3 ukuran × Rp\s*2\.000\.000/i
    );
    expect(screen.getByTestId('registered-variants-totals')).toHaveTextContent(
      '3 Ukuran • Total Oplah: 1.000 eks'
    );
    expect(screen.getByText(/1\. 30 x 20 cm/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. 30 x 25 cm/i)).toBeInTheDocument();
    expect(screen.getByText(/3\. 40 x 15 cm/i)).toBeInTheDocument();

    // SLA tidak dikalikan 3 (tetap 45 HK perdana, 22 HK revisi, 12 HK dumi)
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('45');
    expect(screen.getByTestId('summary-sla-revision')).toHaveTextContent('22');
    expect(screen.getByTestId('summary-sla-dummy')).toHaveTextContent('12');

    // Mode Perpanjangan / Tambah Oplah: tarif tetap 3x (Rp 6.000.000), Kartu SLA Perdana tetap 45 HK,
    // Acuan Aktif berpindah ke Kartu SLA Dumi / Perpanjangan (12 HK), dan footer memakai 12 Hari Kerja
    fireEvent.click(screen.getByRole('button', { name: 'Perpanjangan / Tambah Oplah' }));
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/6\.000\.000/);
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('45');
    expect(screen.getByTestId('summary-sla-dummy')).toHaveTextContent('12');
    expect(screen.getByTestId('active-sla-badge-dummy')).toHaveTextContent('Acuan Aktif');
    expect(screen.queryByTestId('active-sla-badge-initial')).not.toBeInTheDocument();
    expect(screen.getByText(/Estimasi SLA Layanan:/i).closest('div')).toHaveTextContent('12 Hari Kerja');
  });

  it('Skenario 3: Tombol Muat Data Pengajuan dan Terapkan ke Pengajuan menyinkronkan ukuran & oplah serta hasil perkalian tarif', async () => {
    const regWithMetaSizes = {
      id: 'reg-sync',
      title: 'Mushaf Sinkronisasi Ukuran',
      registration_type: 'NEW',
      foreign_metadata: {
        sizes: [
          { ukuran: '30 x 20', oplah: 500 },
          { ukuran: '30 x 25', oplah: 200 },
          { ukuran: '40 x 15', oplah: 300 },
        ],
      },
      manuscripts: [
        {
          id: 'ms-sync-1',
          title: 'Mushaf 30 Juz Perkata',
          items: [{ item: { code: 'JUZ30' } }, { item: { code: 'PERKATA' } }],
          variants: [],
        },
      ],
    };

    const savedSnapshot = {
      total_fee: 6000000,
      base_fee: 6000000,
      total_variant_count: 3,
      sla_initial_days: 45,
      source: 'VERIFIKATOR_CALCULATION',
    };
    const saveSpy = vi
      .spyOn(verificationApi, 'saveFeeCalculation')
      .mockResolvedValue({ data: { fee_sla_snapshot: savedSnapshot } });
    const onFeeSaved = vi.fn();

    render(
      <VerificationCalculatorTab
        registration={regWithMetaSizes}
        assignmentId="assign-sync"
        onFeeSaved={onFeeSaved}
      />
    );

    // Awalnya terbaca 3 ukuran dari foreign_metadata.sizes -> Rp 6.000.000 & kolom Volume = 3
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/6\.000\.000/);
    const breakdownHeaders = screen.getAllByRole('columnheader').map((th) => th.textContent?.trim());
    expect(breakdownHeaders).toEqual([
      'No',
      'Naskah / Ukuran',
      'Item Dasar',
      'Item Tambahan',
      'Tarif PNBP',
      'Volume',
      'SLA Awal',
    ]);
    expect(screen.getByTestId('pnbp-breakdown-volume-0')).toHaveTextContent('3');

    // Verifikator mensimulasikan perubahan jumlah ukuran secara manual menjadi 5 -> Rp 10.000.000 & Volume = 5
    const countInput = screen.getByLabelText('Jumlah ukuran naskah 1');
    fireEvent.change(countInput, { target: { value: '5' } });
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/10\.000\.000/);
    expect(screen.getByTestId('pnbp-breakdown-volume-0')).toHaveTextContent('5');

    // Klik "Muat Data Pengajuan" -> kembali ke 3 ukuran, Rp 6.000.000, dan kolom Volume = 3
    fireEvent.click(screen.getByRole('button', { name: /Muat Data Pengajuan/i }));
    expect(countInput).toHaveValue(3);
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/6\.000\.000/);
    expect(screen.getByTestId('pnbp-breakdown-volume-0')).toHaveTextContent('3');

    // Klik "Terapkan ke Pengajuan" -> memanggil API dengan 3 variants & variant_count: 3
    fireEvent.click(screen.getByRole('button', { name: /Terapkan ke Pengajuan/i }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(saveSpy).toHaveBeenCalledWith('assign-sync', {
      is_extension: false,
      manuscripts: [
        {
          id: 'ms-sync-1',
          title: 'Mushaf 30 Juz Perkata',
          dasar: 'JUZ30',
          tambahan: ['PERKATA'],
          variants: [
            { ukuran: '30 x 20', oplah: 500 },
            { ukuran: '30 x 25', oplah: 200 },
            { ukuran: '40 x 15', oplah: 300 },
          ],
          variant_count: 3,
        },
      ],
    });
    expect(onFeeSaved).toHaveBeenCalledWith(savedSnapshot, null);
  });

  it('Skenario 4: Kartu ringkasan atas dan footer tabel PnbpBreakdown menampilkan nilai SLA konsisten untuk Perdana (60 HK) dan Perpanjangan (16 HK)', () => {
    const regAvTafsir = {
      id: 'reg-sla-sync',
      title: 'Mushaf Audio Visual + Tafsir',
      registration_type: 'NEW',
      manuscripts: [
        {
          id: 'ms-av-sla',
          title: 'Mushaf AV + Tafsir',
          items: [{ item: { code: 'AV' } }, { item: { code: 'TAFSIR' } }],
          variants: [
            { ukuran: '30 x 20', oplah: 500 },
            { ukuran: '30 x 25', oplah: 200 },
            { ukuran: '40 x 15', oplah: 300 },
          ],
        },
      ],
    };

    render(<VerificationCalculatorTab registration={regAvTafsir} />);

    // Mode Perdana: AV (30 HK) + TAFSIR (30 HK) = 60 HK di kartu atas (Acuan Aktif) maupun footer PnbpBreakdown
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/6\.000\.000/);
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('60');
    expect(screen.getByTestId('active-sla-badge-initial')).toHaveTextContent('Acuan Aktif');
    expect(screen.getByText(/Estimasi SLA Layanan:/i).closest('div')).toHaveTextContent('60 Hari Kerja');

    // Mode Perpanjangan / Tambah Oplah: Kartu SLA Perdana tetap 60 HK, Kartu Dumi / Perpanjangan 16 HK menjadi Acuan Aktif & footer 16 Hari Kerja
    fireEvent.click(screen.getByRole('button', { name: 'Perpanjangan / Tambah Oplah' }));
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/6\.000\.000/);
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('60');
    expect(screen.getByTestId('summary-sla-dummy')).toHaveTextContent('16');
    expect(screen.getByTestId('active-sla-badge-dummy')).toHaveTextContent('Acuan Aktif');
    expect(screen.getByText(/Estimasi SLA Layanan:/i).closest('div')).toHaveTextContent('16 Hari Kerja');
  });

  it('Skenario 5: Mode Perpanjangan JUZ30 + TAFSIR menjaga SLA Perdana 45 HK, menandai Dumi 12 HK Acuan Aktif, dan menyimpan 12 HK saat Terapkan ke Pengajuan', async () => {
    const regJuzTafsir = {
      id: 'reg-ext-45-12',
      title: 'Mushaf 30 Juz Tafsir 2 Ukuran',
      registration_type: 'NEW',
      manuscripts: [
        {
          id: 'ms-ext-1',
          title: 'Mushaf 30 Juz + Tafsir',
          items: [{ item: { code: 'JUZ30' } }, { item: { code: 'TAFSIR' } }],
          variants: [
            { ukuran: '30 x 20', oplah: 500 },
            { ukuran: '30 x 25', oplah: 300 },
          ],
        },
      ],
    };

    const saveSpy = vi.spyOn(verificationApi, 'saveFeeCalculation').mockResolvedValue({
      data: {
        fee_sla_snapshot: {
          total_fee: 4000000,
          base_fee: 4000000,
          sla_initial_days: 12,
          sla_initial_pure: 45,
          sla_revision_days: 22,
          sla_dummy_days: 12,
          is_extension: true,
          source: 'VERIFIKATOR_CALCULATION',
        },
      },
    });
    const onFeeSaved = vi.fn();

    render(
      <VerificationCalculatorTab
        registration={regJuzTafsir}
        assignmentId="assign-ext-1"
        onFeeSaved={onFeeSaved}
      />
    );

    // Awal (Perdana): 45 / 22 / 12 HK, badge Acuan Aktif di Kartu SLA Perdana
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('45');
    expect(screen.getByTestId('summary-sla-revision')).toHaveTextContent('22');
    expect(screen.getByTestId('summary-sla-dummy')).toHaveTextContent('12');
    expect(screen.getByTestId('active-sla-badge-initial')).toHaveTextContent('Acuan Aktif');
    expect(screen.getByRole('columnheader', { name: 'SLA Awal' })).toBeInTheDocument();

    // Pindah ke tab Perpanjangan / Tambah Oplah
    fireEvent.click(screen.getByRole('button', { name: 'Perpanjangan / Tambah Oplah' }));

    // Kartu SLA Perdana TETAP 45 HK, SLA Revisi 22 HK, SLA Dumi / Perpanjangan 12 HK dengan badge Acuan Aktif
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('45');
    expect(screen.getByTestId('summary-sla-revision')).toHaveTextContent('22');
    expect(screen.getByTestId('summary-sla-dummy')).toHaveTextContent('12');
    expect(screen.getByTestId('active-sla-badge-dummy')).toHaveTextContent('Acuan Aktif');
    expect(screen.queryByTestId('active-sla-badge-initial')).not.toBeInTheDocument();

    // Tabel PnbpBreakdown menyesuaikan header ke SLA Perpanjangan & footer 12 Hari Kerja
    expect(screen.getByRole('columnheader', { name: 'SLA Perpanjangan' })).toBeInTheDocument();
    expect(screen.getByText(/Estimasi SLA Layanan:/i).closest('div')).toHaveTextContent('12 Hari Kerja');

    // Klik Terapkan ke Pengajuan -> mengirim is_extension: true & meneruskan snapshot 12 HK
    fireEvent.click(screen.getByRole('button', { name: /Terapkan ke Pengajuan/i }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(saveSpy).toHaveBeenCalledWith(
      'assign-ext-1',
      expect.objectContaining({ is_extension: true })
    );
    expect(onFeeSaved).toHaveBeenCalledWith(
      expect.objectContaining({
        sla_initial_days: 12,
        sla_initial_pure: 45,
        is_extension: true,
      }),
      null
    );
  });
});
