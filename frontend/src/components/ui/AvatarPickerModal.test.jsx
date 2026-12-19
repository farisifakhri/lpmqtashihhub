import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AvatarPickerModal } from './AvatarPickerModal';

describe('AvatarPickerModal', () => {
  it('pilihan baru tersimpan hanya setelah tombol Simpan Avatar Pilihan ditekan', () => {
    const onSelectAvatar = vi.fn();
    const onClose = vi.fn();
    render(<AvatarPickerModal isOpen onClose={onClose} currentAvatarId={null} onSelectAvatar={onSelectAvatar} userName="Umi Masruroh" />);

    const save = screen.getByRole('button', { name: /Simpan Avatar Pilihan/ });
    expect(save).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Hijab Dinas Kemenag/ }));
    expect(onSelectAvatar).not.toHaveBeenCalled();
    expect(save).toBeEnabled();

    fireEvent.click(save);
    expect(onSelectAvatar).toHaveBeenCalledWith('wanita-1');
    expect(onClose).toHaveBeenCalled();
  });

  it('Tutup tanpa menyimpan tidak mengubah avatar', () => {
    const onSelectAvatar = vi.fn();
    render(<AvatarPickerModal isOpen onClose={() => {}} currentAvatarId="pria-1" onSelectAvatar={onSelectAvatar} />);
    fireEvent.click(screen.getByRole('button', { name: /Kopiah Putih Santri/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Tutup' }).at(-1));
    expect(onSelectAvatar).not.toHaveBeenCalled();
  });
});
