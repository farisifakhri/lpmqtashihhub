import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';

vi.mock('@/api/auth.api', () => ({
  authApi: { refreshSession: vi.fn() },
}));
vi.mock('@/api/client', () => ({
  setAuthToken: vi.fn(),
}));

import { authApi } from '@/api/auth.api';
import { setAuthToken } from '@/api/client';
import { useIdleTimeout, WARNING_SECONDS } from './useIdleTimeout';

const Probe = ({ idleMinutes, enabled = true, onTimeout }) => {
  const { secondsLeft, staySignedIn } = useIdleTimeout({ idleMinutes, enabled, onTimeout });
  return (
    <div>
      <span data-testid="left">{secondsLeft === null ? 'none' : String(secondsLeft)}</span>
      <button type="button" onClick={() => staySignedIn()}>Tetap Masuk</button>
    </div>
  );
};

const advance = async (ms) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};

describe('useIdleTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    authApi.refreshSession.mockResolvedValue({ data: { token: 'token-baru' } });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('memanggil onTimeout setelah batas diam terlampaui', async () => {
    const onTimeout = vi.fn();
    render(<Probe idleMinutes={1} onTimeout={onTimeout} />);

    await advance(59_000);
    expect(onTimeout).not.toHaveBeenCalled();

    await advance(2_000);
    expect(onTimeout).toHaveBeenCalled();
  });

  it('memunculkan hitungan mundur satu menit sebelum sesi berakhir', async () => {
    render(<Probe idleMinutes={2} onTimeout={vi.fn()} />);

    await advance(59_000);
    expect(screen.getByTestId('left')).toHaveTextContent('none');

    await advance(2_000);
    expect(Number(screen.getByTestId('left').textContent)).toBeLessThanOrEqual(WARNING_SECONDS);
  });

  it('aktivitas pengguna menunda logout dan menyegarkan token', async () => {
    const onTimeout = vi.fn();
    // 3 menit: aktivitas pada menit ke-2 masih di luar jendela peringatan 60 detik.
    render(<Probe idleMinutes={3} onTimeout={onTimeout} />);

    await advance(110_000);
    await act(async () => {
      fireEvent.keyDown(window, { key: 'a' });
    });
    await advance(110_000);

    expect(onTimeout).not.toHaveBeenCalled();
    expect(authApi.refreshSession).toHaveBeenCalled();
    expect(setAuthToken).toHaveBeenCalledWith('token-baru');
  });

  it('gagal menyegarkan token tidak mengakhiri sesi lebih cepat', async () => {
    authApi.refreshSession.mockRejectedValue(new Error('jaringan putus'));
    const onTimeout = vi.fn();
    render(<Probe idleMinutes={3} onTimeout={onTimeout} />);

    await advance(110_000);
    await act(async () => {
      fireEvent.keyDown(window, { key: 'a' });
    });
    await advance(110_000);

    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('tidak menghitung apa pun saat dinonaktifkan (belum masuk)', async () => {
    const onTimeout = vi.fn();
    render(<Probe idleMinutes={1} enabled={false} onTimeout={onTimeout} />);

    await advance(120_000);
    expect(onTimeout).not.toHaveBeenCalled();
    expect(authApi.refreshSession).not.toHaveBeenCalled();
  });
});
