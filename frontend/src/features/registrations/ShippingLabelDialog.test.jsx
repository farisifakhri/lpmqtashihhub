import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ShippingLabelDialog } from './ShippingLabelDialog';
import { registrationApi } from '@/api/registration.api';

describe('ShippingLabelDialog', () => {
  const mockRegistration = {
    id: 'reg-123',
    registration_no: 'REG-2026-0099',
    title: 'Mushaf Al-Qur\'an Tajwid Digital Nusantara',
    publisher: {
      legal_name: 'PT Percetakan Menara Kudus',
      address: 'Jl. Menara No. 25, Kauman, Kudus, Jawa Tengah',
      phone: '081234567890',
      email: 'penerbit@menarakudus.co.id',
    },
    physical_master_intake: {
      volume_count: 30,
    },
    service_type: {
      name: 'Mushaf Standar Indonesia',
      category: {
        name: 'Tanda Tashih Baru',
      },
    },
    foreign_metadata: {
      penanggung_jawab_produk: 'H. Ahmad Fauzi',
      penanggung_jawab_wa: '081234567890',
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'print').mockImplementation(() => {});
    vi.spyOn(registrationApi, 'downloadShippingLabelPdf').mockResolvedValue();
  });

  const barisPihak = (judul) =>
    screen.getByText(judul, { selector: 'td' }).nextElementSibling;

  it('menawarkan isian alamat manual dan memakainya saat mengunduh bila profil penerbit kosong', async () => {
    const tanpaAlamat = {
      ...mockRegistration,
      status: 'REVISION_REQUIRED',
      publisher: { legal_name: 'PT Percetakan Menara Kudus' },
      foreign_metadata: {},
    };
    render(<ShippingLabelDialog isOpen={true} onClose={vi.fn()} registration={tanpaAlamat} />);

    const isian = screen.getByLabelText(/Alamat Penerbit/i);
    fireEvent.change(isian, { target: { value: 'Jl. Menara No. 25, Kauman, Kudus' } });

    // Pratinjau langsung memakai alamat yang diketik (blok pengirim), bukan penanda belum terdata.
    expect(screen.getByText('Pengirim', { selector: 'td' }).nextElementSibling)
      .toHaveTextContent('Jl. Menara No. 25, Kauman, Kudus');
    expect(screen.queryByText(/ALAMAT PENERBIT BELUM TERDATA/)).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Unduh Label PDF/i })[0]);
    await waitFor(() => expect(registrationApi.downloadShippingLabelPdf).toHaveBeenCalledWith(
      'reg-123',
      expect.stringContaining('Label-Pengiriman-Perbaikan'),
      'perbaikan',
      'Jl. Menara No. 25, Kauman, Kudus',
    ));
  });

  it('tidak menampilkan isian alamat bila profil penerbit sudah lengkap', () => {
    render(<ShippingLabelDialog isOpen={true} onClose={vi.fn()} registration={mockRegistration} />);
    expect(screen.queryByLabelText(/Alamat Penerbit/i)).not.toBeInTheDocument();
  });

  it('label naskah perbaikan dari penerbit tetap dialamatkan ke LPMQ', () => {
    render(<ShippingLabelDialog isOpen={true} onClose={vi.fn()} registration={{ ...mockRegistration, status: 'REVISION_REQUIRED' }} />);

    expect(screen.getByText('Label Pengiriman Naskah Perbaikan ke LPMQ')).toBeInTheDocument();
    expect(barisPihak('Penerima')).toHaveTextContent('Lajnah Pentashihan Mushaf');
    expect(barisPihak('Pengirim')).toHaveTextContent('PT Percetakan Menara Kudus');
  });

  it('mempertahankan arah penerbit ke LPMQ untuk label pendaftaran perdana', () => {
    render(<ShippingLabelDialog isOpen={true} onClose={vi.fn()} registration={mockRegistration} />);

    expect(barisPihak('Penerima')).toHaveTextContent('Lajnah Pentashihan Mushaf');
    expect(barisPihak('Pengirim')).toHaveTextContent('PT Percetakan Menara Kudus');
  });

  it('renders accurate publisher data and details without fallback defaults', () => {
    render(<ShippingLabelDialog isOpen={true} onClose={vi.fn()} registration={mockRegistration} />);

    expect(screen.getByText(/PT Percetakan Menara Kudus/i)).toBeInTheDocument();
    expect(screen.getByText('Jl. Menara No. 25, Kauman, Kudus, Jawa Tengah')).toBeInTheDocument();
    expect(screen.getByText('REG-2026-0099')).toBeInTheDocument();
    expect(screen.getByText("Mushaf Al-Qur'an Tajwid Digital Nusantara")).toBeInTheDocument();
    expect(screen.getByText(/30 Jilid/)).toBeInTheDocument();
    expect(screen.getByText(/081234567890/)).toBeInTheDocument();
    expect(screen.getByText('H. Ahmad Fauzi')).toBeInTheDocument();
  });

  it('triggers download when Unduh Label PDF button is clicked', async () => {
    render(<ShippingLabelDialog isOpen={true} onClose={vi.fn()} registration={mockRegistration} />);

    const downloadButtons = screen.getAllByRole('button', { name: /Unduh Label PDF/i });
    expect(downloadButtons.length).toBeGreaterThan(0);
    fireEvent.click(downloadButtons[0]);

    await waitFor(() => {
      expect(registrationApi.downloadShippingLabelPdf).toHaveBeenCalledWith(
        'reg-123',
        'Label-Pengiriman-REG-2026-0099.pdf',
        undefined,
        undefined,
      );
    });
  });

  it('triggers window.print when Cetak button is clicked', () => {
    render(<ShippingLabelDialog isOpen={true} onClose={vi.fn()} registration={mockRegistration} />);

    const printButton = screen.getByRole('button', { name: 'Cetak Label' });
    fireEvent.click(printButton);

    expect(window.print).toHaveBeenCalled();
  });

  it('closes dialog when close button is clicked', () => {
    const handleClose = vi.fn();
    render(<ShippingLabelDialog isOpen={true} onClose={handleClose} registration={mockRegistration} />);

    const closeBtn = screen.getByLabelText('Tutup dialog');
    fireEvent.click(closeBtn);

    expect(handleClose).toHaveBeenCalled();
  });
  it('switches variant to perbaikan and updates label copy and download params', async () => {
    render(<ShippingLabelDialog isOpen={true} onClose={vi.fn()} registration={{ ...mockRegistration, revision_round: 2 }} />);

    const perbaikanTab = screen.getByRole('button', { name: /Naskah Perbaikan/i });
    fireEvent.click(perbaikanTab);

    expect(screen.getByText(/Naskah Fisik Perbaikan \(Koreksi Lafazh, Rasm & Tanda Baca\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Iterasi Ke-2/i)).toBeInTheDocument();

    const downloadBtn = screen.getAllByRole('button', { name: /Unduh Label PDF/i })[0];
    fireEvent.click(downloadBtn);

    await waitFor(() => {
      expect(registrationApi.downloadShippingLabelPdf).toHaveBeenCalledWith(
        'reg-123',
        'Label-Pengiriman-Perbaikan-REG-2026-0099-Iterasi-2.pdf',
        'perbaikan',
        undefined,
      );
    });
  });

  it('auto-selects dumi variant when registration.revision_kind is NASKAH_DUMI', async () => {
    render(<ShippingLabelDialog isOpen={true} onClose={vi.fn()} registration={{ ...mockRegistration, revision_kind: 'NASKAH_DUMI', revision_round: 1 }} />);

    expect(screen.getByText(/Naskah Dumi Cetak Akhir/i)).toBeInTheDocument();
    const downloadBtn = screen.getAllByRole('button', { name: /Unduh Label PDF/i })[0];
    fireEvent.click(downloadBtn);

    await waitFor(() => {
      expect(registrationApi.downloadShippingLabelPdf).toHaveBeenCalledWith(
        'reg-123',
        'Label-Pengiriman-Dumi-REG-2026-0099-Iterasi-1.pdf',
        'dumi',
        undefined,
      );
    });
  });
});
