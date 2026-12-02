import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RegistrationTypeBadge } from './RegistrationTypeBadge';

describe('RegistrationTypeBadge (jenis pendaftaran naskah)', () => {
  it.each([
    ['NEW', 'Mushaf Baru'],
    ['EXTENSION', 'Perpanjangan'],
    ['FOREIGN_MANUSCRIPT', 'Mushaf Luar Negeri'],
  ])('menampilkan %s sebagai "%s"', (type, label) => {
    render(<RegistrationTypeBadge type={type} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('tidak menampilkan apa pun bila jenis tidak dikenal atau kosong', () => {
    const { container: unknown } = render(<RegistrationTypeBadge type="TIDAK_DIKENAL" />);
    expect(unknown).toBeEmptyDOMElement();
    const { container: empty } = render(<RegistrationTypeBadge />);
    expect(empty).toBeEmptyDOMElement();
  });
});
