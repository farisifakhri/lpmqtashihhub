import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationInbox, buildSections, dayGroupLabel, categoryFor } from './NotificationInbox';

const NOW = new Date(2026, 11, 19, 10, 0);
const at = (daysAgo, hour = 9) => new Date(2026, 11, 19 - daysAgo, hour).toISOString();

const stt = (id, no, daysAgo = 0) => ({
  id, type: 'STT_READY_FOR_SIGNATURE', title: 'Naskah Siap Penetapan STT', created_at: at(daysAgo),
  read_at: null, registration: { registration_no: no, title: `Mushaf ${no}` },
});

describe('NotificationInbox helpers', () => {
  it('mengelompokkan per hari', () => {
    expect(dayGroupLabel(at(0), NOW)).toBe('Hari ini');
    expect(dayGroupLabel(at(1), NOW)).toBe('Kemarin');
    expect(dayGroupLabel(at(4), NOW)).toBe('Minggu ini');
    expect(dayGroupLabel(at(10), NOW)).toBe('Lebih lama');
  });

  it('menggabungkan jenis & judul sama dalam satu hari, tidak lintas hari', () => {
    const sections = buildSections([stt('a', 'REG-1'), stt('b', 'REG-2'), stt('c', 'REG-3', 1)], NOW);
    expect(sections.map((s) => s.label)).toEqual(['Hari ini', 'Kemarin']);
    expect(sections[0].rows).toHaveLength(1);
    expect(sections[0].rows[0].items).toHaveLength(2);
    expect(sections[1].rows[0].items).toHaveLength(1);
  });

  it('satu jenis notifikasi selalu satu kategori ikon', () => {
    expect(categoryFor('STT_READY_FOR_SIGNATURE')).toBe(categoryFor('PARAF_REQUIRED'));
    expect(categoryFor('PAYMENT_SUBMITTED')).toBe(categoryFor('PAYMENT_PROOF_RETURNED'));
    expect(categoryFor('PAYMENT_SUBMITTED')).not.toBe(categoryFor('STT_ISSUED'));
    expect(categoryFor('ASSIGNMENT')).not.toBe(categoryFor('SIGNATURE_REQUEST'));
  });
});

describe('NotificationInbox', () => {
  const setup = (items, extra = {}) => {
    const props = {
      items, tab: 'ACTION_REQUIRED', setTab: vi.fn(), unreadCount: items.length, infoCount: 0, loading: false, error: null,
      linkFor: () => '/internal/signatures', descFor: (i) => i.title, onRefresh: vi.fn(), onMarkRead: vi.fn(),
      onMarkAll: vi.fn(), onNavigate: vi.fn(), ...extra,
    };
    render(<MemoryRouter><NotificationInbox {...props} /></MemoryRouter>);
    return props;
  };

  it('menampilkan grup gabungan yang bisa dibuka dan tombol tandai semua', () => {
    const props = setup([stt('a', 'REG-1'), stt('b', 'REG-2')]);
    const group = screen.getByRole('button', { name: /2 × Naskah Siap Penetapan STT/ });
    expect(group).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(group);
    expect(screen.getByRole('link', { name: /REG-1/ })).toHaveAttribute('href', '/internal/signatures');
    fireEvent.click(screen.getByRole('button', { name: /Tandai semua dibaca/ }));
    expect(props.onMarkAll).toHaveBeenCalled();
  });

  it('baris tunggal menampilkan nomor registrasi dan judul naskah', () => {
    setup([stt('a', 'REG-202612-0011')]);
    expect(screen.getByText('REG-202612-0011')).toBeInTheDocument();
    expect(screen.getByText(/Mushaf REG-202612-0011/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tandai dibaca: Naskah Siap/ })).toBeInTheDocument();
  });

  it('menampilkan keadaan kosong yang ramah', () => {
    setup([], { unreadCount: 0 });
    expect(screen.getByText('Semua beres')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tandai semua dibaca/ })).toBeDisabled();
  });
});
