import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ExemplarReceiptCard } from './ExemplarReceiptCard';
import { documentationApi } from '@/api/documentation.api';

describe('ExemplarReceiptCard', () => {
  beforeEach(() => vi.restoreAllMocks());
  const reports = [{ batch_no: 1, exemplar_sent: true, exemplar_courier: 'JNE', exemplar_tracking_no: 'JNE123', exemplar_dispatch_date: '2026-12-15' }];

  it('menampilkan kiriman penerbit dan mencatat penerimaan', async () => {
    const receive = vi.spyOn(documentationApi, 'receiveExemplars').mockResolvedValue({});
    const onReceived = vi.fn();
    render(<ExemplarReceiptCard registrationId="reg-1" printingReports={reports} printingSummary={{}} canReceive onReceived={onReceived} />);
    expect(screen.getByText('JNE123')).toBeInTheDocument();
    expect(screen.getByText(/Dikirim 15 Desember 2026/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Tanggal Terima/), { target: { value: '2026-12-17' } });
    fireEvent.click(screen.getByRole('button', { name: /Terima 5 Eksemplar/ }));
    await waitFor(() => expect(receive).toHaveBeenCalledWith('reg-1', { received_date: '2026-12-17', notes: null }));
    expect(onReceived).toHaveBeenCalled();
  });

  it('tanpa hak terima tidak ada tombol; setelah diterima tampil ringkasan', () => {
    const { rerender } = render(<ExemplarReceiptCard registrationId="reg-1" printingReports={reports} printingSummary={{}} canReceive={false} />);
    expect(screen.queryByRole('button', { name: /Terima 5 Eksemplar/ })).not.toBeInTheDocument();
    rerender(<ExemplarReceiptCard registrationId="reg-1" printingReports={reports} printingSummary={{ exemplar_received_by_lpmq: true, exemplar_receipt: { received_date: '2026-12-17', received_by: { name: 'Dok Tim 1' } } }} canReceive />);
    expect(screen.getByText(/Diterima 17 Desember 2026 oleh Dok Tim 1/)).toBeInTheDocument();
  });
});
