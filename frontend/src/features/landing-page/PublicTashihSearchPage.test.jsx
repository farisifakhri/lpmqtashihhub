import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import PublicTashihSearchPage from './PublicTashihSearchPage';

describe('PublicTashihSearchPage', () => {
  it('renders the search page with the public header, app promotion, and footer', () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/cek-tanda-tashih']}>
        <PublicTashihSearchPage />
      </MemoryRouter>
    );

    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    const mainNavigation = within(screen.getByRole('navigation', { name: 'Navigasi utama' }));
    expect(mainNavigation.getByRole('link', { name: 'Beranda' })).toHaveClass('text-lpmq-green', 'font-semibold');

    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(breadcrumb).toHaveTextContent('Beranda/Cek Tanda Tashih');
    expect(breadcrumb).not.toHaveTextContent('Layanan Pentashihan');
    expect(screen.getByRole('heading', { level: 1, name: 'Cek Tanda Tashih' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Pencarian Data Cek Tanda Tashih' })).toBeInTheDocument();
    const appPromotion = screen.getByRole('region', { name: /Yuk Download Aplikasi/ });
    const footer = screen.getByRole('contentinfo');

    expect(appPromotion.parentElement).toHaveClass('lpmq-app-footer-gradient');
    expect(appPromotion.parentElement.nextElementSibling).toBe(footer);
  });
});
