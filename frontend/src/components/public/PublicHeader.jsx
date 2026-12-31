import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, Minus, Phone, Plus, X } from 'lucide-react';
import logoTashih from '@/assets/logo-lpmq1.webp';
import logoLpmqMediaCenter from '@/assets/logo-lpmq-media-center.webp';
import logoKemenag from '@/assets/logo-kemenag-new.webp';
import { CONTACT } from '@/lib/contact';

export const PUBLIC_NAV_ITEMS = [
  { label: 'Beranda', href: '#beranda' },
  {
    label: 'Informasi',
    href: '#',
    children: [
      { label: "Regulasi Penerbit Mushaf Al-Qur'an", href: '/informasi/regulasi-penerbit-mushaf' },
      { label: 'Panduan Permohonan Surat Tanda Tashih/Izin Edar', href: '/informasi/panduan-permohonan-surat-tanda-tashih' },
      { label: 'SOP Pelayanan Surat Tanda Tashih', href: '/informasi/sop-pelayanan-surat-tanda-tashih' },
      { label: "Direktori Penerbit Mushaf Al-Qur'an", href: '/informasi/direktori-penerbit-mushaf' },
      { label: 'Hasil Survei Pelayanan Surat Tanda Tashih', href: '/informasi/survei-ikm-ipak-pelayanan-surat-tanda-tashih' },
      { label: 'Siaran Pers', href: '/informasi/siaran-pers' },
      { label: 'Unduh Dokumen Seputar Pelayanan Surat Tanda Tashih/Izin Edar', href: '/informasi/unduh-dokumen-pelayanan-surat-tanda-tashih' },
    ],
  },
  {
    label: 'Pengaduan',
    href: '#',
    children: [
      { label: "Pengaduan Kesalahan Cetak Mushaf Al-Qur'an", href: '/pengaduan/kesalahan-cetak-mushaf' },
      { label: 'Pengaduan Pelayanan Surat Tanda Tashih/Izin Edar', href: '/pengaduan/pelayanan-surat-tanda-tashih' },
      { label: 'Lacak Pengaduan', href: '/pengaduan/lacak' },
      { label: 'Whistle Blowing System (WBS)', href: 'https://simdumas.kemenag.go.id/', external: true },
    ],
  },
  { label: 'FAQ', href: '/faq' },
];

export const PUBLIC_INFORMATION_NAV_ITEMS = PUBLIC_NAV_ITEMS.map((item) => ({
  ...item,
  href: item.label === 'Informasi' || item.label === 'Pengaduan' ? '#' : item.href.startsWith('/') ? item.href : '/',
  children: item.children?.map((child) => ({
    ...child,
    href: item.label === 'Informasi' || item.label === 'Pengaduan' ? child.href : '/',
  })),
}));

