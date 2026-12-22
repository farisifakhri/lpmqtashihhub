import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ConfirmHost, confirmAction } from './confirm';

const ask = async () => {
  let answer;
  await act(async () => { answer = confirmAction({ title: 'Hapus item?', message: 'Tidak dapat dibatalkan.', confirmLabel: 'Hapus' }); });
  // Dibungkus objek supaya await pada ask() tidak ikut menunggu jawaban pengguna.
  return { answer };
};

describe('confirmAction', () => {
  it('menjawab true saat dikonfirmasi, false saat Batal atau Escape', async () => {
    render(<ConfirmHost />);

    const confirmed = await ask();
    expect(screen.getByRole('dialog', { name: 'Hapus item?' })).toHaveTextContent('Tidak dapat dibatalkan.');
    fireEvent.click(screen.getByRole('button', { name: 'Hapus' }));
    await expect(confirmed.answer).resolves.toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const cancelled = await ask();
    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    await expect(cancelled.answer).resolves.toBe(false);

    const escaped = await ask();
    fireEvent.keyDown(window, { key: 'Escape' });
    await expect(escaped.answer).resolves.toBe(false);
  });
});
