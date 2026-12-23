import React from 'react';
import { expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TermsPage } from './TermsPage';

it('memuat seluruh ketentuan dan tertaut dari footer', () => {
  render(<MemoryRouter initialEntries={['/syarat-ketentuan']}><TermsPage /></MemoryRouter>);

  expect(screen.getByRole('heading', { level: 1, name: 'Syarat dan Ketentuan Layanan Tashih Online' })).toBeInTheDocument();
  ['1. Penerimaan Ketentuan', '5. Larangan', '8. Surat Tanda Tashih dan Kode QR', '14. Dasar Hukum', '15. Kontak Resmi Layanan'].forEach((name) => {
    expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
  });
  expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Syarat & Ketentuan' })).toHaveAttribute('href', '/syarat-ketentuan');
});
