import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { LandingPage, formatStatisticsDate } from './LandingPage';
import { publicApi } from '@/api/public.api';
import { DATA_MUTATED_EVENT } from '@/api/client';

const initialVisibilityStateDescriptor = Object.getOwnPropertyDescriptor(
  document,
  'visibilityState'
);

vi.mock('./SurveyHighlights', () => ({ default: () => null }));

vi.mock('./DistributionMap', async () => {
  const { createElement } = await import('react');

  return {
    default: () =>
      createElement(
        'section',
        { id: 'peta-persebaran-penerbit' },
        createElement('h2', null, 'Peta Persebaran Penerbit Mushaf Al-Qur’an')
      ),
  };
});

describe('LandingPage sections and navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.spyOn(publicApi, 'getStatistics').mockResolvedValue({
      success: true,
      data: {
        stt_issued: 100,
        publishers: 99,
        pentashih: 53,
      },
    });
    vi.spyOn(publicApi, 'getLandingPageSlides').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(publicApi, 'getLandingPageServiceContent').mockResolvedValue({
      success: true,
      data: {
        title: 'Maklumat Pelayanan',
        statement: 'Dengan ini kami menyatakan sanggup menyelenggarakan pelayanan sesuai standar pelayanan yang telah ditetapkan. Apabila terdapat janji layanan (memberikan pelayanan secara profesional dan sepenuh hati) tegurlah dan laporkan ke unit pengaduan.',
        vision_title: 'Visi',
        vision_content: 'Terwujudnya mushaf Al-Qur’an yang sahih dan mudah dibaca.',
        mission_title: 'Misi',
        mission_content: 'Menjaga kesahihan mushaf Al-Qur’an.',
        motto_title: 'Motto',
        motto_content: 'Sahih Melayani.',
      },
    });
  });

  it('opens the STT document check page in a new tab from quick access', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const searchLink = screen.getByRole('link', { name: /Cek Keaslian STT/i });
    expect(searchLink).toHaveAttribute('href', '/cek-dokumen');
    expect(searchLink).toHaveAttribute('target', '_blank');
    expect(searchLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (initialVisibilityStateDescriptor) {
      Object.defineProperty(document, 'visibilityState', initialVisibilityStateDescriptor);
    } else {
      delete document.visibilityState;
    }
  });

  it('keeps the retained sections and navigation while removing the requested sections', async () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    // Section headings
    expect(screen.getByRole('heading', { level: 2, name: /Informasi Pelayanan/ })).toBeInTheDocument();
    expect(screen.getByText('Layanan Pentashihan')).toBeInTheDocument();
    const mapHeading = await screen.findByRole('heading', {
      name: /Peta Persebaran Penerbit Mushaf Al-Qur’an/i,
    }, { timeout: 5000 });
    expect(mapHeading).toBeInTheDocument();
    expect(mapHeading.closest('section').previousElementSibling).toHaveAttribute(
      'id',
      'layanan-pentashihan'
    );
    const appPromotion = screen.getByRole('region', { name: /Yuk Download Aplikasi/ });
    const mapSection = mapHeading.closest('section');
    expect(
      mapSection.compareDocumentPosition(appPromotion) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(mapSection.closest('main').nextElementSibling).toBe(appPromotion.parentElement);
    expect(appPromotion.parentElement).toHaveClass('lpmq-app-footer-gradient');
    const footer = screen.getByRole('contentinfo');
    expect(appPromotion.parentElement.nextElementSibling).toBe(footer);
    expect(footer).toHaveClass('bg-brand-950', 'text-white');
    expect(
      within(appPromotion).getByRole('heading', {
        name: 'Yuk Download Aplikasi Qur’an Kemenag Sekarang!',
      })
    ).toBeInTheDocument();
    expect(appPromotion).toHaveTextContent(
      'Dapatkan kenyamanan dan kemudahan membaca kitab suci Al-Qur’an kapan dan di mana saja. Dengan aplikasi Qur’an Kemenag, siapapun dapat mengecek Surat Tanda Tashih pada mushaf yang beredar di Indonesia.'
    );
    const googlePlayLink = within(appPromotion).getByRole('link', {
      name: 'Download Qur’an Kemenag di Google Play',
    });
    expect(googlePlayLink).toHaveAttribute(
      'href',
      'https://play.google.com/store/apps/details?id=com.quran.kemenag&hl=id&gl=US&pli=1'
    );
    expect(googlePlayLink).toHaveAttribute('target', '_blank');
    const appStoreLink = within(appPromotion).getByRole('link', {
      name: 'Download Qur’an Kemenag di App Store',
    });
    expect(appStoreLink).toHaveAttribute('href', 'https://apps.apple.com/us/app/quran-kemenag/id1626953037');
    expect(appStoreLink).toHaveAttribute('target', '_blank');
    expect(within(appPromotion).getByAltText(/QR code untuk mengunduh aplikasi/).src).toContain(
      'qrcodeapk.webp'
    );
    expect(within(appPromotion).getByAltText(/Tampilan aplikasi Qur’an Kemenag/).src).toContain(
      'mockup.webp'
    );
    expect(appPromotion.querySelector('img[src*="pilihanfitur.webp"]')).toBeInTheDocument();
    expect(within(appPromotion).getByText('Banyak Pilihan', { exact: false })).toHaveClass(
      'text-right'
    );
    expect(within(footer).getByRole('link', { name: 'Regulasi' })).toHaveAttribute(
      'href',
      '/informasi/regulasi-penerbit-mushaf'
    );
    expect(within(footer).getByRole('link', { name: 'Pengaduan' })).toHaveAttribute(
      'href',
      '/pengaduan/kesalahan-cetak-mushaf'
    );
    expect(within(footer).getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '/faq');
    expect(within(footer).getByRole('link', { name: 'Kebijakan Privasi' })).toHaveAttribute(
      'href',
      '/kebijakan-privasi'
    );
    expect(within(footer).getByRole('link', { name: 'Portal Penerbit' })).toHaveAttribute(
      'href',
      '/login'
    );
    expect(screen.queryByText('Alur Penerbitan Surat Tanda Tashih (STT)')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Saluran Pengaduan & Bantuan/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Permohonan Master Mushaf Standar Indonesia/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Pertanyaan yang Sering Diajukan \(FAQ\)/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Berapa lama masa berlaku Surat Tanda Tashih/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Bagaimana alur pendaftaran naskah mushaf/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Apakah mushaf digital atau aplikasi Android/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Apakah ada biaya tambahan untuk revisi naskah/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Di mana lokasi penyerahan master naskah fisik/i)).not.toBeInTheDocument();

    const mainNavigation = screen.getByRole('navigation', { name: 'Navigasi utama' });
    expect(within(mainNavigation).queryByRole('link', { name: 'Permohonan Master' })).not.toBeInTheDocument();
    expect(within(mainNavigation).getByRole('link', { name: 'Pengaduan' })).toHaveAttribute('href', '#');
    expect(within(mainNavigation).getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '/faq');
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();

    document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
      const targetId = anchor.getAttribute('href').slice(1);
      expect(targetId === '' || document.getElementById(targetId)).toBeTruthy();
    });
  });

  it('renders the hero slideshow controls and WhatsApp contact links on desktop and mobile', async () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const hero = screen.getByRole('region', { name: 'Slideshow gambar beranda' });
    fireEvent.load((await within(hero).findAllByRole('img', { hidden: true }))[0]);
    const heroImages = within(hero).getAllByRole('img', { hidden: true });
    expect(heroImages).toHaveLength(4);
    expect(heroImages[1]).toHaveAttribute('src', expect.stringContaining('hero-beranda.webp'));
    expect(heroImages[2]).toHaveAttribute('src', expect.stringContaining('berandakii.webp'));
    expect(hero.closest('main')).toHaveClass('max-w-[1400px]', 'px-5', 'sm:px-8', 'lg:px-12');
    const track = hero.querySelector('[data-hero-track]');
    expect(track).toHaveClass('transition-transform', 'duration-[600ms]', 'ease-in-out');
    expect(track.style.transform).toBe('translateX(-25%)');
    expect(
      within(hero).getByRole('heading', { name: 'Layanan Surat Tanda Tashih Al-Qur’an' })
    ).toBeInTheDocument();
    expect(heroImages[1]).toHaveClass('object-cover');
    expect(within(hero).getByRole('button', { name: 'Slide sebelumnya' })).toHaveAttribute(
      'type',
      'button'
    );
    expect(within(hero).getByRole('button', { name: 'Slide berikutnya' })).toHaveAttribute(
      'type',
      'button'
    );

    let contactLinks = screen.getAllByRole('link', {
      name: 'Kontak Kami: Hubungi Layanan Tashih Online melalui WhatsApp',
    });
    expect(contactLinks).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Buka menu' }));
    contactLinks = screen.getAllByRole('link', {
      name: 'Kontak Kami: Hubungi Layanan Tashih Online melalui WhatsApp',
    });
    expect(contactLinks).toHaveLength(2);
    contactLinks.forEach((contactLink) => {
      expect(contactLink).toHaveAttribute('href', 'https://wa.me/628111997125');
      expect(contactLink).toHaveAttribute('target', '_blank');
      expect(contactLink).toHaveAttribute('rel', 'noopener noreferrer');
    });
  });

  it('fills the homepage banner with published slide images', async () => {
    publicApi.getLandingPageSlides.mockResolvedValueOnce({
      success: true,
      data: [{
        id: 'slide-1',
        src: '/api/v1/landing-page-slides/slide-1/image',
        alt: 'Banner layanan terbaru',
        title: 'Layanan terbaru',
        description: 'Informasi layanan resmi.',
      }],
    });

    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const hero = screen.getByRole('region', { name: 'Slideshow gambar beranda' });
    await waitFor(() => expect(screen.getAllByAltText('Banner layanan terbaru')).toHaveLength(3));
    const banner = screen.getAllByAltText('Banner layanan terbaru')[1];
    expect(banner).toHaveAttribute('src', '/api/v1/landing-page-slides/slide-1/image');
    expect(banner).toHaveClass('object-cover');
    expect(within(hero).getByRole('heading', { name: 'Layanan terbaru' })).toBeInTheDocument();
  });

  it('mengunduh gambar slide aktif dulu, lalu hanya slide di kiri dan kanannya', async () => {
    publicApi.getLandingPageSlides.mockResolvedValueOnce({
      success: true,
      data: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, src: `/slide-${id}.webp`, alt: `Slide ${id}` })),
    });
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const hero = screen.getByRole('region', { name: 'Slideshow gambar beranda' });
    const images = () => within(hero).queryAllByRole('img', { hidden: true });
    const sources = () => [...new Set(images().map((image) => image.getAttribute('src')))].sort();

    expect(sources()).toEqual([]);
    await waitFor(() => expect(sources()).toEqual(['/slide-a.webp']));
    fireEvent.load(images()[0]);
    expect(sources()).toEqual(['/slide-a.webp', '/slide-b.webp', '/slide-e.webp']);
    fireEvent.click(within(hero).getByRole('button', { name: 'Slide berikutnya' }));
    expect(sources()).toEqual(['/slide-a.webp', '/slide-b.webp', '/slide-c.webp']);
  });

  it('memasang peta persebaran hanya saat hampir terlihat', async () => {
    const observers = [];
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback) {
        this.callback = callback;
        observers.push(this);
      }

      observe(target) {
        this.target = target;
      }

      disconnect() {}
    });
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const mapHeading = { name: /Peta Persebaran Penerbit/ };
    const mapObserver = observers.find(({ target }) => target.textContent.includes('Memuat peta persebaran'));
    act(() => mapObserver.callback([{ isIntersecting: false }]));
    expect(screen.queryByRole('heading', mapHeading)).not.toBeInTheDocument();
    act(() => mapObserver.callback([{ isIntersecting: true }]));
    expect(await screen.findByRole('heading', mapHeading)).toBeInTheDocument();
  });

  it('keeps an accessible hero heading and supports circular controls and 10-second autoplay', () => {
    vi.useFakeTimers();

    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const hero = screen.getByRole('region', { name: 'Slideshow gambar beranda' });
    const previousButton = within(hero).getByRole('button', { name: 'Slide sebelumnya' });
    const nextButton = within(hero).getByRole('button', { name: 'Slide berikutnya' });
    const track = hero.querySelector('[data-hero-track]');
    const slideOneHeading = () =>
      within(hero).queryByRole('heading', { name: 'Layanan Surat Tanda Tashih Al-Qur’an' });
    const finishTransition = () => fireEvent.transitionEnd(track);

    expect(slideOneHeading()).toBeInTheDocument();
    fireEvent.click(nextButton);
    expect(track.style.transform).toBe('translateX(-50%)');
    expect(slideOneHeading()).toBeInTheDocument();

    fireEvent.click(nextButton);
    expect(track.style.transform).toBe('translateX(-50%)');
    finishTransition();
    expect(track.style.transform).toBe('translateX(-75%)');
    finishTransition();
    expect(track.style.transform).toBe('translateX(-25%)');
    act(() => {
      vi.advanceTimersByTime(32);
    });
    expect(slideOneHeading()).toBeInTheDocument();

    fireEvent.click(previousButton);
    expect(track.style.transform).toBe('translateX(-0%)');
    finishTransition();
    expect(track.style.transform).toBe('translateX(-50%)');
    act(() => {
      vi.advanceTimersByTime(32);
    });
    expect(slideOneHeading()).toBeInTheDocument();

    fireEvent.click(nextButton);
    expect(track.style.transform).toBe('translateX(-75%)');
    finishTransition();
    expect(track.style.transform).toBe('translateX(-25%)');
    act(() => {
      vi.advanceTimersByTime(32);
    });
    expect(slideOneHeading()).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(track.style.transform).toBe('translateX(-50%)');
    expect(slideOneHeading()).toBeInTheDocument();
  });

  it('preserves the remaining autoplay time while navigating away from Beranda', () => {
    vi.useFakeTimers();

    render(
      <MemoryRouter initialEntries={['/']}>
        <nav aria-label="Test route controls">
          <Link to="/informasi">Test ke Informasi</Link>
          <Link to="/">Test ke Beranda</Link>
        </nav>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/informasi" element={<h1>Informasi</h1>} />
        </Routes>
      </MemoryRouter>
    );

    let hero = screen.getByRole('region', { name: 'Slideshow gambar beranda' });
    const track = hero.querySelector('[data-hero-track]');

    fireEvent.click(within(hero).getByRole('button', { name: 'Slide berikutnya' }));
    fireEvent.transitionEnd(track);
    act(() => {
      vi.advanceTimersByTime(4000);
    });

    fireEvent.click(screen.getByRole('link', { name: 'Test ke Informasi' }));
    act(() => {
      vi.advanceTimersByTime(60000);
    });
    expect(screen.getByRole('heading', { name: 'Informasi' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Test ke Beranda' }));
    hero = screen.getByRole('region', { name: 'Slideshow gambar beranda' });
    const resumedTrack = hero.querySelector('[data-hero-track]');
    expect(resumedTrack.style.transform).toBe('translateX(-25%)');

    act(() => {
      vi.advanceTimersByTime(5999);
    });
    expect(resumedTrack.style.transform).toBe('translateX(-25%)');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(resumedTrack.style.transform).toBe('translateX(-50%)');
  });

  it('pauses autoplay while the browser tab is hidden and resumes the remaining time', () => {
    vi.useFakeTimers();
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const hero = screen.getByRole('region', { name: 'Slideshow gambar beranda' });
    const track = hero.querySelector('[data-hero-track]');

    fireEvent.click(within(hero).getByRole('button', { name: 'Slide berikutnya' }));
    fireEvent.transitionEnd(track);
    act(() => {
      vi.advanceTimersByTime(4000);
    });

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    fireEvent(document, new Event('visibilitychange'));
    act(() => {
      vi.advanceTimersByTime(60000);
    });
    expect(track.style.transform).toBe('translateX(-50%)');

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    fireEvent(document, new Event('visibilitychange'));
    act(() => {
      vi.advanceTimersByTime(5999);
    });
    expect(track.style.transform).toBe('translateX(-50%)');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(track.style.transform).toBe('translateX(-75%)');

  });

  it('pauses autoplay while the hero is outside the viewport', () => {
    vi.useFakeTimers();
    const observers = [];
    class TestIntersectionObserver {
      constructor(callback) {
        this.callback = callback;
        observers.push(this);
      }

      observe(target) {
        this.target = target;
      }

      disconnect() {}
    }

    vi.stubGlobal('IntersectionObserver', TestIntersectionObserver);
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const hero = screen.getByRole('region', { name: 'Slideshow gambar beranda' });
    const track = hero.querySelector('[data-hero-track]');
    const heroObserver = observers.find((observer) => observer.target === hero);

    fireEvent.click(within(hero).getByRole('button', { name: 'Slide berikutnya' }));
    fireEvent.transitionEnd(track);

    act(() => {
      heroObserver.callback([{ target: hero, isIntersecting: true }]);
      vi.advanceTimersByTime(4000);
      heroObserver.callback([{ target: hero, isIntersecting: false }]);
      vi.advanceTimersByTime(60000);
    });
    expect(track.style.transform).toBe('translateX(-50%)');

    act(() => {
      heroObserver.callback([{ target: hero, isIntersecting: true }]);
      vi.advanceTimersByTime(5999);
    });
    expect(track.style.transform).toBe('translateX(-50%)');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(track.style.transform).toBe('translateX(-75%)');
  });

  it('adds the About Us information above the retained footer links', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const footer = screen.getByRole('contentinfo');
    const aboutSection = within(footer).getByRole('region', { name: 'TENTANG KAMI' });
    const columns = footer.firstElementChild;
    const identityColumn = columns.children[0];
    const mapColumn = columns.children[1];

    expect(footer).toHaveClass('bg-brand-950', 'text-white');
    expect(columns).toHaveClass('lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,1.7fr)]');
    expect(identityColumn.querySelector('img')).toHaveAttribute('alt', 'Logo Tashih LPMQ');
    expect(identityColumn.querySelector('img').src).toContain('logo-lpmq1.webp');
    const lpmqLogo = within(identityColumn).getByRole('img', { name: 'Logo LPMQ Kementerian Agama' });
    expect(lpmqLogo.parentElement).toBe(identityColumn.querySelector('img').parentElement);
    expect(lpmqLogo.parentElement.nextElementSibling).toBe(identityColumn.querySelector('address'));
    expect(identityColumn.querySelector('address').nextElementSibling).toHaveAttribute(
      'class',
      expect.stringContaining('flex')
    );
    expect(mapColumn.querySelector('iframe')).toHaveClass('h-44', 'w-full');
    expect(mapColumn.querySelector('iframe').parentElement).toHaveClass(
      'max-w-[340px]',
      'overflow-hidden',
      'rounded-xl'
    );
    expect(aboutSection).toHaveClass('md:col-span-2', 'lg:col-span-1');
    expect(aboutSection.querySelector('#about-us-title')).toHaveClass('text-brand-300');
    expect(aboutSection.querySelector('#about-us-title').nextElementSibling).toHaveClass(
      'text-white/85'
    );
    expect(
      within(mapColumn).getByTitle(
        "Peta lokasi Lajnah Pentashihan Mushaf Al-Qur'an di Gedung Bayt Al-Qur'an, TMII"
      )
    ).toHaveAttribute('loading', 'lazy');
    expect(
      within(identityColumn).getByText("Gedung Bayt Al-Qur'an & Museum Istiqlal")
    ).toBeInTheDocument();
    expect(within(identityColumn).getByText('Jalan Raya TMII Pintu I Jakarta Timur 13560')).toBeInTheDocument();
    expect(within(identityColumn).getByText('Telp: (021) 8416468 - 8416466')).toBeInTheDocument();
    expect(within(identityColumn).getByText('Faks: (021) 8416468')).toBeInTheDocument();
    expect(
      within(identityColumn).getByText('Narahubung Layanan Pentashihan: +628111997125')
    ).toBeInTheDocument();
    expect(aboutSection).toHaveTextContent(
      "Ini adalah website Layanan Tashih Online Lajnah Pentashihan Mushaf Al-Qur'an Badan Moderasi Beragama dan Pengembangan Sumber Daya Manusia Kementerian Agama Republik Indonesia."
    );
    expect(aboutSection).toHaveTextContent(
      "Melalui website ini, perusahaan penerbit, Lembaga Pemerintah, dan Yayasan dapat mengajukan permohonan Surat Tanda Tashih dan/atau Surat Izin Edar untuk mushaf Al-Qur'an yang akan diedarkan di Indonesia."
    );
    expect(aboutSection).toHaveTextContent(
      "Melalui website ini, masyarakat dapat melaporkan aduan seputar mushaf Al-Qur'an dan mengecek Surat Tanda Tashih mushaf Al-Qur'an."
    );
    expect(within(footer).getByRole('link', { name: 'Regulasi' })).toHaveAttribute(
      'href',
      '/informasi/regulasi-penerbit-mushaf'
    );
    expect(within(footer).getByRole('link', { name: 'Pengaduan' })).toHaveAttribute(
      'href',
      '/pengaduan/kesalahan-cetak-mushaf'
    );
    expect(within(footer).getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '/faq');
    expect(within(footer).getByRole('link', { name: 'Kebijakan Privasi' })).toHaveAttribute(
      'href',
      '/kebijakan-privasi'
    );
    expect(within(footer).getByRole('link', { name: 'Portal Penerbit' })).toHaveAttribute(
      'href',
      '/login'
    );
    expect(footer.lastElementChild).toHaveClass('border-t', 'border-white/20');
  });

  it('renders Layanan Pentashihan section with three service cards and decoupled navbar submenus', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    // Judul & deskripsi section
    expect(screen.getByRole('heading', { name: /Layanan Pentashihan/i })).toBeInTheDocument();
    expect(screen.getByText('Anda dapat memilih beberapa layanan pentashihan')).toBeInTheDocument();

    // Tiga kartu layanan tanpa deskripsi tambahan
    const card1 = screen.getByText("Pendaftaran Mushaf Al-Qur'an");
    const card2 = screen.getByText('Pengecekan Tanda Tashih');
    const card3 = screen.getByText("Pencarian Mushaf Al-Qur'an");
    expect(card1).toBeInTheDocument();
    expect(card2).toBeInTheDocument();
    expect(card3).toBeInTheDocument();
    expect(card2.closest('a')).toHaveAttribute('href', '/cek-tanda-tashih');
    expect(card3.closest('a')).toHaveAttribute('href', '/cek-tanda-tashih?category=mushaf');
    [card1, card2, card3].forEach((title) => {
      const card = title.closest('.group');
      expect(card).toHaveClass(
        'bg-white',
        'border-lpmq-border',
        'hover:bg-lpmq-soft',
        'hover:border-lpmq-green',
        'group-active:bg-lpmq-green',
        'group-active:border-lpmq-green',
        'duration-300'
      );
      expect(card.querySelector('.w-12.h-12')).toHaveClass(
        'bg-lpmq-soft',
        'text-lpmq-green',
        'group-hover:ring-lpmq-accent',
        'group-active:bg-lpmq-green',
        'group-active:text-white'
      );
      expect(title).toHaveClass('text-ink', 'group-hover:text-lpmq-green', 'group-active:text-white');
    });

    // Kartu 1 memiliki tautan ke /login
    const linkPendaftaran = screen.getByRole('link', { name: /Pendaftaran Mushaf Al-Qur'an/i });
    expect(linkPendaftaran).toHaveAttribute('href', '/login');

    // Konten lama section 2 sudah tidak ada
    expect(screen.queryByText('Naskah yang Wajib Ditashih')).not.toBeInTheDocument();
    expect(screen.queryByText('Dokumen Persyaratan')).not.toBeInTheDocument();
    expect(screen.queryByText('Standar Waktu Layanan (SLA)')).not.toBeInTheDocument();

    const infoSubmenus = [
      ["Regulasi Penerbit Mushaf Al-Qur'an", '/informasi/regulasi-penerbit-mushaf'],
      ['Panduan Permohonan Surat Tanda Tashih/Izin Edar', '/informasi/panduan-permohonan-surat-tanda-tashih'],
      ['SOP Pelayanan Surat Tanda Tashih', '/informasi/sop-pelayanan-surat-tanda-tashih'],
      ["Direktori Penerbit Mushaf Al-Qur'an", '/informasi/direktori-penerbit-mushaf'],
      ['Hasil Survei Pelayanan Surat Tanda Tashih', '/informasi/survei-ikm-ipak-pelayanan-surat-tanda-tashih'],
      ['Siaran Pers', '/informasi/siaran-pers'],
      ['Unduh Dokumen Seputar Pelayanan Surat Tanda Tashih/Izin Edar', '/informasi/unduh-dokumen-pelayanan-surat-tanda-tashih'],
    ];
    infoSubmenus.forEach(([label, href]) => {
      const submenu = screen.getAllByText(label)[0];
      expect(submenu).toBeInTheDocument();
      expect(submenu.closest('a')).toHaveAttribute('href', href);
    });
  });

  it('renders Informasi Pelayanan section with text maklumat, social links, statistics, and values', async () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    // Heading dan teks maklumat verbatim
    expect(screen.getByRole('heading', { level: 2, name: /Informasi Pelayanan/ })).toBeInTheDocument();
    expect(
      await screen.findByText(
        /Dengan ini kami menyatakan sanggup menyelenggarakan pelayanan sesuai standar pelayanan yang telah ditetapkan/i
      )
    ).toBeInTheDocument();

    // Kartu Visi, Misi, Motto
    expect(await screen.findByText('Visi')).toBeInTheDocument();
    expect(await screen.findByText(/Terwujudnya mushaf Al-Qur’an yang sahih dan mudah dibaca/i)).toBeInTheDocument();
    expect(await screen.findByText('Misi')).toBeInTheDocument();
    expect(await screen.findByText(/Menjaga kesahihan mushaf Al-Qur’an/i)).toBeInTheDocument();
    expect(await screen.findByText('Motto')).toBeInTheDocument();
    expect(await screen.findByText(/Sahih Melayani/i)).toBeInTheDocument();

    // Tiga kartu statistik dinamis & tanggal pembaruan data
    expect(await screen.findByText('100')).toBeInTheDocument();
    expect(screen.getByText('Surat Tanda Tashih Diterbitkan')).toBeInTheDocument();
    expect(screen.getByText('99')).toBeInTheDocument();
    expect(screen.getByText("Penerbit Mushaf Al-Qur'an")).toBeInTheDocument();
    expect(screen.getByText('53')).toBeInTheDocument();
    expect(screen.getByText("Pentashih Mushaf Al-Qur'an")).toBeInTheDocument();
    expect(screen.getByText(`Data diambil per tanggal: ${formatStatisticsDate(new Date())}`)).toBeInTheDocument();

    // Tautan media sosial resmi dipindahkan ke footer.
    const footer = screen.getByRole('contentinfo');
    const infoSection = screen.getByRole('region', { name: 'Informasi Pelayanan' });
    const ytLink = screen.getByRole('link', { name: /Kanal YouTube Resmi LPMQ/i });
    expect(ytLink).toHaveAttribute('href', 'https://www.youtube.com/@LajnahKemenag');
    expect(ytLink).toHaveAttribute('target', '_blank');
    expect(footer.contains(ytLink)).toBe(true);
    expect(infoSection.contains(ytLink)).toBe(false);

    const xLink = screen.getByRole('link', { name: /Akun X Resmi LPMQ/i });
    expect(xLink).toHaveAttribute('href', 'https://x.com/LPMQKemenagRI');
    expect(xLink).toHaveAttribute('target', '_blank');
    expect(footer.contains(xLink)).toBe(true);
    expect(infoSection.contains(xLink)).toBe(false);

    const igLink = screen.getByRole('link', { name: /Akun Instagram Resmi LPMQ/i });
    expect(igLink).toHaveAttribute('href', 'https://www.instagram.com/lpmq_kemenag_ri');
    expect(igLink).toHaveAttribute('target', '_blank');
    expect(footer.contains(igLink)).toBe(true);
    expect(infoSection.contains(igLink)).toBe(false);

    const fbLink = screen.getByRole('link', { name: /Akun Facebook Resmi LPMQ/i });
    expect(fbLink).toHaveAttribute('href', 'https://www.facebook.com/LPMQKemenagRI/');
    expect(fbLink).toHaveAttribute('target', '_blank');
    expect(footer.contains(fbLink)).toBe(true);
    expect(infoSection.contains(fbLink)).toBe(false);
  });

  it('uses the latest public Maklumat Pelayanan content and hides it when unpublished', async () => {
    const getContent = vi.spyOn(publicApi, 'getLandingPageServiceContent').mockResolvedValue({
      success: true,
      data: {
        title: 'Maklumat Layanan Terbaru',
        statement: 'Pernyataan yang dikelola admin.',
        vision_title: 'Visi Baru',
        vision_content: 'Visi terbaru.',
        mission_title: 'Misi Baru',
        mission_content: 'Misi terbaru.',
        motto_title: 'Motto Baru',
        motto_content: 'Motto terbaru.',
      },
    });

    const { rerender } = render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: /Maklumat Layanan Terbaru/ })).toBeInTheDocument();
    expect(screen.getByText('Pernyataan yang dikelola admin.')).toBeInTheDocument();
    expect(screen.getByText('Visi terbaru.')).toBeInTheDocument();

    getContent.mockResolvedValueOnce({ success: true, data: null });
    fireEvent.focus(window);
    await waitFor(() => expect(getContent).toHaveBeenCalledTimes(2));
    rerender(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Informasi Pelayanan' })).not.toBeInTheDocument());
  });

  it('menampilkan angka 0 pada ketiga kartu jika data statistik kosong, null, undefined, atau NaN', async () => {
    vi.spyOn(publicApi, 'getStatistics').mockResolvedValueOnce({
      success: true,
      data: {
        stt_issued: null,
        publishers: undefined,
        pentashih: 'invalid_number',
      },
    });

    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Surat Tanda Tashih Diterbitkan')).toBeInTheDocument();
    expect(screen.getByText("Penerbit Mushaf Al-Qur'an")).toBeInTheDocument();
    expect(screen.getByText("Pentashih Mushaf Al-Qur'an")).toBeInTheDocument();

    // Seluruh kartu harus menampilkan angka 0, bukan null, undefined, atau NaN
    const zeroElements = await screen.findAllByText('0');
    expect(zeroElements.length).toBeGreaterThanOrEqual(3);
    expect(screen.queryByText('NaN')).not.toBeInTheDocument();
    expect(screen.queryByText('null')).not.toBeInTheDocument();
    expect(screen.queryByText('undefined')).not.toBeInTheDocument();
  });

  it('memperbarui angka ketiga kartu secara otomatis (real-time) saat DATA_MUTATED_EVENT dipicu', async () => {
    const statsMock = vi.spyOn(publicApi, 'getStatistics');
    statsMock.mockResolvedValueOnce({
      success: true,
      data: { stt_issued: 5, publishers: 10, pentashih: 15 },
    });

    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('5')).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();
    expect(screen.getByText('15')).toBeInTheDocument();

    // Simulasikan ada STT baru terbit dan mutasi data pengguna
    statsMock.mockResolvedValueOnce({
      success: true,
      data: { stt_issued: 6, publishers: 11, pentashih: 16 },
    });

    act(() => {
      window.dispatchEvent(new CustomEvent(DATA_MUTATED_EVENT));
    });

    expect(await screen.findByText('6')).toBeInTheDocument();
    expect(screen.getByText('11')).toBeInTheDocument();
    expect(screen.getByText('16')).toBeInTheDocument();
  });

  it('slides the hero horizontally every ten seconds and cycles back to the first image', () => {
    vi.useFakeTimers();
    const { unmount } = render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const hero = screen.getByRole('region', { name: 'Slideshow gambar beranda' });
    const track = hero.querySelector('[data-hero-track]');
    expect(track.style.transform).toBe('translateX(-25%)');

    fireEvent.click(within(hero).getByRole('button', { name: 'Slide berikutnya' }));
    fireEvent.transitionEnd(track);
    fireEvent.click(within(hero).getByRole('button', { name: 'Slide sebelumnya' }));
    fireEvent.transitionEnd(track);

    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(track.style.transform).toBe('translateX(-50%)');

    fireEvent.transitionEnd(track);
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(track.style.transform).toBe('translateX(-75%)');
    fireEvent.transitionEnd(track, { propertyName: 'transform' });
    expect(track.style.transform).toBe('translateX(-25%)');

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
