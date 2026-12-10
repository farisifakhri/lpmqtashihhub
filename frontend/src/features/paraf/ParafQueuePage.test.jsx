import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ParafQueuePage } from './ParafQueuePage';
import { parafApi } from '@/api/paraf.api';
import { tashihApi } from '@/api/tashih.api';

vi.mock('@/api/paraf.api', () => ({ parafApi: { queue: vi.fn(), paraf: vi.fn() } }));
vi.mock('@/api/tashih.api', () => ({ tashihApi: { returnDistribution: vi.fn() } }));
vi.mock('@/api/queue.api', () => ({ invalidateQueueCounts: vi.fn() }));
// Peran menentukan mode halaman (Pemaraf -> paraf, Kepala -> pengesahan), jadi dibuat eksplisit per tes.
let mockUser = { id: 'pem-1', name: 'dr afdhal', role: 'PEMARAF', roles: ['PEMARAF'] };
vi.mock('@/features/auth/AuthContext', () => ({ useAuth: () => ({ currentUser: mockUser }) }));

const item = (type, id, title) => ({
  type, action_id: id, subject_id: id, reference: `REF-${id}`, title, publisher: 'PT Mushaf', detail: '-',
  link: '/internal/signatures', paraf_done: 0, paraf_required: 2, requested_at: '2026-11-20T00:00:00.000Z',
});
const QUEUE = [
  item('VERIFICATION_RESULT', 'v1', 'Mushaf Uji Verifikasi'),
  item('STT', 's1', 'Mushaf Uji STT'),
  item('MASTER_LETTER', 'm1', 'Yasin dan Tahlil'),
];

const renderPage = () => render(<MemoryRouter><ParafQueuePage /></MemoryRouter>);

