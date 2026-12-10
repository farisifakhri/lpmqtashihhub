import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { VerificationCalculatorTab } from './VerificationCalculatorTab';
import { verificationApi } from '@/api/verification.api';
import { masterApi } from '@/api/master.api';
import { ITEM_DASAR_MAP, ITEM_TAMBAHAN_MAP } from '@/lib/item-calculator';

vi.mock('@/api/verification.api', () => ({ verificationApi: { saveFeeCalculation: vi.fn() } }));
vi.mock('@/api/master.api', () => ({ masterApi: { getJenisNaskahItems: vi.fn() } }));

// Data Induk seperti di server: tabel bawaan + media "Cetak" & "Audio" yang hanya ada di Data Induk.
const masterRecord = (item, extra = {}) => ({
  id: `id-${item.code}`,
  code: item.code,
  name: item.name,
  group_number: item.group_number,
  role: item.role,
  status: 'ACTIVE',
  fee_per_unit: item.fee,
  unit_fee_rate: 1,
  duration_initial: item.sla_initial ?? item.delta_initial,
  duration_revision: item.sla_revision ?? item.delta_revision,
  duration_dummy: item.sla_dummy ?? item.delta_dummy,
  covers_item_code: item.covers_item_code ?? null,
  ...extra,
});
const MASTER_ITEMS = [
  ...Object.values(ITEM_DASAR_MAP).map((item) => masterRecord(item)),
  masterRecord({ code: 'CETAK', name: 'Cetak', group_number: 2, role: 'DASAR', fee: 0, sla_initial: 1, sla_revision: 0, sla_dummy: 0 }, { service_kind: 'CETAK' }),
  masterRecord({ code: 'AUDIO', name: 'Audio', group_number: 2, role: 'DASAR', fee: 0, sla_initial: 1, sla_revision: 0, sla_dummy: 0 }, { service_kind: 'AUDIO_VISUAL' }),
  ...Object.values(ITEM_TAMBAHAN_MAP).filter((item) => !item.legacy).map((item) => masterRecord(item)),
];
const ADMIN_ITEMS = [
  { id: 'id-SAKU', code: 'MUSHAF_SAKU', name: 'Mushaf Saku', group_number: 1, role: 'DASAR', status: 'ACTIVE', fee_per_unit: 750000, unit_fee_rate: 1, duration_initial: 10, duration_revision: 5, duration_dummy: 2 },
  { id: 'id-ASB', code: 'ASBABUN_NUZUL', name: 'Asbabun Nuzul', group_number: 3, role: 'TAMBAHAN', status: 'ACTIVE', fee_per_unit: 400000, unit_fee_rate: 1, duration_initial: 6, duration_revision: 3, duration_dummy: 2 },
];
const pressed = (name, index = 0) => screen.getAllByRole('button', { name })[index].getAttribute('aria-pressed');

