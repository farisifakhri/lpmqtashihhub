import React, { Suspense, lazy, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Search,
  FileCheck2,
  Building2,
  Target,
  List,
  Quote,
  FileCheck,
  FilePlus,
  Users,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PublicHeader } from '@/components/public/PublicHeader';
import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicAppPromotion } from '@/components/public/PublicAppPromotion';
import { publicApi } from '@/api/public.api';
import { quickLinkIcon } from './quick-link-icons';
import { DATA_MUTATED_EVENT } from '@/api/client';
import heroImageFirst from '@/assets/hero-beranda.webp';
import heroImageSecond from '@/assets/berandakii.webp';

const DistributionMap = lazy(() => import('./DistributionMap'));
const SurveyHighlights = lazy(() => import('./SurveyHighlights'));

export const parseStatisticCount = (val) => {
  if (val === null || val === undefined) return 0;
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? Math.floor(num) : 0;
};

export const formatStatisticsDate = (date = new Date()) => {
  const parsed = date instanceof Date ? date : new Date(date);
  const target = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return target.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
};

const pentashihanServices = [
  {
    title: "Pendaftaran Mushaf Al-Qur'an",
    icon: FilePlus,
    href: '/login',
    isInternal: true,
  },
  {
    title: 'Pengecekan Tanda Tashih',
    icon: FileCheck2,
    href: '/cek-tanda-tashih',
    isInternal: true,
  },
  {
    title: "Pencarian Mushaf Al-Qur'an",
    icon: Search,
    href: null,
    isInternal: false,
  },
];

// Dipakai hanya bila API pintasan gagal dimuat; sumber sebenarnya ada di
// tabel landing_page_quick_links yang diatur admin.
const FALLBACK_QUICK_LINKS = [
  { id: 'fallback-login', title: 'Login Penerbit', description: 'Masuk ke portal akun resmi penerbit mushaf', href: '/login', icon: 'LogIn', open_new_tab: false },
  { id: 'fallback-register', title: 'Pendaftaran Penerbit', description: 'Registrasi akun perorangan atau lembaga penerbit', href: '/register', icon: 'UserPlus', open_new_tab: false },
  { id: 'fallback-alur', title: 'Alur Pelayanan', description: 'Panduan 6 tahapan proses penerbitan STT resmi', href: '#informasi-pelayanan', icon: 'Clock', open_new_tab: false },
  { id: 'fallback-prosedur', title: 'Prosedur Pelayanan', description: 'Tata cara dan SOP pengajuan naskah Al-Qur\'an', href: '#informasi-pelayanan', icon: 'BookOpen', open_new_tab: false },
  { id: 'fallback-standar', title: 'Standar Pelayanan', description: 'Maklumat mutu, jangka waktu SLA, dan tarif PNBP', href: '#informasi-pelayanan', icon: 'ShieldCheck', open_new_tab: false },
  { id: 'fallback-cek', title: 'Cek Keaslian STT', description: 'Unggah PDF STT untuk dicocokkan dengan arsip resmi LPMQ', href: '/cek-tanda-tashih', icon: 'FileSearch', open_new_tab: true },
];

const fallbackHeroSlides = [
  { src: heroImageFirst, alt: 'Layanan Surat Tanda Tashih Al-Qur’an' },
  { src: heroImageSecond, alt: 'Gambar kedua slideshow beranda LPMQ' },
];

const HERO_SLIDE_INTERVAL_MS = 10000;
let heroSlideRemainingMs = HERO_SLIDE_INTERVAL_MS;

