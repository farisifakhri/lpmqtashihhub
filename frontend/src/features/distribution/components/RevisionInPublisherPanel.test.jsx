import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/api/registration.api', () => ({
  registrationApi: {
    listRegistrations: vi.fn(),
    remindPublisher: vi.fn(),
  },
}));

import { registrationApi } from '@/api/registration.api';
import { RevisionInPublisherPanel, resolveDispatchState } from './RevisionInPublisherPanel';

const baseReg = {
  id: 'r-1',
  registration_no: 'REG-2026-12-0001',
  title: 'Mushaf Standar Usmani',
  status: 'REVISION_REQUIRED',
  stage_entered_at: '2026-11-25T02:00:00.000Z',
  publisher: { legal_name: 'PT Penerbit Contoh' },
  official_documents: [
    { document_type: 'REVISION_RETURN_LETTER', version: 2, content_snapshot: { revision_round: 2, revision_kind: 'NASKAH_PERBAIKAN' } },
  ],
};

const listResponse = (items) => ({ data: { items }, pagination: { total: items.length, page: 1, limit: 10, totalPages: 1 } });

describe('resolveDispatchState', () => {
  it('membedakan masih di penerbit, sudah dikirim, dan sudah diterima loket', () => {
    expect(resolveDispatchState(baseReg).key).toBe('WAITING');
    expect(resolveDispatchState({ ...baseReg, dispatch_tracking_no: 'JNE123' }).key).toBe('SENT');
    expect(resolveDispatchState({
      ...baseReg,
      dispatch_tracking_no: 'JNE123',
      physical_master_intake: { status: 'RECEIVED', received_at: '2026-12-01T02:00:00.000Z' },
    }).key).toBe('RECEIVED');
  });
});

describe('RevisionInPublisherPanel', () => {
  beforeEach(() => {
    registrationApi.listRegistrations.mockResolvedValue(listResponse([baseReg]));
    registrationApi.remindPublisher.mockResolvedValue({ data: {} });
  });

  it('menampilkan naskah yang masih di penerbit dan mengirim pengingat', async () => {
    render(<RevisionInPublisherPanel />);

    expect(await screen.findByText('REG-2026-12-0001')).toBeInTheDocument();
    expect(screen.getByText('Masih di penerbit')).toBeInTheDocument();
    expect(screen.getByText(/Naskah Perbaikan · Iterasi #2/)).toBeInTheDocument();
    await waitFor(() => expect(registrationApi.listRegistrations).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'REVISION_REQUIRED' })
    ));

    fireEvent.click(screen.getByRole('button', { name: /Kirim Pengingat/ }));
    await waitFor(() => expect(registrationApi.remindPublisher).toHaveBeenCalledWith('r-1'));
    expect(await screen.findByRole('status')).toHaveTextContent('Pengingat terkirim');
  });

  it('menyembunyikan tombol pengingat bila naskah sudah dikirim penerbit', async () => {
    registrationApi.listRegistrations.mockResolvedValue(
      listResponse([{ ...baseReg, dispatch_tracking_no: 'JNE123', dispatch_courier: 'JNE' }])
    );
    render(<RevisionInPublisherPanel />);

    expect(await screen.findByText('Sudah dikirim penerbit')).toBeInTheDocument();
    expect(screen.getByText(/JNE Express · Resi JNE123/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Kirim Pengingat/ })).toBeNull();
  });
});
