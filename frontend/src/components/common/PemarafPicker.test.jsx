import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PemarafPicker, pemarafSelectionValid } from './PemarafPicker';
import { AuthContext } from '@/features/auth/AuthContext';

vi.mock('@/api/tashih.api', () => ({
  tashihApi: {
    listPemaraf: vi.fn().mockResolvedValue({
      data: [
        { id: 'p1', name: 'Pemaraf Satu' },
        { id: 'p2', name: 'Pemaraf Dua' },
        { id: 'p3', name: 'Pemaraf Tiga' },
        { id: 'me', name: 'Saya Sendiri' },
      ],
    }),
  },
}));

const Harness = () => {
  const [ids, setIds] = React.useState([]);
  return (
    <AuthContext.Provider value={{ currentUser: { id: 'me' } }}>
      <PemarafPicker value={ids} onChange={setIds} />
    </AuthContext.Provider>
  );
};

describe('PemarafPicker', () => {
  it('minimal 1 cukup, lebih dari 2 boleh, dan pengguna login tersembunyi', async () => {
    render(<Harness />);
    fireEvent.click(await screen.findByLabelText(/Pemaraf Satu/));
    expect(screen.getByText(/minimal 1, dipilih 1/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Pemaraf Dua/));
    fireEvent.click(screen.getByLabelText(/Pemaraf Tiga/));
    expect(screen.getByText(/minimal 1, dipilih 3/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Pemaraf Tiga/)).not.toBeDisabled();
    expect(screen.queryByLabelText(/Saya Sendiri/)).not.toBeInTheDocument();
  });

  it('menampilkan alasan bila belum ada Pemaraf dipilih', async () => {
    render(<Harness />);
    expect(await screen.findByText('Pilih minimal 1 Pemaraf.')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Pemaraf Satu/));
    expect(screen.queryByText('Pilih minimal 1 Pemaraf.')).not.toBeInTheDocument();
  });

  it('pemarafSelectionValid: gerbang mati atau minimal 1', () => {
    expect(pemarafSelectionValid(true, [])).toBe(false);
    expect(pemarafSelectionValid(true, ['a'])).toBe(true);
    expect(pemarafSelectionValid(true, ['a', 'b', 'c'])).toBe(true);
    expect(pemarafSelectionValid(false, [])).toBe(true);
  });
});
