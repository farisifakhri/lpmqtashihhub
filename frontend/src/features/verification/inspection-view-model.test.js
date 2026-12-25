import { describe, it, expect } from 'vitest';
import { getInspectionViewModel, approvalStageText, buildSignatureChain } from './inspection-view-model';

const detail = (signers, complete) => ({
  paraf: { gate_active: true, signers, required: 2, complete },
  assignment: { verifier: { id: 'v1' } },
  registration: { status: 'WAITING_VERIFICATION_APPROVAL' },
  latest_result_document: { status: 'SUBMITTED', content_snapshot: { decision: 'REVISION_REQUIRED' }, signatories: [{ status: 'SIGNED', signer_user_id: 'v1' }] },
});
const pemaraf = { id: 'p1', roles: ['KEPALA_LPMQ'], isPemaraf: true };
const kepala = { id: 'k1', roles: ['KEPALA_LPMQ'] };
const vm = (d, u) => getInspectionViewModel(d, u, null, []);

describe('gerbang paraf surat hasil', () => {
  it('Pemaraf bisa memaraf sekali, lalu tombolnya hilang', () => {
    const before = vm(detail([], false), pemaraf);
    expect(before.canPemarafSign).toBe(true);
    expect(before.canHeadApprove).toBe(false);
    const after = vm(detail([{ id: 'p1', name: 'P1' }], false), pemaraf);
    expect(after.canPemarafSign).toBe(false);
    expect(after.parafStatus.signedByMe).toBe(true);
  });

  it('Kepala baru bisa mengesahkan setelah paraf lengkap', () => {
    expect(vm(detail([{ id: 'p1' }], false), kepala).canHeadApprove).toBe(false);
    expect(vm(detail([{ id: 'p1' }, { id: 'p2' }], true), kepala).canHeadApprove).toBe(true);
  });

  it('Kepala tetap bisa mengembalikan draf yang parafnya belum lengkap; Pemaraf tidak', () => {
    expect(vm(detail([], false), kepala).canHeadReturn).toBe(true);
    expect(vm(detail([], false), pemaraf).canHeadReturn).toBe(false);
  });
});

describe('penunjukan Pemaraf', () => {
  it('Pemaraf yang tidak ditunjuk tidak mendapat tombol paraf', () => {
    const d = detail([], false);
    d.paraf.assigned = ['p2', 'p3'];
    const result = vm(d, pemaraf);
    expect(result.canPemarafSign).toBe(false);
    expect(result.parafStatus.assignedToMe).toBe(false);
  });
});

describe('approvalStageText (kartu antrean)', () => {
  const paraf = (signers, complete = false) => ({ signers, assigned: ['p1', 'p2'], required: 2, complete });
  it('Pemaraf yang sudah memaraf melihat "Menunggu Pemaraf Lain"', () => {
    expect(approvalStageText(paraf([{ id: 'p1' }]), { id: 'p1', isPemaraf: true }).title).toBe('Menunggu Pemaraf Lain (1/2)');
  });
  it('Pemaraf yang belum memaraf melihat "Menunggu Paraf Anda"', () => {
    expect(approvalStageText(paraf([{ id: 'p1' }]), { id: 'p2', isPemaraf: true }).title).toBe('Menunggu Paraf Anda (1/2)');
  });
  it('paraf lengkap: semua peran melihat "Menunggu Pengesahan Kepala LPMQ"', () => {
    const done = paraf([{ id: 'p1' }, { id: 'p2' }], true);
    expect(approvalStageText(done, { id: 'p1', isPemaraf: true }).title).toBe('Menunggu Pengesahan Kepala LPMQ');
    expect(approvalStageText(done, { id: 'v1' }).title).toBe('Menunggu Pengesahan Kepala LPMQ');
  });
  it('tanpa data paraf: teks lama tetap', () => {
    expect(approvalStageText(null, { id: 'v1' }).title).toBe('Draft Sedang Diperiksa Kepala LPMQ');
  });
});

describe('buildSignatureChain (progres tanda tangan sesuai data verifikator)', () => {
  const resultDoc = { signatories: [
    { id: 's1', sign_order: 1, status: 'SIGNED', signed_at: '2026-12-16T03:24:00Z', name_position_snapshot: 'Ahmad Falahudin, S.S (Verifikator Naskah)' },
  ] };

  it('hanya satu Pemaraf ditunjuk: Verifikator -> Pemaraf (menunggu) -> Kepala (menunggu)', () => {
    const chain = buildSignatureChain(resultDoc, [{ id: 'p1', name: 'Budi Pemaraf', signed_at: null }]);
    expect(chain.map(r => [r.label, r.name, r.status])).toEqual([
      ['Verifikator', 'Ahmad Falahudin, S.S', 'SIGNED'],
      ['Pemaraf', 'Budi Pemaraf', 'PENDING'],
      ['Kepala LPMQ', null, 'PENDING'],
    ]);
    expect(chain[0].signed_at).toBe('2026-12-16T03:24:00Z');
  });

  it('Pemaraf sudah memaraf membawa waktu paraf; Kepala dari penandatangan urutan 2', () => {
    const doc = { signatories: [...resultDoc.signatories, { id: 's2', sign_order: 2, status: 'SIGNED', signed_at: '2026-12-16T05:00:00Z', name_position_snapshot: 'Dr. Kepala (Kepala LPMQ)' }] };
    const chain = buildSignatureChain(doc, [{ id: 'p1', name: 'Budi Pemaraf', signed_at: '2026-12-16T04:10:00Z' }]);
    expect(chain[1]).toMatchObject({ label: 'Pemaraf', status: 'SIGNED', signed_at: '2026-12-16T04:10:00Z', signedText: 'Diparaf' });
    expect(chain[0]).toMatchObject({ label: 'Verifikator', signedText: 'Diajukan' });
    expect(chain[2]).toMatchObject({ label: 'Kepala LPMQ', name: 'Dr. Kepala', status: 'SIGNED' });
  });

  it('tanpa gerbang paraf: tidak ada baris Pemaraf', () => {
    expect(buildSignatureChain(resultDoc, null).map(r => r.label)).toEqual(['Verifikator', 'Kepala LPMQ']);
  });
});