describe('ParafQueuePage (antrean paraf Pemaraf)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: 'pem-1', name: 'dr afdhal', role: 'PEMARAF', roles: ['PEMARAF'] };
    parafApi.queue.mockResolvedValue({ data: QUEUE });
  });

  it('menampilkan seluruh antrean dan menyaring per jenis', async () => {
    renderPage();
    expect(await screen.findByText('Mushaf Uji Verifikasi')).toBeInTheDocument();
    expect(screen.getByText('Mushaf Uji STT')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Draf STT (1)' }));
    expect(screen.queryByText('Mushaf Uji Verifikasi')).not.toBeInTheDocument();
    expect(screen.getByText('Mushaf Uji STT')).toBeInTheDocument();
  });

  it('centang beberapa dokumen lalu checkout memaraf semuanya; yang gagal tetap tercentang', async () => {
    parafApi.paraf.mockImplementation((it) => (it.action_id === 's1'
      ? Promise.reject(new Error('Anda tidak ditunjuk sebagai Pemaraf untuk draf STT ini.'))
      : Promise.resolve({ data: {} })));
    renderPage();
    fireEvent.click(await screen.findByRole('checkbox', { name: /REF-v1/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /REF-s1/ }));
    const card = screen.getByRole('complementary', { name: 'Paraf dokumen terpilih' });
    expect(within(card).getByText('1 Hasil Verifikasi · 1 Draf STT')).toBeInTheDocument();

    fireEvent.click(within(card).getByRole('button', { name: /Paraf Semua yang Dipilih \(2\)/ }));
    const dialog = await screen.findByRole('dialog');
    parafApi.queue.mockResolvedValue({ data: QUEUE.filter((q) => q.action_id !== 'v1') });
    fireEvent.click(within(dialog).getByRole('button', { name: /Bubuhkan Paraf \(2\)/ }));

    await waitFor(() => expect(within(dialog).getByText('Hasil Paraf')).toBeInTheDocument());
    expect(parafApi.paraf).toHaveBeenCalledTimes(2);
    expect(within(dialog).getByText('Paraf tercatat.')).toBeInTheDocument();
    expect(within(dialog).getByText('Anda tidak ditunjuk sebagai Pemaraf untuk draf STT ini.')).toBeInTheDocument();
    // Judul dokumen yang sudah diparaf tetap tampil di ringkasan walau hilang dari antrean
    expect(within(dialog).getByText('Mushaf Uji Verifikasi')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /Selesai/ }));
    expect(screen.getByRole('checkbox', { name: /REF-s1/ })).toBeChecked();
  });

  it('kartu sidang & STT naskah yang sama diproses sekaligus: keputusan sidang dulu, baru STT', async () => {
    parafApi.queue.mockResolvedValue({ data: [item('STT', 's9', 'Mushaf Dumi'), item('DISTRIBUTOR_REVIEW', 'r9', 'Mushaf Dumi')] });
    parafApi.paraf.mockResolvedValue({ data: {} });
    renderPage();
    // STT sengaja dicentang lebih dulu.
    fireEvent.click(await screen.findByRole('checkbox', { name: /REF-s9/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /REF-r9/ }));
    const card = screen.getByRole('complementary', { name: 'Paraf dokumen terpilih' });
    fireEvent.click(within(card).getByRole('button', { name: /Paraf Semua yang Dipilih \(2\)/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Bubuhkan Paraf \(2\)/ }));
    await waitFor(() => expect(parafApi.paraf).toHaveBeenCalledTimes(2));
    expect(parafApi.paraf.mock.calls.map(([it]) => it.type)).toEqual(['DISTRIBUTOR_REVIEW', 'STT']);
  });

  it('Pilih Semua hanya mencakup dokumen dalam filter', async () => {
    renderPage();
    await screen.findByText('Yasin dan Tahlil');
    fireEvent.click(screen.getByRole('button', { name: 'Surat Master (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pilih Semua' }));
    expect(screen.getByRole('button', { name: /Paraf Semua yang Dipilih \(1\)/ })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /REF-m1/ })).toBeChecked();
  });

  it('D1-14: keputusan sidang dapat dikembalikan ke distributor dengan alasan, lalu antrean dimuat ulang', async () => {
    parafApi.queue.mockResolvedValue({ data: [...QUEUE, item('DISTRIBUTOR_REVIEW', 'r1', 'Mushaf Uji Sidang')] });
    tashihApi.returnDistribution.mockResolvedValue({ success: true });
    renderPage();
    await screen.findByText('Mushaf Uji Sidang');
    // hanya baris keputusan sidang yang punya tombol Kembalikan
    expect(screen.getAllByRole('button', { name: /^Kembalikan keputusan/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Kembalikan keputusan REF-r1 ke distributor' }));
    fireEvent.change(screen.getByLabelText(/Alasan pengembalian/i), { target: { value: 'Catatan keputusan belum lengkap.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kembalikan ke Distributor' }));
    await waitFor(() => expect(tashihApi.returnDistribution).toHaveBeenCalledWith('r1', 'Catatan keputusan belum lengkap.'));
    await waitFor(() => expect(parafApi.queue).toHaveBeenCalledTimes(2));
  });
});

describe('ParafQueuePage (antrean pengesahan Kepala LPMQ)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: 'kep-1', name: 'Bu Kepala', role: 'KEPALA_LPMQ', roles: ['KEPALA_LPMQ'] };
    parafApi.queue.mockResolvedValue({ data: QUEUE });
  });

  it('memakai identitas & kata kerja Kepala, bukan salinan halaman Pemaraf', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Antrean Pengesahan' })).toBeInTheDocument();
    expect(screen.getByText(/Kepala LPMQ · Bu Kepala/)).toBeInTheDocument();
    expect(screen.getByText('Menunggu pengesahan Anda')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Antrean Paraf' })).not.toBeInTheDocument();
  });

  it('centang beberapa dokumen lalu checkout mengesahkan semuanya lewat endpoint pengesahan', async () => {
    parafApi.paraf.mockResolvedValue({ data: {} });
    renderPage();
    fireEvent.click(await screen.findByRole('checkbox', { name: /REF-v1/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /REF-m1/ }));
    const card = screen.getByRole('complementary', { name: 'Paraf dokumen terpilih' });
    expect(within(card).getByText('Siap disahkan')).toBeInTheDocument();

    fireEvent.click(within(card).getByRole('button', { name: /Sahkan Semua yang Dipilih \(2\)/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /Sahkan Sekarang \(2\)/ }));

    await waitFor(() => expect(within(dialog).getByText('Hasil Pengesahan')).toBeInTheDocument());
    // mode 'approve' diteruskan ke API supaya alur yang memisahkan endpoint memakai endpoint pengesahan
    expect(parafApi.paraf).toHaveBeenCalledTimes(2);
    expect(parafApi.paraf.mock.calls.every(([, mode]) => mode === 'approve')).toBe(true);
  });

  it('kotak pilih memberi tahu pembaca layar bahwa aksinya pengesahan', async () => {
    renderPage();
    expect(await screen.findByRole('checkbox', { name: /REF-v1 Mushaf Uji Verifikasi untuk disahkan/ })).toBeInTheDocument();
  });
});
