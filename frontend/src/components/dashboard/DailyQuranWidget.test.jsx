import React from 'react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DailyQuranWidget } from './DailyQuranWidget';

describe('DailyQuranWidget Component', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          arabic: 'بِسْمِ اللَّهِ',
          translation: 'Dengan nama Allah.',
          source: 'QS. Al-Fatihah: 1',
        },
      }),
    }));
  });

  it('merender ayat dinamis dari API Al-Qur\'an', async () => {
    render(<DailyQuranWidget />);

    expect(screen.getByText("Ayat Al-Qur'an")).toBeInTheDocument();
    expect(screen.getByTitle('Muat ayat lain')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/Dengan nama Allah\./)).toBeInTheDocument());
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/quran/verses/'), expect.any(Object));
  });

  it('merender teks terjemahan dan tombol ganti', async () => {
    render(<DailyQuranWidget />);

    const refreshButton = screen.getByTitle('Muat ayat lain');
    expect(refreshButton).toBeInTheDocument();

    await waitFor(() => expect(refreshButton).not.toBeDisabled());
    fireEvent.click(refreshButton);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it('menampilkan keterangan koleksi lokal saat backend mengirim fallback hybrid', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          arabic: 'وَلَقَدْ يَسَّرْنَا الْقُرْآنَ لِلذِّكْرِ فَهَلْ مِنْ مُدَّكِرٍ',
          translation: 'Sungguh, Kami benar-benar telah memudahkan Al-Qur\'an sebagai pelajaran.',
          source: 'QS. Al-Qamar: 17',
          isFallback: true,
        },
      }),
    }));

    render(<DailyQuranWidget />);

    await waitFor(() => expect(screen.getByText('QS. Al-Qamar: 17')).toBeInTheDocument());
    expect(screen.getByText(/Menampilkan koleksi ayat lokal LPMQ\./)).toBeInTheDocument();
  });

  it('menampilkan fallback offline ketika permintaan ke server gagal', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')));

    render(<DailyQuranWidget />);

    await waitFor(() => expect(screen.getByText(/Koneksi ke server sedang tidak tersedia\./)).toBeInTheDocument());
  });
});
