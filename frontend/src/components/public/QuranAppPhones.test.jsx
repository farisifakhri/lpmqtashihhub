import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QuranAppPhones } from './QuranAppPhones';

let loading;
const finish = (image) => act(() => { image.onload(); });
const menu = (name) => screen.getByRole('button', { name });

beforeEach(() => {
  loading = [];
  vi.stubGlobal('Image', class { constructor() { loading.push(this); } });
});
afterEach(() => vi.unstubAllGlobals());

it('mengganti layar setelah gambarnya terunduh dan memajukan ponselnya', () => {
  const { container } = render(<QuranAppPhones />);
  expect(menu('Per ayat')).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(menu('Kiblat'));
  expect(container.firstChild).toHaveAttribute('data-front', 'beranda');
  expect(screen.queryByAltText('Kompas kiblat')).not.toBeInTheDocument();

  finish(loading[0]);
  expect(screen.getByAltText('Kompas kiblat')).toBeInTheDocument();
  expect(menu('Kiblat')).toHaveAttribute('aria-pressed', 'true');
});

it('memakai pilihan terakhir walau unduhan lama selesai belakangan', () => {
  render(<QuranAppPhones />);
  fireEvent.click(menu('Per halaman'));
  fireEvent.click(menu('Per ayat'));
  finish(loading[0]);
  expect(menu('Per ayat')).toHaveAttribute('aria-pressed', 'true');
});

it('mengabaikan klik penutup geseran, tetapi menerima papan ketik', () => {
  const { container } = render(<QuranAppPhones />);
  const stage = container.querySelector('.quran-phones__stage');
  stage.setPointerCapture = vi.fn();
  const back = container.querySelector('.quran-phones__phone--beranda');

  // jsdom belum membawa clientX pada PointerEvent, jadi dipakai MouseEvent bernama sama.
  const pointer = (type, clientX) => fireEvent(stage, new MouseEvent(type, { bubbles: true, clientX }));
  pointer('pointerdown', 0);
  pointer('pointermove', 60);
  expect(container.firstChild).toHaveClass('quran-phones--dragging');
  pointer('pointerup', 60);

  fireEvent.click(back, { detail: 1 });
  expect(container.firstChild).toHaveAttribute('data-front', 'baca');
  fireEvent.click(back, { detail: 0 });
  expect(container.firstChild).toHaveAttribute('data-front', 'beranda');
});
