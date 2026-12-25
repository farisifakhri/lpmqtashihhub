import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PublicHeader, PUBLIC_INFORMATION_NAV_ITEMS, PUBLIC_NAV_ITEMS } from './PublicHeader';

describe('PublicHeader', () => {
  it('logo membuka beranda secara bawaan', () => {
    render(<MemoryRouter><PublicHeader navItems={PUBLIC_INFORMATION_NAV_ITEMS} /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'LPMQ Kemenag RI' })).toHaveAttribute('href', '/');
  });

  it('shows the desktop navigation from the xl breakpoint and reserves hamburger for smaller screens', () => {
    render(
      <MemoryRouter>
        <PublicHeader navItems={PUBLIC_NAV_ITEMS} />
      </MemoryRouter>,
    );

    const desktopNav = screen.getByRole('navigation', { name: 'Navigasi utama' });
    const headerGrid = desktopNav.parentElement;
    const desktopActions = headerGrid.querySelector('div.col-start-3');
    const menuButton = screen.getByRole('button', { name: 'Buka menu' });
    fireEvent.click(menuButton);
    const mobileMenu = headerGrid.parentElement.querySelector('div.border-t');

    expect(desktopNav).toHaveClass('xl:flex');
    expect(desktopNav).not.toHaveClass('2xl:flex');
    expect(desktopActions).toHaveClass('xl:flex');
    expect(menuButton).toHaveClass('xl:hidden');
    expect(mobileMenu).toHaveClass('xl:hidden');
  });

  it('does not show Permohonan Master in desktop or mobile navigation', () => {
    render(
      <MemoryRouter>
        <PublicHeader navItems={PUBLIC_NAV_ITEMS} />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('link', { name: 'Permohonan Master' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Buka menu' }));
    expect(screen.queryByRole('link', { name: 'Permohonan Master' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'FAQ' }).every((link) => link.getAttribute('href') === '/faq')).toBe(true);
  });

  it('membuka submenu desktop lewat fokus keyboard dan menutupnya saat fokus keluar', () => {
    render(<MemoryRouter><PublicHeader navItems={PUBLIC_INFORMATION_NAV_ITEMS} /></MemoryRouter>);
    const trigger = within(screen.getByRole('navigation', { name: 'Navigasi utama' })).getByRole('link', { name: /Informasi/ });
    const submenuLink = trigger.parentElement.querySelectorAll('a')[1];

    act(() => trigger.focus());
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    act(() => submenuLink.focus());
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    act(() => submenuLink.blur());
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps menu hover feedback color-only and preserves the active submenu indicator', () => {
    render(
      <MemoryRouter>
        <PublicHeader
          activePage="Beranda"
          activeHref="/informasi/siaran-pers"
          navItems={PUBLIC_INFORMATION_NAV_ITEMS}
        />
      </MemoryRouter>,
    );

    const desktopNav = screen.getByRole('navigation', { name: 'Navigasi utama' });
    const informationLink = within(desktopNav).getByRole('link', { name: /Informasi/ });
    expect(informationLink.className).toContain('hover:text-lpmq-green');
    expect(informationLink.className).not.toContain('hover:bg-');
    const homeLink = within(desktopNav).getByRole('link', { name: 'Beranda' });
    expect(homeLink.className).not.toContain('hover:bg-');

    const activeSubmenuLink = within(desktopNav).getByRole('link', { name: 'Siaran Pers' });
    expect(activeSubmenuLink.className).toContain('hover:bg-lpmq-soft');
    expect(activeSubmenuLink).toHaveClass('bg-lpmq-soft', 'text-lpmq-green');

    fireEvent.mouseEnter(informationLink.parentElement);
    expect(activeSubmenuLink.parentElement.parentElement.parentElement.className).toContain('opacity-100');

    fireEvent.click(screen.getByRole('button', { name: 'Buka menu' }));
    const mobileDropdownButton = screen.getByRole('button', { name: 'Toggle submenu Informasi' });
    const mobileMenu = mobileDropdownButton.parentElement;
    expect(mobileMenu.className).not.toContain('hover:bg-');
    fireEvent.click(mobileDropdownButton);
    const mobileActiveSubmenu = screen.getAllByRole('link', { name: 'Siaran Pers' }).find((link) =>
      link.className.includes('rounded-lg'),
    );
    expect(mobileActiveSubmenu.className).toContain('hover:bg-lpmq-soft');
    expect(mobileActiveSubmenu).toHaveClass('bg-lpmq-soft', 'text-lpmq-green');
  });
});