const StatCounter = ({ target, isVisible, duration = 1600 }) => {
  const numericTarget = parseStatisticCount(target);
  const isTestEnv = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const [count, setCount] = useState(() => {
    if (isTestEnv || prefersReduced || typeof window === 'undefined' || typeof window.IntersectionObserver === 'undefined') {
      return numericTarget;
    }
    return 0;
  });

  useEffect(() => {
    if (isTestEnv || prefersReduced) {
      setCount((prev) => (prev !== numericTarget ? numericTarget : prev));
      return;
    }

    if (!isVisible) {
      if (typeof window === 'undefined' || typeof window.IntersectionObserver === 'undefined') {
        setCount((prev) => (prev !== numericTarget ? numericTarget : prev));
      }
      return;
    }

    let startTime = null;
    let animationFrameId;

    const animate = (timestamp) => {
      if (!startTime) startTime = timestamp;
      const elapsed = timestamp - startTime;
      const progress = Math.min(elapsed / duration, 1);

      // Easing out cubic: berhitung cepat di awal lalu melambat secara proporsional dan presisi
      const easedProgress = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(easedProgress * numericTarget);

      setCount(current);

      if (progress < 1) {
        animationFrameId = requestAnimationFrame(animate);
      } else {
        setCount(numericTarget);
      }
    };

    animationFrameId = requestAnimationFrame(animate);

    return () => {
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [isVisible, numericTarget, duration, isTestEnv, prefersReduced]);

  if (isTestEnv) {
    return <>{numericTarget}</>;
  }

  return <>{count}</>;
};

export const LandingPage = ({ initialStatistics } = {}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const isLandingRoute = location.pathname === '/' || location.pathname === '/landing';
  const [isNavigating, setIsNavigating] = useState(false);
  const [heroSlides, setHeroSlides] = useState(fallbackHeroSlides);
  const [heroTrackIndex, setHeroTrackIndex] = useState(1);
  const [isHeroTrackTransitionEnabled, setIsHeroTrackTransitionEnabled] = useState(true);
  const isHeroTrackTransitioningRef = useRef(false);
  const pendingHeroDirectionsRef = useRef([]);
  const heroSectionRef = useRef(null);
  const heroTimerRef = useRef(null);
  const heroTimerDeadlineRef = useRef(null);
  const heroTimerRemainingRef = useRef(heroSlideRemainingMs);
  const heroTimerControlsRef = useRef(null);
  const statsRef = useRef(null);
  const [statsVisible, setStatsVisible] = useState(false);
  const extendedHeroSlides = useMemo(() => [
    { ...heroSlides[heroSlides.length - 1], slideIndex: heroSlides.length - 1, isClone: true },
    ...heroSlides.map((slide, slideIndex) => ({ ...slide, slideIndex, isClone: false })),
    { ...heroSlides[0], slideIndex: 0, isClone: true },
  ], [heroSlides]);
  const activeHeroSlide = (heroTrackIndex - 1 + heroSlides.length) % heroSlides.length;

  useEffect(() => {
    let active = true;
    publicApi.getLandingPageSlides().then((response) => {
      if (active && response.data?.length) {
        setHeroSlides(response.data);
        setHeroTrackIndex(1);
      }
    }).catch((error) => {
      console.warn('Gagal memuat slideshow beranda:', error.message);
    });
    return () => {
      active = false;
    };
  }, []);

  // Pintasan Akses Menu Cepat diatur admin; konstanta lokal hanya cadangan saat API gagal.
  const [quickLinks, setQuickLinks] = useState(FALLBACK_QUICK_LINKS);

  useEffect(() => {
    let active = true;
    publicApi.getLandingPageQuickLinks().then((response) => {
      if (active && response.data?.length) setQuickLinks(response.data);
    }).catch((error) => {
      console.warn('Gagal memuat pintasan beranda:', error.message);
    });
    return () => {
      active = false;
    };
  }, []);

  const [rawStats, setRawStats] = useState(() => ({
    stt_issued: initialStatistics?.stt_issued ?? initialStatistics?.sttIssued ?? (initialStatistics?.stt !== undefined ? initialStatistics.stt : null),
    publishers: initialStatistics?.publishers ?? initialStatistics?.publishersCount ?? null,
    pentashih: initialStatistics?.pentashih ?? initialStatistics?.pentashihCount ?? null,
  }));
  const [statsDate, setStatsDate] = useState(() => new Date());
  const [serviceContent, setServiceContent] = useState(null);
  const [serviceContentStatus, setServiceContentStatus] = useState('loading');

  const fetchServiceContent = useCallback(async () => {
    try {
      const response = await publicApi.getLandingPageServiceContent();
      setServiceContent(response?.data ?? null);
      setServiceContentStatus('loaded');
    } catch (error) {
      console.warn('Gagal memuat Maklumat Pelayanan:', error.message);
      setServiceContentStatus('error');
    }
  }, []);

  const fetchStatistics = useCallback(async () => {
    try {
      const res = await publicApi.getStatistics();
      if (res?.data) {
        setRawStats({
          stt_issued: res.data.stt_issued ?? res.data.sttIssued ?? 0,
          publishers: res.data.publishers ?? res.data.publishersCount ?? 0,
          pentashih: res.data.pentashih ?? res.data.pentashihCount ?? 0,
        });
        setStatsDate(res.data.updated_at ? new Date(res.data.updated_at) : new Date());
      }
    } catch {
      // Pada kegagalan koneksi atau error API, pertahankan nilai atau fallback ke 0
    }
  }, []);

  const serviceValues = useMemo(() => serviceContent ? [
    { title: serviceContent.vision_title, desc: serviceContent.vision_content, icon: Target },
    { title: serviceContent.mission_title, desc: serviceContent.mission_content, icon: List },
    { title: serviceContent.motto_title, desc: serviceContent.motto_content, icon: Quote },
  ] : [
    { icon: Target },
    { icon: List },
    { icon: Quote },
  ], [serviceContent]);

  useEffect(() => {
    fetchStatistics();
    fetchServiceContent();

    const handleMutation = () => {
      fetchStatistics();
      fetchServiceContent();
    };
    const handleFocus = () => {
      fetchStatistics();
      fetchServiceContent();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchStatistics();
        fetchServiceContent();
      }
    };

    window.addEventListener(DATA_MUTATED_EVENT, handleMutation);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const interval = setInterval(fetchStatistics, 30_000);

    return () => {
      window.removeEventListener(DATA_MUTATED_EVENT, handleMutation);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(interval);
    };
  }, [fetchStatistics, fetchServiceContent]);

  const serviceStatistics = useMemo(
    () => [
      {
        count: parseStatisticCount(rawStats.stt_issued),
        label: 'Surat Tanda Tashih Diterbitkan',
        icon: FileCheck,
      },
      {
        count: parseStatisticCount(rawStats.publishers),
        label: "Penerbit Mushaf Al-Qur'an",
        icon: Building2,
      },
      {
        count: parseStatisticCount(rawStats.pentashih),
        label: "Pentashih Mushaf Al-Qur'an",
        icon: Users,
      },
    ],
    [rawStats]
  );

  const navigateHeroSlide = useCallback((direction) => {
    heroTimerRemainingRef.current = HERO_SLIDE_INTERVAL_MS;
    heroSlideRemainingMs = HERO_SLIDE_INTERVAL_MS;
    heroTimerControlsRef.current?.restart();

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setHeroTrackIndex((currentIndex) => {
        const nextIndex = currentIndex + direction;
        if (nextIndex === 0) return heroSlides.length;
        if (nextIndex === heroSlides.length + 1) return 1;
        return nextIndex;
      });
      return;
    }

    if (isHeroTrackTransitioningRef.current) {
      pendingHeroDirectionsRef.current.push(direction);
      return;
    }

    isHeroTrackTransitioningRef.current = true;
    setHeroTrackIndex((currentIndex) => currentIndex + direction);
  }, [heroSlides.length]);

  useEffect(() => {
    let isHeroVisible = true;

    const pauseTimer = () => {
      if (heroTimerRef.current !== null) {
        window.clearTimeout(heroTimerRef.current);
        heroTimerRef.current = null;
        if (heroTimerDeadlineRef.current !== null) {
          heroTimerRemainingRef.current = Math.max(
            0,
            heroTimerDeadlineRef.current - Date.now()
          );
          heroSlideRemainingMs = heroTimerRemainingRef.current;
        }
      }
      heroTimerDeadlineRef.current = null;
    };

    const startTimer = (delay = heroTimerRemainingRef.current) => {
      if (
        !isLandingRoute ||
        !isHeroVisible ||
        document.visibilityState === 'hidden'
      ) {
        return;
      }

      if (heroTimerRef.current !== null) return;

      heroTimerRemainingRef.current = delay;
      heroSlideRemainingMs = delay;
      heroTimerDeadlineRef.current = Date.now() + delay;
      heroTimerRef.current = window.setTimeout(() => {
        heroTimerRef.current = null;
        heroTimerDeadlineRef.current = null;
        navigateHeroSlide(1);
      }, delay);
    };

    const restartTimer = () => {
      pauseTimer();
      heroTimerRemainingRef.current = HERO_SLIDE_INTERVAL_MS;
      heroSlideRemainingMs = HERO_SLIDE_INTERVAL_MS;
      startTimer(HERO_SLIDE_INTERVAL_MS);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        pauseTimer();
      } else {
        startTimer();
      }
    };

    let heroObserver;
    if (typeof window.IntersectionObserver !== 'undefined' && heroSectionRef.current) {
      isHeroVisible = false;
      heroObserver = new IntersectionObserver(([entry]) => {
        if (!entry) return;
        isHeroVisible = entry.isIntersecting;
        if (isHeroVisible) {
          startTimer();
        } else {
          pauseTimer();
        }
      });
      heroObserver.observe(heroSectionRef.current);
    }

    heroTimerControlsRef.current = { restart: restartTimer };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    startTimer();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      heroObserver?.disconnect();
      pauseTimer();
      if (heroTimerControlsRef.current?.restart === restartTimer) {
        heroTimerControlsRef.current = null;
      }
    };
  }, [isLandingRoute, navigateHeroSlide]);

  useEffect(() => {
    if (isHeroTrackTransitionEnabled) return undefined;

    let secondFrameId;
    const firstFrameId = window.requestAnimationFrame(() => {
      secondFrameId = window.requestAnimationFrame(() => {
        setIsHeroTrackTransitionEnabled(true);
        const nextDirection = pendingHeroDirectionsRef.current.shift();
        if (nextDirection === undefined) {
          isHeroTrackTransitioningRef.current = false;
        } else {
          setHeroTrackIndex((currentIndex) => currentIndex + nextDirection);
        }
      });
    });

    return () => {
      window.cancelAnimationFrame(firstFrameId);
      if (secondFrameId) window.cancelAnimationFrame(secondFrameId);
    };
  }, [isHeroTrackTransitionEnabled]);

  const handleHeroTrackTransitionEnd = (event) => {
    if (event.target !== event.currentTarget) return;

    if (heroTrackIndex === 0 || heroTrackIndex === heroSlides.length + 1) {
      setIsHeroTrackTransitionEnabled(false);
      setHeroTrackIndex(heroTrackIndex === 0 ? heroSlides.length : 1);
      return;
    }

    const nextDirection = pendingHeroDirectionsRef.current.shift();
    if (nextDirection === undefined) {
      isHeroTrackTransitioningRef.current = false;
    } else {
      setHeroTrackIndex((currentIndex) => currentIndex + nextDirection);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.IntersectionObserver === 'undefined') {
      setStatsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry && entry.isIntersecting) {
          setStatsVisible(true);
          observer.disconnect();
        }
      },
      {
        threshold: 0.15,
      }
    );

    const currentEl = statsRef.current;
    if (currentEl) {
      observer.observe(currentEl);
    }

    return () => {
      observer.disconnect();
    };
  }, []);

  const handleNavigate = (path, e) => {
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) {
      return;
    }
    if (e) {
      e.preventDefault();
    }
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      navigate(path);
      return;
    }

    setIsNavigating(true);
    setTimeout(() => {
      navigate(path);
    }, 280);
  };

  return (
    <>
      <div
        className={`public-landing-page min-h-screen w-full min-w-0 overflow-x-clip bg-canvas font-sans text-ink transition-opacity duration-300 ease-out animate-page-in ${
          isNavigating ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
      <PublicHeader handleNavigate={handleNavigate} logoHref="#beranda" />

      {/* Main Content */}
      <main className="mx-auto w-full min-w-0 max-w-[1400px] space-y-12 px-5 py-3 sm:px-8 lg:px-12 lg:py-4">
        {/* Section 1: Hero */}
        <div className="space-y-5">
        <section
          ref={heroSectionRef}
          id="beranda"
          className="relative isolate aspect-[1024/451] min-h-[clamp(120px,26vw,400px)] overflow-hidden rounded-[20px] bg-brand-950"
          aria-label="Slideshow gambar beranda"
          role="region"
        >
          <h1 className="sr-only">Layanan Surat Tanda Tashih Al-Qur’an</h1>
          <div
            data-hero-track
            className={`absolute inset-0 flex ${
              isHeroTrackTransitionEnabled
                ? 'transition-transform duration-[600ms] ease-in-out motion-reduce:transition-none'
                : 'transition-none'
            }`}
            style={{
              width: `${extendedHeroSlides.length * 100}%`,
              transform: `translateX(-${(heroTrackIndex * 100) / extendedHeroSlides.length}%)`,
            }}
            onTransitionEnd={handleHeroTrackTransitionEnd}
          >
            {extendedHeroSlides.map((slide, index) => (
              <div
                key={`${slide.src}-${index}`}
                aria-hidden={slide.isClone || activeHeroSlide !== slide.slideIndex}
                className="relative h-full shrink-0"
                style={{ flex: `0 0 ${100 / extendedHeroSlides.length}%` }}
              >
                <img
                  src={slide.src}
                  alt={slide.alt}
                  loading="eager"
                  decoding="async"
                  fetchPriority={index === 1 ? 'high' : 'low'}
                  className="absolute inset-0 h-full w-full object-cover object-center"
                />
                {(slide.title || slide.description) && (
                  <div className="absolute inset-0 z-20 flex items-center justify-start bg-gradient-to-r from-black/60 to-black/10 px-5 pb-12 pt-4 text-left sm:px-20 sm:py-10 lg:px-24">
                    <div className="w-full max-w-2xl">
                      {slide.title && (
                        <h2 className="line-clamp-2 text-lg font-bold leading-tight text-white sm:line-clamp-none sm:text-4xl lg:text-5xl">
                          {slide.title}
                        </h2>
                      )}
                      {slide.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-white sm:mt-5 sm:line-clamp-none sm:text-lg sm:leading-relaxed lg:text-xl">
                          {slide.description}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            aria-label="Slide sebelumnya"
            onClick={() => navigateHeroSlide(-1)}
            className="absolute bottom-2 right-14 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:bottom-auto sm:left-5 sm:right-auto sm:top-1/2 sm:h-11 sm:w-11 sm:-translate-y-1/2 sm:bg-black/35"
          >
            <ChevronLeft aria-hidden="true" className="h-6 w-6" />
          </button>
          <button
            type="button"
            aria-label="Slide berikutnya"
            onClick={() => navigateHeroSlide(1)}
            className="absolute bottom-2 right-2 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-black/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:bottom-auto sm:right-5 sm:top-1/2 sm:h-11 sm:w-11 sm:-translate-y-1/2 sm:bg-black/35"
          >
            <ChevronRight aria-hidden="true" className="h-6 w-6" />
          </button>
        </section>

        {/* Ajakan utama sebagai teks asli, supaya tetap terbaca di HP walau tulisan di dalam gambar banner mengecil. */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <p className="text-xl font-bold tracking-tight text-ink sm:text-2xl">Ajukan Surat Tanda Tashih secara daring</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted sm:text-base">
              Daftarkan naskah mushaf, pantau setiap tahap pentashihan, dan periksa keaslian surat di satu tempat.
            </p>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Link
              to="/login"
              onClick={(e) => handleNavigate('/login', e)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-lpmq-green px-6 text-sm font-semibold text-white transition-colors hover:bg-lpmq-dark"
            >
              Ajukan Sekarang <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/cek-dokumen"
              onClick={(e) => handleNavigate('/cek-dokumen', e)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-lpmq-green px-6 text-sm font-semibold text-lpmq-green transition-colors hover:bg-lpmq-soft"
            >
              Cek Keaslian Surat
            </Link>
          </div>
        </div>
        </div>

        {/* Quick Links Section: Akses Menu Cepat */}
        <section className="space-y-4" aria-label="Akses Menu Cepat">
          <div className="text-center pb-2">
            <span className="text-xs font-bold text-lpmq-green uppercase tracking-wider block mb-1">
              Pintasan Layanan
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-ink">
              Akses Menu Cepat
            </h2>
          </div>

          {/* Kartu dibatasi lebarnya lalu dipusatkan, sehingga jumlah kotak berapa pun tetap rapi di tengah. */}
          <div className="flex flex-wrap justify-center gap-4">
            {quickLinks.map((item) => {
              const Icon = quickLinkIcon(item.icon);
              // Rute aplikasi diawali "/"; anchor dan tautan luar tetap <a> biasa.
              const isInternal = item.href.startsWith('/') && !item.open_new_tab;
              const CardContent = (
                <>
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-10 h-10 rounded-xl bg-lpmq-soft border border-lpmq-border flex items-center justify-center text-lpmq-green group-hover:scale-105 transition-transform shadow-2xs">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="w-7 h-7 rounded-full bg-surface-subtle group-hover:bg-lpmq-green group-hover:text-white flex items-center justify-center text-lpmq-green transition-colors">
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-ink group-hover:text-lpmq-green transition-colors">
                      {item.title}
                    </h3>
                    {/* Deskripsi tersembunyi secara default dan hanya muncul saat kursor diarahkan (hover) */}
                    <div className="grid grid-rows-[0fr] group-hover:grid-rows-[1fr] group-focus-visible:grid-rows-[1fr] transition-all duration-300 ease-in-out opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                      <div className="overflow-hidden">
                        <p className="pt-1.5 text-xs text-ink-muted leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  </div>
                </>
              );

              const cardClasses =
                "group flex w-full min-w-0 flex-col justify-between rounded-2xl border border-line bg-surface p-5 shadow-2xs transition-all duration-200 hover:-translate-y-1 hover:border-lpmq-green/50 hover:bg-lpmq-soft hover:shadow-md sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.667rem)] xl:w-60";

              if (isInternal) {
                return (
                  <Link
                    key={item.id}
                    to={item.href}
                    onClick={(e) => handleNavigate(item.href, e)}
                    className={cardClasses}
                  >
                    {CardContent}
                  </Link>
                );
              }

              if (item.open_new_tab) {
                return <a key={item.id} href={item.href} target="_blank" rel="noopener noreferrer" className={cardClasses}>{CardContent}</a>;
              }

              return (
                <a key={item.id} href={item.href} className={cardClasses}>
                  {CardContent}
                </a>
              );
            })}
          </div>
        </section>

        {/* Section: Informasi Pelayanan (Maklumat Pelayanan) */}
        {serviceContentStatus === 'loaded' && !serviceContent ? null : <section
          id="informasi-pelayanan"
          aria-label="Informasi Pelayanan"
          className="rounded-2xl sm:rounded-3xl bg-surface p-6 sm:p-8 lg:p-10 border border-line shadow-xs"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            {/* Kolom Kiri: Maklumat Pelayanan, Statistik & Tanggal */}
            <div className="lg:col-span-7 flex flex-col space-y-6 sm:space-y-8">
              <div className="space-y-3">
                <h2
                  className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-lpmq-green tracking-tight"
                  aria-label={serviceContent ? `Informasi Pelayanan - ${serviceContent.title}` : 'Informasi Pelayanan'}
                >
                  {serviceContent?.title || (
                    <span aria-label="Memuat judul Maklumat Pelayanan" className="inline-block h-8 w-56 animate-pulse rounded bg-surface-subtle" />
                  )}
                </h2>
                <p className="text-xs sm:text-sm text-ink leading-relaxed">
                  {serviceContent?.statement || (
                    <span aria-label="Memuat pernyataan pelayanan" className="block h-10 animate-pulse rounded bg-surface-subtle" />
                  )}
                </p>
              </div>

              {/* Tiga Kartu Statistik / Tracker dengan Animasi Berhitung saat Terlihat */}
              <div ref={statsRef} className="space-y-3 pt-2">
                <div className="grid grid-cols-3 gap-2 sm:gap-6">
                  {serviceStatistics.map((stat, idx) => {
                    const IconComponent = stat.icon;
                    return (
                      <div
                        key={idx}
                        className="flex flex-col items-center text-center p-2 sm:p-3 space-y-2"
                      >
                        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-lpmq-green text-white flex items-center justify-center shadow-2xs">
                          <IconComponent className="w-6 h-6 stroke-[2.2]" />
                        </div>
                        <span className="text-2xl sm:text-3xl font-black text-ink tracking-tight">
                          <StatCounter target={stat.count} isVisible={statsVisible} />
                        </span>
                        <span className="text-2xs sm:text-xs font-semibold text-ink-muted leading-snug">
                          {stat.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Keterangan Tanggal Pembaruan Data Statistik */}
                <p className="text-2xs text-ink-muted text-center sm:text-left">
                  Data diambil per tanggal: {formatStatisticsDate(statsDate)}
                </p>
              </div>
            </div>

            {/* Kolom Kanan: Visi, Misi, dan Motto */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-4">
              {serviceValues.map((val, idx) => {
                const IconComponent = val.icon;
                return (
                  <div
                    key={idx}
                    className="flex-1 rounded-2xl bg-lpmq-green text-white p-5 sm:p-6 shadow-sm flex items-center gap-4 transition-all duration-200 hover:bg-lpmq-dark"
                  >
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-white/15 flex items-center justify-center shrink-0 text-white border border-white/20">
                      <IconComponent className="w-6 h-6 sm:w-7 sm:h-7 stroke-[2]" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-base sm:text-lg font-bold text-white tracking-wide">
                        {val.title || <span aria-label="Memuat judul" className="inline-block h-5 w-20 animate-pulse rounded bg-white/20" />}
                      </h3>
                      <p className="text-xs sm:text-sm text-white/90 leading-snug">
                        {val.desc || <span aria-label="Memuat isi" className="inline-block h-4 w-40 animate-pulse rounded bg-white/20" />}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>}

        {/* Section 2: Layanan Pentashihan */}
        <section id="layanan-pentashihan" className="rounded-2xl bg-surface p-6 sm:p-8 border border-line space-y-6">
          <div className="border-b border-line pb-4">
            {/* <span className="text-xs font-bold text-brand-fg uppercase tracking-wider">Layanan Utama</span> */}
            <h2 className="text-2xl font-black text-ink mt-1">Layanan Pentashihan</h2>
            <p className="text-xs sm:text-sm text-ink-muted mt-1">
              Anda dapat memilih beberapa layanan pentashihan
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-3">
            {pentashihanServices.map((service, idx) => {
              const IconComponent = service.icon;
              const hasRoute = Boolean(service.href);

              const cardContent = (
                <div className="p-6 rounded-2xl border border-lpmq-border bg-white hover:bg-lpmq-soft hover:border-lpmq-green group-active:bg-lpmq-green group-active:border-lpmq-green hover:shadow-sm transition-all duration-300 group flex flex-col justify-between min-h-[140px] h-full cursor-pointer">
                  <div className="w-12 h-12 rounded-xl bg-lpmq-soft text-lpmq-green flex items-center justify-center group-hover:ring-2 group-hover:ring-lpmq-accent group-hover:ring-offset-1 group-active:bg-lpmq-green group-active:text-white transition-all duration-300 shadow-2xs">
                    <IconComponent className="w-6 h-6 stroke-[2]" />
                  </div>
                  <div className="mt-5">
                    <h3 className="text-base font-bold text-ink group-hover:text-lpmq-green group-active:text-white transition-colors duration-300 leading-snug">
                      {service.title}
                    </h3>
                  </div>
                </div>
              );

              if (hasRoute && service.isInternal) {
                return (
                  <Link
                    key={idx}
                    to={service.href}
                    onClick={(e) => handleNavigate(service.href, e)}
                    className="group active:bg-lpmq-green active:border-lpmq-green block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lpmq-green rounded-2xl"
                  >
                    {cardContent}
                  </Link>
                );
              }

              if (service.href) {
                return <a key={idx} href={service.href} className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lpmq-green">{cardContent}</a>;
              }

              return (
                <div
                  key={idx}
                  role="button"
                  tabIndex={0}
                  className="group active:bg-lpmq-green active:border-lpmq-green block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lpmq-green rounded-2xl"
                  onClick={(e) => {
                    if (!service.href) {
                      e.preventDefault();
                    }
                  }}
                  onKeyDown={(e) => {
                    if (!service.href && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                    }
                  }}
                >
                  {cardContent}
                </div>
              );
            })}
          </div>
        </section>

        <Suspense
          fallback={
            <div
              className="flex h-80 items-center justify-center rounded-xl border border-line bg-surface-subtle text-sm text-ink-muted sm:h-96"
              role="status"
            >
              Memuat peta persebaran...
            </div>
          }
        >
          <DistributionMap />
        </Suspense>

        <Suspense fallback={null}>
          <SurveyHighlights />
        </Suspense>
      </main>

      <PublicAppPromotion />

      <PublicFooter handleNavigate={handleNavigate} />
    </div>

    {/* Loading Overlay Elegan saat Navigasi Berlangsung */}
    {isNavigating && (
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center bg-canvas/60 backdrop-blur-xs transition-opacity duration-200 animate-page-in"
        role="status"
        aria-live="polite"
        aria-label="Memuat halaman..."
      >
        <div className="flex flex-col items-center gap-3 px-6 py-5 rounded-2xl bg-surface/95 border border-line shadow-xl backdrop-blur-md">
          <div className="w-7 h-7 rounded-full border-3 border-brand-200 border-t-brand-700 animate-spin" />
          <span className="text-xs font-semibold text-ink-muted">Memuat halaman...</span>
        </div>
      </div>
    )}
  </>
  );
};

export default LandingPage;