export const PublicHeader = ({
  activePage = 'Beranda',
  activeHref,
  handleNavigate,
  navItems = PUBLIC_NAV_ITEMS,
  logoHref = '/',
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeDropdown, setActiveDropdown] = useState(null);
  const [mobileDropdown, setMobileDropdown] = useState(null);

  const handleInternalNavigation = (path, event) => {
    if (handleNavigate) {
      handleNavigate(path, event);
      return;
    }
    if (event) event.preventDefault();
  };

  const handleChildClick = (child, event) => {
    if (child.href?.startsWith('/')) {
      setMenuOpen(false);
      setMobileDropdown(null);
      setActiveDropdown(null);
      handleInternalNavigation(child.href, event);
      return;
    }
    if (!child.href || child.href === '#') event.preventDefault();
    setActiveDropdown(null);
    setMenuOpen(false);
    setMobileDropdown(null);
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-lpmq-border bg-white">
      <div className="mx-auto grid h-[76px] w-full max-w-[1400px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-4 px-5 sm:px-8 lg:px-12">
        <nav className="col-start-1 hidden items-center gap-6 xl:gap-8 xl:flex" aria-label="Navigasi utama">
          {navItems.map((item, index) => {
            const hasChildren = item.children?.length > 0;
            const isOpen = activeDropdown === item.label;
            const isActive = activePage === item.label;

            if (hasChildren) {
              return (
                <div
                  key={item.label}
                  className="relative py-2"
                  onMouseEnter={() => setActiveDropdown(item.label)}
                  onMouseLeave={() => setActiveDropdown(null)}
                  onFocus={() => setActiveDropdown(item.label)}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setActiveDropdown(null);
                  }}
                >
                  <a
                    href={item.href}
                    aria-expanded={isOpen}
                    onClick={(event) => {
                      if (!item.href || item.href === '#') event.preventDefault();
                    }}
                    className={`inline-flex items-center gap-2 text-[13px] font-medium transition-colors ${
                      isOpen || isActive
                        ? 'text-lpmq-green font-semibold'
                        : 'text-lpmq-nav hover:text-lpmq-green'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span
                      className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded text-2xs font-bold transition-transform duration-200 ${
                        isOpen ? 'text-lpmq-green rotate-180' : 'text-lpmq-nav'
                      }`}
                      aria-hidden="true"
                    >
                      {isOpen ? (
                        <Minus className="h-3 w-3 stroke-[2.5]" />
                      ) : (
                        <Plus className="h-3 w-3 stroke-[2.5]" />
                      )}
                    </span>
                  </a>
                  <div
                    className={`absolute left-0 top-full pt-2 w-64 z-50 transition-all duration-200 ease-out origin-top-left ${
                      isOpen
                        ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
                        : 'opacity-0 scale-95 -translate-y-1.5 pointer-events-none'
                    }`}
                  >
                    <div className="rounded-2xl border border-lpmq-border bg-white p-2 shadow-2xl">
                      <div className="flex flex-col gap-1">
                        {item.children.map((child, childIndex) => {
                          const isCurrent = child.href === activeHref;
                          return (
                            <a
                              key={childIndex}
                              href={child.href}
                              {...(child.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                              onClick={(event) => handleChildClick(child, event)}
                              className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-lpmq-nav hover:bg-lpmq-soft hover:text-lpmq-green transition-colors ${
                                isCurrent ? 'bg-lpmq-soft text-lpmq-green' : ''
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isCurrent ? 'bg-lpmq-green' : 'bg-lpmq-accent'}`} />
                              <span>{child.label}</span>
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <a
                key={item.label}
                href={item.href}
                onClick={(event) => {
                  if (item.href.startsWith('/')) handleInternalNavigation(item.href, event);
                  else setMenuOpen(false);
                }}
                className={`text-[13px] font-medium transition-colors py-2 ${
                  isActive || (activePage === 'Beranda' && index === 0)
                    ? 'text-lpmq-green font-semibold'
                    : 'text-lpmq-nav hover:text-lpmq-green'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <a
          href={logoHref}
          onClick={(event) => {
            if (logoHref.startsWith('/')) handleInternalNavigation(logoHref, event);
          }}
          className="col-start-2 flex items-center gap-4 justify-self-center sm:gap-5"
          aria-label="LPMQ Kemenag RI"
        >
          <img
            src={logoKemenag}
            alt="Lambang Kementerian Agama Republik Indonesia"
            width={143}
            height={128}
            decoding="async"
            className="h-5 w-auto object-contain sm:h-8"
          />
          <img
            src={logoLpmqMediaCenter}
            alt="Logo LPMQ Media Center"
            width={470}
            height={144}
            decoding="async"
            className="h-6 w-auto object-contain sm:h-9"
          />
          <img
            src={logoTashih}
            alt="Logo Tashih LPMQ"
            width={240}
            height={104}
            decoding="async"
            className="h-6 w-auto object-contain sm:h-9"
          />
        </a>

        <div className="col-start-3 hidden items-center justify-self-end gap-3 xl:flex">
          <a
            href={CONTACT.WHATSAPP_LINK}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Kontak Kami: Hubungi Layanan Tashih Online melalui WhatsApp"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-lpmq-green px-6 text-[12px] font-medium text-white transition hover:bg-lpmq-dark"
          >
            <Phone className="h-3.5 w-3.5" />
            Kontak Kami
          </a>
          <Link
            to="/login"
            onClick={(event) => handleInternalNavigation('/login', event)}
            className="inline-flex h-10 items-center justify-center rounded-full bg-lpmq-soft px-6 text-[12px] font-medium text-lpmq-dark transition hover:bg-lpmq-soft-hover"
          >
            Masuk
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((value) => !value)}
          className="col-start-3 rounded-xl p-2 text-lpmq-green justify-self-end xl:hidden"
          aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {menuOpen && (
        <div className="border-t border-lpmq-border bg-white px-5 py-4 xl:hidden">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => {
              const hasChildren = item.children?.length > 0;
              const isMobileOpen = mobileDropdown === item.label;

              if (hasChildren) {
                return (
                  <div key={item.label} className="rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-lpmq-nav">
                      <a
                        href={item.href}
                        onClick={(event) => {
                          if (!item.href || item.href === '#') {
                            event.preventDefault();
                            setMobileDropdown((previous) => previous === item.label ? null : item.label);
                          } else {
                            setMenuOpen(false);
                          }
                        }}
                        className={`flex-1 hover:text-lpmq-green ${
                          activePage === item.label ? 'font-semibold text-lpmq-green' : ''
                        }`}
                      >
                        {item.label}
                      </a>
                      <button
                        type="button"
                        onClick={() => setMobileDropdown((previous) => previous === item.label ? null : item.label)}
                        className="p-1 rounded-md text-lpmq-nav hover:text-lpmq-green focus:outline-none"
                        aria-label={`Toggle submenu ${item.label}`}
                        aria-expanded={isMobileOpen}
                      >
                        {isMobileOpen ? (
                          <Minus className="h-4 w-4 stroke-[2.5]" />
                        ) : (
                          <Plus className="h-4 w-4 stroke-[2.5]" />
                        )}
                      </button>
                    </div>
                    {isMobileOpen && (
                      <div className="mx-2 mb-2 p-2 bg-white rounded-xl border border-lpmq-border shadow-sm flex flex-col gap-1">
                        {item.children.map((child, childIndex) => (
                          <a
                            key={childIndex}
                            href={child.href}
                            {...(child.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                            onClick={(event) => handleChildClick(child, event)}
                            className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium hover:text-lpmq-green hover:bg-lpmq-soft transition-colors ${
                              child.href === activeHref
                                ? 'bg-lpmq-soft text-lpmq-green'
                                : 'text-lpmq-nav'
                            }`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-lpmq-accent shrink-0" />
                            <span>{child.label}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={(event) => {
                    if (item.href.startsWith('/')) handleInternalNavigation(item.href, event);
                    setMenuOpen(false);
                  }}
                  className={`rounded-xl px-3 py-3 text-sm font-medium hover:text-lpmq-green ${
                    activePage === item.label ? 'text-lpmq-green' : 'text-lpmq-nav'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
            <div className="mt-2 flex gap-2">
              <a
                href={CONTACT.WHATSAPP_LINK}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Kontak Kami: Hubungi Layanan Tashih Online melalui WhatsApp"
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-lpmq-green px-4 py-3 text-sm font-medium text-white transition hover:bg-lpmq-dark"
              >
                <Phone className="h-4 w-4" />
                Kontak Kami
              </a>
              <Link
                to="/login"
                onClick={(event) => {
                  setMenuOpen(false);
                  handleInternalNavigation('/login', event);
                }}
                className="flex flex-1 items-center justify-center rounded-full bg-lpmq-soft px-4 py-3 text-sm font-medium text-lpmq-dark transition hover:bg-lpmq-soft-hover"
              >
                Masuk
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
