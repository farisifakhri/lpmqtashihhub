import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PublisherVerificationResult } from './PublisherVerificationResult';
import { CHECKLIST_DEFINITIONS } from '@/features/verification/checklist-definitions';

const checklist = CHECKLIST_DEFINITIONS.map((def, i) => ({
  code: def.code, result: i === 0 ? 'TIDAK_SESUAI' : 'SESUAI', notes: i === 0 ? 'Juz 30 tidak lengkap' : '',
}));
const base = {
  status: 'REVISION_REQUIRED', foreign_metadata: {},
  verification_result: {
    decision: 'REVISION_REQUIRED', document_no: 'B-01/2026', checklist,
    mushaf_content_review: { items: [{ id: 'item-rasm', category: 'Standar Rasm & Tanda Baca', claimed_value: 'Usmani', status: 'KOREKSI', verified_value: 'Usmani', notes: 'Tanda waqaf keliru' }] },
  },
};

describe('PublisherVerificationResult', () => {
  it('menampilkan checklist dengan nama butir yang sama dengan verifikator, termasuk catatan tidak sesuai', () => {
    render(<PublisherVerificationResult data={base} />);
    expect(screen.getByText('Hasil Verifikasi Berkas')).toBeInTheDocument();
    expect(screen.getByText('1 butir tidak sesuai')).toBeInTheDocument();
    for (const def of CHECKLIST_DEFINITIONS) expect(screen.getByText(def.title)).toBeInTheDocument();
    expect(screen.getByDisplayValue('Juz 30 tidak lengkap')).toBeInTheDocument();
  });

  it('tab Konten Mushaf menampilkan hasil penelaahan verifikator', () => {
    render(<PublisherVerificationResult data={base} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Konten Mushaf' }));
    expect(screen.getByText('Verifikasi & Koreksi Konten Mushaf')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Tanda waqaf keliru')).toBeInTheDocument();
  });

  it('tidak tampil bila lolos verifikasi atau permohonan tidak sedang dikembalikan', () => {
    const { container, rerender } = render(<PublisherVerificationResult data={{ ...base, verification_result: { ...base.verification_result, decision: 'PASSED' } }} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<PublisherVerificationResult data={{ ...base, status: 'IN_VERIFICATION' }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
