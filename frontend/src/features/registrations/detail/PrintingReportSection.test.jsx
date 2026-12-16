import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PrintingReportSection } from './PrintingReportSection';
import { documentationApi } from '@/api/documentation.api';
import { registrationApi } from '@/api/registration.api';

describe('U-16 / B-10: PrintingReportSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockData = {
    registration_id: 'reg-123',
    registration_no: 'REG-2026-10-0001',
    summary: {
      total_oplah_allowed: 10000,
      total_oplah_printed: 3000,
      remaining_oplah: 7000,
      percentage_printed: 30,
      is_quota_exceeded: false,
      has_delivered_exemplars: false,
      exemplar_received_by_lpmq: false,
    },
    reports: [
      {
        id: 'rep-1',
        batch_no: 1,
        print_date: '2026-10-25',
        oplah_printed: 3000,
        printer_name: 'PT Percetakan Grafika',
        printer_location: 'Jakarta Timur',
        exemplar_sent: false,
        notes: 'Kloter cetak perdana',
      },
    ],
  };

  it('renders quota summary and reports correctly', async () => {
    vi.spyOn(documentationApi, 'getPrintingReports').mockResolvedValue({ data: mockData });

    render(<PrintingReportSection registrationId="reg-123" isPublisher={true} />);

    expect(screen.getByText(/Laporan Realisasi Pencetakan & Penyerahan 5 Eksemplar/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('10.000')).toBeInTheDocument();
      expect(screen.getByText('3.000')).toBeInTheDocument();
      expect(screen.getByText('7.000')).toBeInTheDocument();
      expect(screen.getByText(/Cetakan Ke-1/i)).toBeInTheDocument();
      expect(screen.getByText(/PT Percetakan Grafika/i)).toBeInTheDocument();
    });

    // Alert kewajiban 5 eksemplar
    expect(screen.getByText(/Perhatian: Kewajiban 5 Eksemplar Terbitan Final/i)).toBeInTheDocument();
  });

  it('allows publisher to open modal and submit a new printing report', async () => {
    vi.spyOn(documentationApi, 'getPrintingReports').mockResolvedValue({ data: mockData });
    vi.spyOn(documentationApi, 'createPrintingReport').mockResolvedValue({
      success: true,
      message: 'Laporan realisasi pencetakan berhasil dicatat.',
    });

    render(<PrintingReportSection registrationId="reg-123" isPublisher={true} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Laporkan Pencetakan Baru/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Laporkan Pencetakan Baru/i }));

    expect(screen.getByText(/Formulir Laporan Pencetakan Al-Qur'an/i)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Contoh: 5000/i), { target: { value: '4000' } });
    fireEvent.change(screen.getByPlaceholderText(/Contoh: PT Percetakan Grafika/i), { target: { value: 'PT Solo Grafika' } });
    fireEvent.change(screen.getByPlaceholderText(/Contoh: Kudus, Jawa Tengah/i), { target: { value: 'Surakarta' } });

    // Checklist 5 eksemplar
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);

    fireEvent.click(screen.getByRole('button', { name: /Simpan Laporan/i }));

    await waitFor(() => {
      expect(documentationApi.createPrintingReport).toHaveBeenCalledWith('reg-123', expect.objectContaining({
        oplah_printed: 4000,
        printer_name: 'PT Solo Grafika',
        printer_location: 'Surakarta',
        exemplar_sent: true,
        exemplar_courier: 'LOKET_LPMQ',
        exemplar_tracking_no: '-',
      }));
    });
  });

  it('pengiriman 5 eksemplar lewat ekspedisi wajib resi dan bisa unduh label eksemplar', async () => {
    vi.spyOn(documentationApi, 'getPrintingReports').mockResolvedValue({ data: mockData });
    const create = vi.spyOn(documentationApi, 'createPrintingReport').mockResolvedValue({ success: true });
    const label = vi.spyOn(registrationApi, 'downloadShippingLabelPdf').mockResolvedValue();
    render(<PrintingReportSection registrationId="reg-123" registrationNo="REG-202612-0011" isPublisher={true} />);
    fireEvent.click(await screen.findByRole('button', { name: /Laporkan Pencetakan Baru/i }));
    fireEvent.change(screen.getByPlaceholderText(/Contoh: 5000/i), { target: { value: '100' } });
    fireEvent.change(screen.getByPlaceholderText(/Contoh: PT Percetakan Grafika/i), { target: { value: 'PT Solo Grafika' } });
    fireEvent.change(screen.getByPlaceholderText(/Contoh: Kudus, Jawa Tengah/i), { target: { value: 'Surakarta' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByLabelText(/Metode Pengantaran/i), { target: { value: 'JNE' } });
    const resi = screen.getByLabelText(/Nomor Resi Pengiriman/i);
    expect(resi).toHaveValue('');
    fireEvent.submit(resi.closest('form'));
    expect(await screen.findByText(/Nomor resi wajib diisi/)).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Unduh Label Pengiriman Eksemplar/i }));
    await waitFor(() => expect(label).toHaveBeenCalledWith('reg-123', 'Label-Pengiriman-Eksemplar-REG-202612-0011.pdf', 'eksemplar'));

    fireEvent.change(resi, { target: { value: 'JNE123' } });
    fireEvent.submit(resi.closest('form'));
    await waitFor(() => expect(create).toHaveBeenCalledWith('reg-123', expect.objectContaining({
      exemplar_sent: true, exemplar_courier: 'JNE', exemplar_tracking_no: 'JNE123',
      exemplar_dispatch_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    })));
  });

  it('menolak oplah melebihi sisa kuota izin STT tanpa mengirim ke server', async () => {
    vi.spyOn(documentationApi, 'getPrintingReports').mockResolvedValue({ data: mockData });
    const create = vi.spyOn(documentationApi, 'createPrintingReport').mockResolvedValue({ success: true });
    render(<PrintingReportSection registrationId="reg-123" isPublisher={true} />);
    fireEvent.click(await screen.findByRole('button', { name: /Laporkan Pencetakan Baru/i }));
    const oplah = screen.getByPlaceholderText(/Contoh: 5000/i);
    expect(oplah).toHaveAttribute('max', '7000');
    fireEvent.change(oplah, { target: { value: '7001' } });
    fireEvent.change(screen.getByPlaceholderText(/Contoh: PT Percetakan Grafika/i), { target: { value: 'PT Solo Grafika' } });
    fireEvent.change(screen.getByPlaceholderText(/Contoh: Kudus, Jawa Tengah/i), { target: { value: 'Surakarta' } });
    fireEvent.submit(oplah.closest('form'));
    expect(await screen.findByText(/melebihi sisa kuota izin STT \(7\.000 eksemplar\)/)).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });
});

