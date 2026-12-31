import React, { useRef, useState } from 'react';
import ayat160 from '@/assets/aplikasi-quran/ayat-160.webp';
import ayat320 from '@/assets/aplikasi-quran/ayat-320.webp';
import ayat480 from '@/assets/aplikasi-quran/ayat-480.webp';
import halaman160 from '@/assets/aplikasi-quran/halaman-160.webp';
import halaman320 from '@/assets/aplikasi-quran/halaman-320.webp';
import halaman480 from '@/assets/aplikasi-quran/halaman-480.webp';
import beranda160 from '@/assets/aplikasi-quran/beranda-160.webp';
import beranda320 from '@/assets/aplikasi-quran/beranda-320.webp';
import beranda480 from '@/assets/aplikasi-quran/beranda-480.webp';
import kiblat160 from '@/assets/aplikasi-quran/kiblat-160.webp';
import kiblat320 from '@/assets/aplikasi-quran/kiblat-320.webp';
import kiblat480 from '@/assets/aplikasi-quran/kiblat-480.webp';
import logo from '@/assets/aplikasi-quran/logo.webp';
import './QuranAppPhones.css';

const SCREENS = [
  { id: 'ayat', phone: 'baca', name: 'Per ayat', src: [ayat160, ayat320, ayat480], alt: 'Qur’an per ayat, surah An-Nisā’ ayat 1' },
  { id: 'halaman', phone: 'baca', name: 'Per halaman', src: [halaman160, halaman320, halaman480], alt: 'Mushaf Al-Qur’an Kemenag halaman 77, surah An-Nisā’ ayat 1–6' },
  { id: 'beranda', phone: 'beranda', name: 'Beranda', src: [beranda160, beranda320, beranda480], alt: 'Beranda dengan jadwal salat dan menu' },
  { id: 'kiblat', phone: 'beranda', name: 'Kiblat', src: [kiblat160, kiblat320, kiblat480], alt: 'Kompas kiblat' },
];
const SIZES = '150px';
const srcSet = ([small, medium, large]) => `${small} 160w, ${medium} 320w, ${large} 480w`;
const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));

/** Dua ponsel 3D berisi layar aplikasi Qur’an Kemenag: bisa diputar dengan geseran dan diganti layarnya lewat menu. */
export function QuranAppPhones() {
  const [front, setFront] = useState('baca');
  const [shown, setShown] = useState({ baca: 'ayat', beranda: 'beranda' });
  const root = useRef(null);
  const world = useRef(null);
  const wanted = useRef(null);
  const dragStart = useRef(null);
  const dragged = useRef(false);

  const tilt = (x, y) => {
    world.current.style.transform = x || y ? `rotateX(${x}deg) rotateY(${y}deg)` : '';
  };

  const release = () => {
    dragStart.current = null;
    root.current.classList.remove('quran-phones--dragging');
    tilt(0, 0);
  };

  const showScreen = (id) => {
    const screen = SCREENS.find((item) => item.id === id);
    wanted.current = id;
    setFront(screen.phone);
    if (shown[screen.phone] === id) return;
    // Layar baru dipasang setelah gambarnya terunduh agar ponsel tidak sempat kosong.
    const image = new Image();
    image.onload = () => wanted.current === id && setShown((current) => ({ ...current, [screen.phone]: id }));
    image.sizes = SIZES;
    image.srcset = srcSet(screen.src);
  };

  const pressPhone = (event, phone) => {
    // Klik penutup geseran diabaikan; tekan lewat papan ketik (detail 0) tetap diterima.
    if (dragged.current && event.detail) return;
    if (front !== phone) setFront(phone);
    else showScreen(SCREENS.find((item) => item.phone === phone && item.id !== shown[phone]).id);
  };

  const handlePointerDown = (event) => {
    dragStart.current = event.clientX;
    dragged.current = false;
  };

  const handlePointerMove = (event) => {
    if (dragStart.current !== null) {
      const distance = event.clientX - dragStart.current;
      if (!dragged.current && Math.abs(distance) > 6) {
        dragged.current = true;
        root.current.classList.add('quran-phones--dragging');
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      if (dragged.current) tilt(0, clamp(distance * 0.35, 38));
    } else if (event.pointerType === 'mouse') {
      const box = event.currentTarget.getBoundingClientRect();
      tilt(
        clamp(-((event.clientY - box.top) / box.height - 0.5) * 10, 5),
        clamp(((event.clientX - box.left) / box.width - 0.5) * 18, 9)
      );
    }
  };

  const renderPhone = (phone) => {
    const screen = SCREENS.find((item) => item.id === shown[phone]);
    return (
      <button
        type="button"
        className={`quran-phones__phone quran-phones__phone--${phone}`}
        onClick={(event) => pressPhone(event, phone)}
      >
        {/* Tujuh lapis bingkai membentuk ketebalan ponsel. */}
        <i /><i /><i /><i /><i /><i /><i />
        <img
          srcSet={srcSet(screen.src)}
          sizes={SIZES}
          src={screen.src[1]}
          alt={screen.alt}
          width={320}
          height={693}
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      </button>
    );
  };

  return (
    <div className="quran-phones" data-front={front} ref={root}>
      <div
        className="quran-phones__stage"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={() => dragStart.current === null && release()}
      >
        <div className="quran-phones__world" ref={world}>
          {renderPhone('beranda')}
          {renderPhone('baca')}
          <div className="quran-phones__logo" aria-hidden="true">
            <i /><i /><i />
            <img src={logo} alt="" width={180} height={180} loading="lazy" decoding="async" draggable={false} />
          </div>
        </div>
      </div>
      <div className="quran-phones__menu" role="group" aria-label="Pilih layar aplikasi">
        {SCREENS.map((screen) => (
          <button
            key={screen.id}
            type="button"
            aria-pressed={shown[front] === screen.id}
            onClick={() => showScreen(screen.id)}
          >
            <span>{screen.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