describe('B-01 Sesi 3: Verifier Workbench Calculator Tab (U-14)', () => {
  beforeEach(() => {
    verificationApi.saveFeeCalculation.mockReset();
    masterApi.getJenisNaskahItems.mockReset();
    masterApi.getJenisNaskahItems.mockResolvedValue({ data: [] });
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
    const yasinChoices = screen.getAllByRole('button', { name: 'Surah Yasin dan Bacaan Tahlil' });
    fireEvent.click(yasinChoices[1]); // Pilih Yasin pada naskah ke-2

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
    const saveSpy = verificationApi.saveFeeCalculation.mockResolvedValue({
      data: { fee_sla_snapshot: savedSnapshot },
    });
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
          media: null,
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
    expect(onFeeSaved).toHaveBeenCalledWith(savedSnapshot);
  });

  it('Skenario 4: Kartu ringkasan atas dan footer tabel PnbpBreakdown menampilkan nilai SLA konsisten untuk Perdana (45 HK) dan Perpanjangan (12 HK)', () => {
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

    // Mode Perdana: AV media tanpa SLA -> dasar JUZ30 (15 HK) + TAFSIR (30 HK) = 45 HK
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/6\.000\.000/);
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('45');
    expect(screen.getByTestId('active-sla-badge-initial')).toHaveTextContent('Acuan Aktif');
    expect(screen.getByText(/Estimasi SLA Layanan:/i).closest('div')).toHaveTextContent('45 Hari Kerja');

    // Mode Perpanjangan / Tambah Oplah: Kartu SLA Perdana tetap 60 HK, Kartu Dumi / Perpanjangan 16 HK menjadi Acuan Aktif & footer 16 Hari Kerja
    fireEvent.click(screen.getByRole('button', { name: 'Perpanjangan / Tambah Oplah' }));
    expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/6\.000\.000/);
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('45');
    expect(screen.getByTestId('summary-sla-dummy')).toHaveTextContent('12'); // JUZ30 3 + TAFSIR 9
    expect(screen.getByTestId('active-sla-badge-dummy')).toHaveTextContent('Acuan Aktif');
    expect(screen.getByText(/Estimasi SLA Layanan:/i).closest('div')).toHaveTextContent('12 Hari Kerja');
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

    const saveSpy = verificationApi.saveFeeCalculation.mockResolvedValue({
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
      })
    );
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

  it('menyinkronkan item dasar master pada tiap naskah pendaftar dan membatasi pilihan satu item per naskah', async () => {
    const saveSpy = verificationApi.saveFeeCalculation.mockResolvedValue({
      data: { fee_sla_snapshot: { total_fee: 2000000 } },
    });
    vi.spyOn(masterApi, 'getJenisNaskahItems').mockResolvedValue({
      data: [
        { id: 'item-a', code: 'MUSHAF_CUSTOM_A', name: 'Mushaf Pilihan A', group_number: 1, role: 'DASAR', status: 'ACTIVE', fee_per_unit: 1000000, unit_fee_rate: 1, duration_initial: 15, duration_revision: 7, duration_dummy: 3 },
        { id: 'item-b', code: 'MUSHAF_CUSTOM_B', name: 'Mushaf Pilihan B', group_number: 1, role: 'DASAR', status: 'ACTIVE', fee_per_unit: 500000, unit_fee_rate: 1, duration_initial: 5, duration_revision: 2, duration_dummy: 1 },
        { id: 'item-c', code: 'DIGITAL_CUSTOM', name: 'Naskah Digital', group_number: 2, role: 'DASAR', status: 'ACTIVE', fee_per_unit: 1000000, unit_fee_rate: 1, duration_initial: 15, duration_revision: 7, duration_dummy: 3 },
        { id: 'feature-a', code: 'FEATURE_CUSTOM', name: 'Fitur Pilihan', group_number: 3, role: 'TAMBAHAN', status: 'ACTIVE', fee_per_unit: 500000, unit_fee_rate: 1, duration_initial: 7, duration_revision: 5, duration_dummy: 4 },
      ],
    });
    const registration = {
      id: 'reg-custom-items',
      title: 'Pengajuan Multi Naskah',
      manuscripts: [
        {
          id: 'ms-custom-a',
          title: 'Naskah A',
          items: [
            { role: 'DASAR', item: { code: 'MUSHAF_CUSTOM_A' } },
            { role: 'TAMBAHAN', item: { code: 'FEATURE_CUSTOM' } },
          ],
        },
        {
          id: 'ms-custom-b',
          title: 'Naskah B',
          items: [{ role: 'DASAR', item: { code: 'MUSHAF_CUSTOM_B' } }],
        },
      ],
    };

    render(
      <VerificationCalculatorTab
        registration={registration}
        assignmentId="assignment-custom"
      />
    );

    const manuscriptGroups = screen.getAllByRole('group', {
      name: "1. Mushaf Al-Qur'an dan Bacaan Lainnya",
    });
    await waitFor(() => {
      expect(within(manuscriptGroups[0]).getByRole('button', { name: 'Mushaf Pilihan A' })).toHaveAttribute('aria-pressed', 'true');
      expect(within(manuscriptGroups[1]).getByRole('button', { name: 'Mushaf Pilihan B' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getAllByRole('checkbox', { name: 'Fitur Pilihan' })[0]).toBeChecked();
    });

    expect(manuscriptGroups).toHaveLength(2);
    fireEvent.click(within(manuscriptGroups[0]).getByRole('button', { name: 'Mushaf Pilihan B' }));

    expect(within(manuscriptGroups[0]).getByRole('button', { name: 'Mushaf Pilihan B' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(manuscriptGroups[0]).getByRole('button', { name: 'Mushaf Pilihan A' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(manuscriptGroups[1]).getByRole('button', { name: 'Mushaf Pilihan B' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('button', { name: 'Naskah Digital' })).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: /Terapkan ke Pengajuan/i }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledWith('assignment-custom', {
      is_extension: false,
      manuscripts: [
        {
          id: 'ms-custom-a',
          title: 'Naskah A',
          dasar: 'MUSHAF_CUSTOM_B',
          media: null,
          tambahan: ['FEATURE_CUSTOM'],
          variants: [],
          variant_count: 1,
        },
        {
          id: 'ms-custom-b',
          title: 'Naskah B',
          dasar: 'MUSHAF_CUSTOM_B',
          media: null,
          tambahan: [],
          variants: [],
          variant_count: 1,
        },
      ],
    }));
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
    // Opsi A: Kartu SLA Perdana tetap menampilkan acuan perdana murni (15 + 7 = 22),
    // sedangkan Kartu SLA Dumi / Perpanjangan menjadi Acuan Aktif (3 + 4 = 7 HK) bersama footer tabel
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('22');
    expect(screen.getByTestId('summary-sla-dummy')).toHaveTextContent('7');
    expect(screen.getByTestId('active-sla-badge-dummy')).toHaveTextContent('Acuan Aktif');
    expect(screen.getByText(/Estimasi SLA Layanan:/i).closest('div')).toHaveTextContent('7 Hari Kerja');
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

  describe('media (kelompok 2) dipilih terpisah dari jenis naskah (kelompok 1)', () => {
    it("memilih media tidak menghapus jenis naskah, dan tarif tetap mengikuti Juz 'Amma", () => {
      render(<VerificationCalculatorTab />);
      fireEvent.click(screen.getByRole('button', { name: "Juz 'Amma dan Terjemahnya" }));
      fireEvent.click(screen.getByRole('button', { name: 'Digital' }));

      expect(pressed("Juz 'Amma dan Terjemahnya")).toBe('true');
      expect(pressed('Digital')).toBe('true');
      expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/500\.000/);
      expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('5');

      // Klik lagi untuk membatalkan media; jenis naskah tetap terpilih
      fireEvent.click(screen.getByRole('button', { name: 'Digital' }));
      expect(pressed('Digital')).toBe('false');
      expect(pressed("Juz 'Amma dan Terjemahnya")).toBe('true');
      expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/500\.000/);
    });

    it('media dari Data Induk tampil tanpa tarif/HK, tidak masuk rincian PNBP, dan ikut tersimpan di payload', async () => {
      masterApi.getJenisNaskahItems.mockResolvedValue({ data: MASTER_ITEMS });
      verificationApi.saveFeeCalculation.mockResolvedValue({ data: {} });
      render(<VerificationCalculatorTab assignmentId="a-media" />);

      const cetak = await screen.findByRole('button', { name: 'Cetak' });
      expect(screen.getByRole('group', { name: '3. Media Penerbitan' })).not.toHaveTextContent(/Rp|HK/);
      fireEvent.click(cetak);
      expect(pressed("Al-Qur'an 30 Juz")).toBe('true');
      expect(pressed('Cetak')).toBe('true');
      expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/1\.000\.000/);
      expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('15');
      expect(screen.getByTestId('pnbp-breakdown')).not.toHaveTextContent('Cetak');

      fireEvent.click(screen.getByRole('button', { name: /Terapkan ke Pengajuan/i }));
      await waitFor(() => expect(verificationApi.saveFeeCalculation).toHaveBeenCalled());
      const sent = verificationApi.saveFeeCalculation.mock.calls.at(-1)[1].manuscripts[0];
      expect(sent).toMatchObject({ dasar: 'JUZ30', media: 'CETAK' });
    });

    it('membaca jenis naskah dan media dari item pendaftaran', () => {
      const registration = {
        manuscripts: [{ id: 'm1', title: 'Yasin Digital', items: [{ item: { code: 'DIGITAL' } }, { item: { code: 'YASIN' } }] }],
      };
      render(<VerificationCalculatorTab registration={registration} />);
      expect(pressed('Surah Yasin dan Bacaan Tahlil')).toBe('true');
      expect(pressed('Digital')).toBe('true');
      expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/500\.000/);
    });

    it('memuat media dari hasil simpanan verifikator', async () => {
      masterApi.getJenisNaskahItems.mockResolvedValue({ data: MASTER_ITEMS });
      const registration = {
        manuscripts: [{ id: 'm1', title: 'Juz Amma', items: [{ item: { code: 'AMMA' } }] }],
        fee_sla_snapshot: {
          source: 'VERIFIKATOR_CALCULATION',
          manuscripts: [{ manuscript_id: 'm1', title: 'Juz Amma', dasar: 'AMMA', media: 'CETAK', tambahan: [] }],
        },
      };
      render(<VerificationCalculatorTab registration={registration} />);
      await screen.findByRole('button', { name: 'Cetak' });
      expect(pressed("Juz 'Amma dan Terjemahnya")).toBe('true');
      expect(pressed('Cetak')).toBe('true');
    });

    it('data lama yang menyimpan media sebagai item dasar dipulihkan ke jenis naskah pendaftaran', async () => {
      masterApi.getJenisNaskahItems.mockResolvedValue({ data: MASTER_ITEMS });
      const registration = {
        manuscripts: [{ id: 'm1', title: 'Juz Amma', items: [{ item: { code: 'AMMA' } }] }],
        fee_sla_snapshot: {
          source: 'VERIFIKATOR_CALCULATION',
          total_fee: 1000000,
          sla_initial_days: 15,
          // Sebelum perbaikan: klik "Cetak" mengganti item dasar, server menghitung 30 Juz sebagai pengganti.
          manuscripts: [{ manuscript_id: 'm1', title: 'Juz Amma', dasar: 'CETAK', tambahan: [], items: [{ code: 'JUZ30', role: 'DASAR' }] }],
        },
      };
      const onUnsavedChange = vi.fn();
      render(<VerificationCalculatorTab registration={registration} assignmentId="a-legacy" onUnsavedChange={onUnsavedChange} />);

      await screen.findByRole('button', { name: 'Cetak' });
      await waitFor(() => expect(pressed('Cetak')).toBe('true'));
      expect(pressed("Juz 'Amma dan Terjemahnya")).toBe('true');
      expect(pressed("Al-Qur'an 30 Juz")).toBe('false');
      expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/500\.000/);
      // Tarif berbeda dari yang tersimpan: ditandai belum disimpan, tidak disimpan diam-diam
      expect(onUnsavedChange).toHaveBeenLastCalledWith(true);
      await new Promise((resolve) => setTimeout(resolve, 900)); // melewati jeda simpan otomatis (700 ms)
      expect(verificationApi.saveFeeCalculation).not.toHaveBeenCalled();
    });
  });

  it('urutan bagian: 1 Mushaf, 2 Fitur, 3 Media Penerbitan, 4 Pengali Ukuran', () => {
    render(<VerificationCalculatorTab />);
    const headings = [
      "1. Mushaf Al-Qur'an dan Bacaan Lainnya",
      '2. Fitur / Konten Tambahan Naskah:',
      '3. Media Penerbitan',
      '4. Pengali Ukuran (cm) & Oplah:',
    ].map((text) => screen.getByText(text));
    headings.slice(1).forEach((heading, i) => {
      expect(headings[i].compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    expect(screen.queryByText(/Media Digital & Audio Visual/)).not.toBeInTheDocument();
    expect(screen.getByText(/Tidak memengaruhi tarif PNBP & SLA/)).toBeInTheDocument();
  });

  describe('mode lihat saja', () => {
    const registration = {
      registration_type: 'NEW',
      manuscripts: [{
        id: 'm-ro',
        title: 'Naskah Pemaraf',
        items: [{ item: { code: 'JUZ30' } }, { item: { code: 'TERJEMAH' } }],
        variants: [{ ukuran: '21 x 29', oplah: 1000 }, { ukuran: '15 x 20', oplah: 1000 }],
      }],
    };
    const expectAllControlsLocked = () => {
      const card = screen.getByRole('group', { name: "1. Mushaf Al-Qur'an dan Bacaan Lainnya" });
      within(card).getAllByRole('button').forEach((button) => expect(button).toBeDisabled());
      within(screen.getByRole('group', { name: '3. Media Penerbitan' })).getAllByRole('button')
        .forEach((button) => expect(button).toBeDisabled());
      screen.getAllByRole('checkbox').forEach((checkbox) => expect(checkbox).toBeDisabled());
      expect(screen.getByLabelText('Nama naskah 1')).toBeDisabled();
      expect(screen.getByLabelText('Jumlah ukuran naskah 1')).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Kurangi jumlah ukuran naskah 1' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Tambah jumlah ukuran naskah 1' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Perdana' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Perpanjangan / Tambah Oplah' })).toBeDisabled();
      expect(screen.queryByRole('button', { name: /Tambah Naskah/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Muat Data Pengajuan/i })).not.toBeInTheDocument();
    };

    it('pemaraf/Kepala (isReadOnly) hanya melihat: semua kontrol terkunci dan tidak ada penyimpanan', async () => {
      render(<VerificationCalculatorTab registration={registration} assignmentId="a-ro" isReadOnly />);

      expect(screen.getByRole('note')).toHaveTextContent(/Mode lihat saja: kalkulasi hanya dapat diubah oleh verifikator yang ditugaskan/);
      expectAllControlsLocked();
      expect(screen.queryByRole('button', { name: /Terapkan ke Pengajuan/i })).not.toBeInTheDocument();

      // Klik pada kontrol terkunci tidak mengubah hasil
      fireEvent.click(screen.getByRole('button', { name: 'Surah Yasin dan Bacaan Tahlil' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Tafsir' }));
      fireEvent.click(screen.getByRole('button', { name: 'Perpanjangan / Tambah Oplah' }));
      expect(pressed("Al-Qur'an 30 Juz")).toBe('true');
      expect(pressed('Perdana')).toBe('true');
      // Total tetap 30 Juz + Terjemah (Tafsir tidak ikut dihitung; jsdom tetap mencentang checkbox nonaktif di DOM)
      expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/3\.000\.000/);
      expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('22');

      await new Promise((resolve) => setTimeout(resolve, 900)); // melewati jeda simpan otomatis (700 ms)
      expect(verificationApi.saveFeeCalculation).not.toHaveBeenCalled();
    });

    it('setelah tagihan PNBP terbit, kalkulator juga terkunci untuk verifikator', () => {
      render(
        <VerificationCalculatorTab
          registration={{ ...registration, status: 'WAITING_PAYMENT', payment_records: [{ id: 'p1', status: 'UNPAID' }] }}
          assignmentId="a-locked"
        />
      );
      expect(screen.queryByRole('note')).not.toBeInTheDocument();
      expect(screen.getByText(/Kalkulasi tarif terkunci karena tagihan PNBP resmi telah diterbitkan/)).toBeInTheDocument();
      expectAllControlsLocked();
    });

    it('verifikator yang ditugaskan tetap dapat mengubah kalkulasi', () => {
      render(<VerificationCalculatorTab registration={registration} assignmentId="a-edit" />);
      expect(screen.queryByRole('note')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Tambah Naskah/i })).toBeEnabled();
      fireEvent.click(screen.getByRole('button', { name: 'Surah Yasin dan Bacaan Tahlil' }));
      expect(pressed('Surah Yasin dan Bacaan Tahlil')).toBe('true');
    });
  });

  it('item yang ditambahkan admin di Data Induk terbaca dari pendaftaran dan dihitung dengan parameternya', async () => {
    masterApi.getJenisNaskahItems.mockResolvedValue({ data: [...MASTER_ITEMS, ...ADMIN_ITEMS] });
    const registration = {
      manuscripts: [{
        id: 'm-saku',
        title: 'Mushaf Saku',
        items: [
          { role: 'DASAR', item: ADMIN_ITEMS[0] },
          { role: 'TAMBAHAN', item: ADMIN_ITEMS[1] },
          { role: 'DASAR', item: MASTER_ITEMS.find((i) => i.code === 'CETAK') },
        ],
      }],
    };
    render(<VerificationCalculatorTab registration={registration} />);

    await screen.findByRole('button', { name: 'Mushaf Saku' });
    expect(pressed('Mushaf Saku')).toBe('true');
    expect(screen.getByRole('checkbox', { name: 'Asbabun Nuzul' })).toBeChecked();
    expect(pressed('Cetak')).toBe('true');
    // 750.000 + 400.000; 10 + 6 HK (bukan tarif 30 Juz)
    await waitFor(() => expect(screen.getByTestId('summary-total-fee')).toHaveTextContent(/1\.150\.000/));
    expect(screen.getByTestId('summary-sla-initial')).toHaveTextContent('16');
  });
});
