import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { DistributorReviewDialog, groupJuzItems } from './DistributorReviewDialog';
import * as AuthContextModule from '@/features/auth/AuthContext';
import { registrationApi } from '@/api/registration.api';
import { tashihApi } from '@/api/tashih.api';
import { fileApi } from '@/api/file.api';

// Langkah 1 "Selesai" -> langkah 2 pilih kartu kirim -> tombol submit.
const SEND = /Simpan Keputusan Distributor|Kirim ke Pemaraf/i;
const finishAndSend = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Selesai' }));
  fireEvent.click(screen.getAllByRole('button', { name: SEND }).find((b) => b.hasAttribute('aria-pressed')));
  const submit = screen.getAllByRole('button', { name: SEND }).find((b) => b.getAttribute('type') === 'submit');
  expect(submit).not.toBeDisabled();
  fireEvent.click(submit);
};

// Buka jalur Kirim ke Pemaraf: Selesai -> kartu kirim (formulir keputusan tampil di sini).
const openSendPath = () => {
  const selesai = screen.getByRole('button', { name: 'Selesai' });
  expect(selesai).not.toBeDisabled();
  fireEvent.click(selesai);
  fireEvent.click(screen.getAllByRole('button', { name: SEND }).find((b) => b.hasAttribute('aria-pressed')));
};
const submitButton = () => screen.getAllByRole('button', { name: SEND }).find((b) => b.getAttribute('type') === 'submit');

describe('DistributorReviewDialog Component (B-17)', () => {
  beforeEach(() => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'dist-1',
        name: 'Ahmad Fauzi, S.Ag',
        role: 'DISTRIBUTOR',
        roles: ['DISTRIBUTOR'],
      },
    });
  });

  it('merender dialog reviu dan tidak mewajibkan comparison_notes pada iterasi awal', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({
      success: true,
      data: {
        id: 'reg-initial',
        title: 'Mushaf Standar',
        status: 'TASHIH_IN_PROGRESS',
        official_documents: [], // tidak ada surat revisi sebelumnya
        assignments: [
          {
            id: 'asg-1',
            iteration: 1,
            stage: 'INITIAL',
            status: 'COMPLETED',
            reviews: [{ id: 'rev-1', result: 'PASSED', recap_file_id: 'file-1' }],
          },
        ],
      },
    });

    const approveSpy = vi.spyOn(tashihApi, 'approveDistribution').mockResolvedValue({ success: true });
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    render(<DistributorReviewDialog registrationId="reg-initial" onClose={onClose} onSuccess={onSuccess} />);

    await waitFor(() => {
      expect(screen.getByText(/Reviu Hasil Sidang Pentashihan/i)).toBeInTheDocument();
    });

    // Pada iterasi awal, textarea catatan pembanding tidak ditampilkan
    expect(screen.queryByText(/Catatan Telaah Pembanding Distributor/i)).not.toBeInTheDocument();

    finishAndSend();

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith('reg-initial', expect.objectContaining({
        result: 'PASSED',
      }));
      expect(approveSpy.mock.calls[0][1]).not.toHaveProperty('comparison_notes');
      expect(onSuccess).toHaveBeenCalled();
    });
  });

  it('menyimpan keputusan distributor pada iterasi revisi tanpa menyertakan comparison_notes (B-19a)', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({
      success: true,
      data: {
        id: 'reg-rev-2',
        title: 'Mushaf Standar Revisi',
        status: 'TASHIH_IN_PROGRESS',
        revision_round: 1,
        official_documents: [
          {
            id: 'doc-prev-srv',
            document_type: 'REVISION_RETURN_LETTER',
            document_no: 'SRV-REG001-1',
            version: 1,
            content_snapshot: { notes: 'Perbaiki harakat surat Al-Fatihah' },
          },
        ],
        publisher_revision_recaps: [
          {
            id: 'prr-1',
            round_number: 1,
            recap_file_id: 'file-pub-recap',
          },
        ],
        assignments: [
          {
            id: 'asg-2',
            iteration: 2,
            stage: 'REVISION',
            status: 'COMPLETED',
            reviews: [{ id: 'rev-2', result: 'PASSED', recap_file_id: 'file-pentashih-2' }],
          },
        ],
      },
    });

    const approveSpy = vi.spyOn(tashihApi, 'approveDistribution').mockResolvedValue({ success: true });
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    render(<DistributorReviewDialog registrationId="reg-rev-2" onClose={onClose} onSuccess={onSuccess} />);

    await waitFor(() => {
      expect(screen.getByText(/Reviu Hasil Sidang Pentashihan/i)).toBeInTheDocument();
    });

    // Catatan pembanding tidak ada di dialog ini (dipindah ke penugasan masuk naskah B-19a)
    expect(screen.queryByPlaceholderText(/Tuliskan analisis perbandingan/i)).not.toBeInTheDocument();

    finishAndSend();

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith('reg-rev-2', expect.objectContaining({
        result: 'PASSED',
      }));
      expect(approveSpy.mock.calls[0][1]).not.toHaveProperty('comparison_notes');
      expect(onSuccess).toHaveBeenCalled();
    });
  });

  it('tidak menghitung penugasan yang dilepas (REVOKED) sehingga keputusan tetap bisa diambil (B-19b)', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({
      success: true,
      data: {
        id: 'reg-revoked',
        title: 'Mushaf Standar',
        status: 'TASHIH_IN_PROGRESS',
        official_documents: [],
        assignments: [
          {
            id: 'asg-revoked',
            iteration: 1,
            stage: 'INITIAL',
            status: 'REVOKED',
            revocation_reason: 'Pentashih cuti dinas',
            assignee: { name: 'Pentashih Lama' },
            reviews: [],
          },
          {
            id: 'asg-pengganti',
            iteration: 1,
            stage: 'INITIAL',
            status: 'COMPLETED',
            assignee: { name: 'Pentashih Pengganti' },
            reviews: [{ id: 'rev-p', result: 'PASSED', recap_file_id: 'file-p' }],
          },
        ],
      },
    });

    render(<DistributorReviewDialog registrationId="reg-revoked" onClose={vi.fn()} onSuccess={vi.fn()} />);

    const selesai = await screen.findByRole('button', { name: 'Selesai' });
    expect(screen.getByText('Dilepas')).toBeInTheDocument();
    expect(screen.getByText(/Pentashih cuti dinas/)).toBeInTheDocument();
    expect(screen.queryByText(/Sidang Belum Selesai Seluruhnya/i)).not.toBeInTheDocument();
    expect(selesai).not.toBeDisabled();
    fireEvent.click(selesai);
    fireEvent.click(screen.getByRole('button', { name: SEND }));
    expect(screen.getByText(/Keputusan Tindak Lanjut Distributor/i)).toBeInTheDocument();
  });
  it('komparasi menampilkan temuan sidang pentashih dari iterasi surat, bukan hanya catatan distributor', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({
      success: true,
      data: {
        id: 'reg-komp', title: 'Mushaf', status: 'TASHIH_IN_PROGRESS',
        official_documents: [{ id: 'srv-1', document_type: 'REVISION_RETURN_LETTER', version: 1, content_snapshot: { revision_round: 1, revision_kind: 'NASKAH_DUMI', notes: '' } }],
        publisher_revision_recaps: [{ round_number: 1, recap_file_id: 'file-pub', created_at: '2026-12-16T05:00:00Z', recap_file: { file_name: 'rekap-perbaikan.docx', file_size: 20480, mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } }],
        assignments: [
          { id: 'asg-1', iteration: 1, stage: 'INITIAL', period: '2026-12-1', status: 'COMPLETED', assignee: { name: 'Pentashih Satu' },
            reviews: [{ id: 'r1', result: 'REVISION_REQUIRED', notes: 'Cek waqaf' }],
            juz_items: [{ id: 'j1', juz_number: 1, result: 'REVISION_REQUIRED', notes: 'Harakat ayat 5 salah' }, { id: 'j2', juz_number: 2, result: 'PASSED' }] },
          { id: 'asg-2', iteration: 2, stage: 'DUMMY', period: '2026-12-3', status: 'ASSIGNED', assignee: { name: 'Pentashih Dua' }, reviews: [] },
        ],
      },
    });
    render(<DistributorReviewDialog registrationId="reg-komp" onClose={vi.fn()} onSuccess={vi.fn()} />);
    expect(await screen.findByText(/Temuan Sidang Pentashih \(Iterasi #1\)/)).toBeInTheDocument();
    expect(screen.getByText('Harakat ayat 5 salah')).toBeInTheDocument();
    expect(screen.getByText(/Catatan umum: Cek waqaf/)).toBeInTheDocument();
    expect(screen.queryByText('Juz 2:')).not.toBeInTheDocument();
    expect(screen.queryByText(/Arahan Koreksi Distributor/)).not.toBeInTheDocument();
    expect(screen.getByText('rekap-perbaikan.docx')).toBeInTheDocument();
    expect(screen.getByText(/DOCX · 20 KB · diunggah 16 Desember 2026/)).toBeInTheDocument();
    const unduh = vi.spyOn(fileApi, 'downloadPrivateFile').mockResolvedValue();
    fireEvent.click(screen.getByRole('button', { name: /Unduh Rekap Revisi Penerbit \(Iterasi #1\)/ }));
    expect(unduh).toHaveBeenCalledWith('file-pub', 'rekap-perbaikan.docx');
  });

  it('rekapan pentashih tampil dengan berkas dan tautan aslinya di sidang berjalan maupun iterasi lalu', async () => {
    const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({
      success: true,
      data: {
        id: 'reg-rekap', title: 'Mushaf', status: 'TASHIH_IN_PROGRESS',
        official_documents: [{ id: 'srv-1', document_type: 'REVISION_RETURN_LETTER', version: 1, content_snapshot: { revision_round: 1 } }],
        assignments: [
          { id: 'asg-1', iteration: 1, stage: 'INITIAL', period: '2026-12-1', status: 'COMPLETED', assignee: { name: 'Pentashih Satu' },
            reviews: [{ id: 'r1', result: 'PASSED', recap_file_id: 'file-lama', recap_file: { file_name: 'telaah-iterasi-1.docx', file_size: 20480, mime_type: DOCX } }],
            juz_items: [{ id: 'j1', juz_number: 3, result: 'PASSED', notes: 'Spasi ayat 7 dirapikan' }] },
          { id: 'asg-2', iteration: 2, stage: 'DUMMY', period: '2026-12-3', status: 'COMPLETED', assignee: { name: 'Pentashih Dua' },
            reviews: [{ id: 'r2', result: 'PASSED', recap_file_id: 'file-baru', recap_link: 'https://drive.example/rekap', recap_file: { file_name: 'telaah-dumi.pdf', mime_type: 'application/pdf' } }] },
        ],
      },
    });
    const unduh = vi.spyOn(fileApi, 'downloadPrivateFile').mockResolvedValue();
    render(<DistributorReviewDialog registrationId="reg-rekap" onClose={vi.fn()} onSuccess={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /Rekapan Internal \(Pentashih Satu\)/ }));
    expect(unduh).toHaveBeenLastCalledWith('file-lama', 'telaah-iterasi-1.docx');
    fireEvent.click(screen.getByRole('button', { name: /Rekapan Internal \(Pentashih Dua\)/ }));
    expect(unduh).toHaveBeenLastCalledWith('file-baru', 'telaah-dumi.pdf');
    expect(screen.getByRole('link', { name: /Tautan Rekapan Internal \(Pentashih Dua\)/ })).toHaveAttribute('href', 'https://drive.example/rekap');
    expect(screen.getByText('Spasi ayat 7 dirapikan')).toBeInTheDocument();
    expect(screen.queryByText(/Tidak ada temuan perbaikan/)).not.toBeInTheDocument();
  });

  it('penugasan beberapa pekan dalam satu iterasi diberi label pekan dan diurutkan kronologis', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({
      success: true,
      data: {
        id: 'reg-pekan', title: 'Mushaf', status: 'TASHIH_IN_PROGRESS', official_documents: [],
        assignments: [
          { id: 'asg-p3', iteration: 2, stage: 'DUMMY', period: '2026-12-3', status: 'COMPLETED', assignee: { name: 'Pentashih Pekan Tiga' }, reviews: [{ id: 'r3', result: 'PASSED' }] },
          { id: 'asg-p2', iteration: 2, stage: 'DUMMY', period: '2026-12-2', status: 'COMPLETED', assignee: { name: 'Pentashih Pekan Dua' }, reviews: [{ id: 'r2', result: 'REVISION_REQUIRED' }] },
        ],
      },
    });
    render(<DistributorReviewDialog registrationId="reg-pekan" onClose={vi.fn()} onSuccess={vi.fn()} />);
    const pekan2 = await screen.findByText(/^Pekan 2 · /);
    const pekan3 = screen.getByText(/^Pekan 3 · /);
    expect(pekan2.compareDocumentPosition(pekan3) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('(DUMMY)')).not.toBeInTheDocument();
  });
  it('Selesai membuka tampilan tindak lanjut: Sidang Kembali membuka pemilihan pekan tanpa mengirim keputusan', async () => {
    const reg = {
      id: 'reg-week', title: 'Mushaf Pekan', status: 'TASHIH_IN_PROGRESS', official_documents: [],
      assignments: [{ id: 'asg-1', iteration: 1, stage: 'INITIAL', status: 'COMPLETED', reviews: [{ id: 'rev-1', result: 'PASSED', recap_file_id: 'file-1' }] }],
    };
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({ success: true, data: reg });
    const approveSpy = vi.spyOn(tashihApi, 'approveDistribution').mockResolvedValue({ success: true });
    const onAddWeek = vi.fn();

    render(<DistributorReviewDialog registrationId="reg-week" onClose={vi.fn()} onSuccess={vi.fn()} onAddWeek={onAddWeek} />);

    // Langkah 1: tinjau hasil sidang saja, tanpa keputusan dan tanpa tombol kirim
    const selesai = await screen.findByRole('button', { name: 'Selesai' });
    expect(screen.queryByText(/Keputusan Tindak Lanjut Distributor/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: SEND })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sidang Kembali/i })).not.toBeInTheDocument();

    // Langkah 2: dua kartu tindak lanjut
    fireEvent.click(selesai);
    expect(screen.getByText(/Tindak Lanjut Sidang/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: SEND })).toHaveAttribute('aria-pressed', 'false');
    // Keputusan & catatan hanya ada di jalur Kirim ke Pemaraf
    expect(screen.queryByText(/Keputusan Tindak Lanjut Distributor/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sidang Kembali/i }));
    expect(onAddWeek).toHaveBeenCalledWith(expect.objectContaining({ id: 'reg-week' }));
    expect(approveSpy).not.toHaveBeenCalled();

    // Kembali ke langkah 1 tetap mungkin
    fireEvent.click(screen.getByRole('button', { name: 'Kembali' }));
    expect(screen.getByRole('button', { name: 'Selesai' })).toBeInTheDocument();
  });

  it('tanpa onAddWeek, langkah tindak lanjut hanya menawarkan kirim keputusan', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({ success: true, data: {
      id: 'reg-x', title: 'Mushaf X', status: 'TASHIH_IN_PROGRESS', official_documents: [],
      assignments: [{ id: 'asg-1', iteration: 1, stage: 'INITIAL', status: 'COMPLETED', reviews: [{ id: 'rev-1', result: 'PASSED', recap_file_id: 'file-1' }] }],
    } });
    render(<DistributorReviewDialog registrationId="reg-x" onClose={vi.fn()} onSuccess={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Selesai' }));
    expect(screen.getByRole('button', { name: SEND })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sidang Kembali/i })).not.toBeInTheDocument();
  });
  it('menyembunyikan Sidang Kembali bila pengguna tidak berwenang menugaskan ulang naskah ini', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({ success: true, data: {
      id: 'reg-core', title: 'Mushaf Tim Inti', status: 'TASHIH_IN_PROGRESS', core_team_number: 2, core_distributor_id: 'dist-lain', official_documents: [],
      assignments: [{ id: 'asg-1', iteration: 1, stage: 'INITIAL', status: 'COMPLETED', reviews: [{ id: 'rev-1', result: 'PASSED', recap_file_id: 'file-1' }] }],
    } });
    const canAddWeek = vi.fn((reg) => reg.core_distributor_id === 'dist-1');
    render(<DistributorReviewDialog registrationId="reg-core" onClose={vi.fn()} onSuccess={vi.fn()} onAddWeek={vi.fn()} canAddWeek={canAddWeek} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Selesai' }));
    expect(canAddWeek).toHaveBeenCalledWith(expect.objectContaining({ id: 'reg-core' }));
    expect(screen.queryByRole('button', { name: /Sidang Kembali/i })).not.toBeInTheDocument();
  });

  it('memungkinkan distributor meloloskan naskah ke tahap dumi meski terdapat catatan perbaikan dari pentashih', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({
      success: true,
      data: {
        id: 'reg-with-revisions',
        title: 'Mushaf Al-Qur`an dengan Koreksi Minor',
        status: 'TASHIH_IN_PROGRESS',
        official_documents: [],
        assignments: [
          {
            id: 'asg-1',
            iteration: 1,
            stage: 'INITIAL',
            status: 'COMPLETED',
            assignee: { name: 'Pentashih 1' },
            reviews: [{ id: 'rev-1', result: 'PASSED', recap_file_id: 'recap-1' }],
          },
          {
            id: 'asg-2',
            iteration: 1,
            stage: 'INITIAL',
            status: 'COMPLETED',
            assignee: { name: 'Pentashih 2' },
            reviews: [{ id: 'rev-2', result: 'REVISION_REQUIRED', recap_file_id: 'recap-2', notes: 'Ada koreksi harakat minor di juz 5' }],
          },
        ],
      },
    });

    const approveSpy = vi.spyOn(tashihApi, 'approveDistribution').mockResolvedValue({ success: true });
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    render(<DistributorReviewDialog registrationId="reg-with-revisions" onClose={onClose} onSuccess={onSuccess} />);

    await waitFor(() => {
      expect(screen.getByText(/Reviu Hasil Sidang Pentashihan/i)).toBeInTheDocument();
    });
    openSendPath();

    // 1. Secara default terpilih "Kembalikan ke Penerbit (Perbaikan)"
    const revisionRadio = screen.getByRole('radio', { name: /Kembalikan ke Penerbit \(Perbaikan\)/i });
    expect(revisionRadio).toBeChecked();

    // 2. Pesan informatif ditampilkan, bukan teks pengunci
    expect(screen.getByText(/Terdapat catatan perbaikan dari pentashih; Distributor tetap dapat meloloskan telaah ke tahap dumi jika catatan bersifat minor\./i)).toBeInTheDocument();
    expect(screen.queryByText(/Rekomendasi STT terkunci/i)).not.toBeInTheDocument();

    // 3. Opsi "Loloskan Telaah & Alihkan ke Tahap Dumi" TIDAK terkunci / disabled
    const passRadio = screen.getByRole('radio', { name: /Loloskan Telaah & Alihkan ke Tahap Dumi/i });
    expect(passRadio).not.toBeDisabled();

    // 4. Distributor bebas memilih opsi Loloskan Telaah & Alihkan ke Tahap Dumi
    fireEvent.click(passRadio);
    expect(passRadio).toBeChecked();

    // 5. Submit keputusan dan pastikan payload result adalah PASSED
    const submitBtn = submitButton();
    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith('reg-with-revisions', expect.objectContaining({
        result: 'PASSED',
      }));
      expect(onSuccess).toHaveBeenCalled();
    });
  });

  it('D1-14: Kepala LPMQ mengembalikan keputusan yang menunggu pengesahan ke distributor dengan alasan', async () => {
    AuthContextModule.useAuth.mockReturnValue({ currentUser: { id: 'kepala-1', name: 'Kepala', role: 'KEPALA_LPMQ', roles: ['KEPALA_LPMQ'] } });
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({ success: true, data: {
      id: 'reg-ret', title: 'Mushaf Kembali', status: 'TASHIH_IN_PROGRESS', official_documents: [],
      assignments: [{ id: 'asg-1', iteration: 1, stage: 'INITIAL', status: 'COMPLETED', reviews: [{ id: 'rev-1', result: 'PASSED' }] }],
    } });
    vi.spyOn(tashihApi, 'getDistributionParaf').mockResolvedValueOnce({ data: { gate_active: true, pending: {
      signers: [{ id: 'p-a', name: 'Pemaraf A' }], required: 1, assigned: ['p-a'], awaiting_head: true,
      decision: { result: 'PASSED', notes: 'Lolos' }, requested_by: { id: 'dist-1', name: 'Distributor' },
    } } });
    const returnSpy = vi.spyOn(tashihApi, 'returnDistribution').mockResolvedValue({ success: true });
    const onSuccess = vi.fn();

    render(<DistributorReviewDialog registrationId="reg-ret" onClose={vi.fn()} onSuccess={onSuccess} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Kembalikan ke Distributor' }));
    const send = screen.getByRole('button', { name: 'Kembalikan ke Distributor' });
    expect(send).toBeDisabled(); // alasan < 10 karakter
    fireEvent.change(screen.getByLabelText(/Alasan pengembalian/i), { target: { value: 'Catatan keputusan belum lengkap.' } });
    fireEvent.click(send);
    await waitFor(() => expect(returnSpy).toHaveBeenCalledWith('reg-ret', 'Catatan keputusan belum lengkap.'));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });

  it('mengelompokkan juz berurutan dengan status sama tanpa catatan unik (smart grouping)', () => {
    const rawItems = [
      { id: 'j1', juz_number: 1, result: 'PASSED', notes: null },
      { id: 'j2', juz_number: 2, result: 'PASSED', notes: '' },
      { id: 'j3', juz_number: 3, result: 'PASSED', notes: 'Lolos bersih' },
      { id: 'j4', juz_number: 4, result: 'REVISION_REQUIRED', notes: 'Ada salah harakat ayat 15' },
      { id: 'j5', juz_number: 5, result: 'PASSED', notes: null },
      { id: 'j6', juz_number: 6, result: 'PASSED', notes: null },
    ];

    const grouped = groupJuzItems(rawItems, 'Lolos bersih');
    expect(grouped).toEqual([
      { from: 1, to: 3, result: 'PASSED', note: '', isRange: true },
      { from: 4, to: 4, result: 'REVISION_REQUIRED', note: 'Ada salah harakat ayat 15', isRange: false },
      { from: 5, to: 6, result: 'PASSED', note: '', isRange: true },
    ]);
  });

  it('mengosongkan textarea catatan keputusan distributor secara default ("") dan melabelinya Opsional', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({
      success: true,
      data: {
        id: 'reg-empty-notes',
        title: 'Mushaf Al-Qur`an Standar',
        status: 'TASHIH_IN_PROGRESS',
        assignments: [
          {
            id: 'asg-1',
            iteration: 1,
            stage: 'INITIAL',
            status: 'COMPLETED',
            assignee: { name: 'Pentashih 1' },
            reviews: [{ id: 'rev-1', result: 'REVISION_REQUIRED', recap_file_id: 'recap-1', notes: 'Ada catatan pentashih yang tidak boleh diautofill' }],
            juz_items: [
              { id: 'j-1', juz_number: 1, result: 'REVISION_REQUIRED', notes: 'Ada catatan pentashih' },
            ],
          },
        ],
      },
    });

    const approveSpy = vi.spyOn(tashihApi, 'approveDistribution').mockResolvedValue({ success: true });

    render(<DistributorReviewDialog registrationId="reg-empty-notes" onClose={vi.fn()} onSuccess={vi.fn()} />);

    await screen.findByText(/Reviu Hasil Sidang Pentashihan/i);
    openSendPath();

    // Label harus Opsional
    expect(screen.getByText('Opsional')).toBeInTheDocument();

    // Textarea harus kosong dan memiliki placeholder baru
    const textarea = screen.getByPlaceholderText(/Tambahkan catatan keputusan atau arahan dari Distributor \(opsional\)\.\.\./i);
    expect(textarea).toBeInTheDocument();
    expect(textarea.value).toBe('');

    // Tombol simpan keputusan TIDAK disabled meskipun catatan kosong
    const submitBtn = submitButton();
    expect(submitBtn).not.toBeDisabled();

    // Klik simpan keputusan
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith('reg-empty-notes', expect.objectContaining({
        result: 'REVISION_REQUIRED',
        notes: '',
      }));
    });
  });

  it('menampilkan form keputusan tindak lanjut sejak awal saat masih ada pentashih berstatus Belum Selesai', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({
      success: true,
      data: {
        id: 'reg-incomplete',
        title: 'Mushaf Belum Selesai',
        status: 'TASHIH_IN_PROGRESS',
        assignments: [
          {
            id: 'asg-1',
            iteration: 1,
            stage: 'INITIAL',
            status: 'ASSIGNED',
            assignee: { name: 'Pentashih Belum Review' },
            reviews: [],
            juz_items: [{ id: 'j-1', juz_number: 1, result: null }],
          },
        ],
      },
    });

    render(<DistributorReviewDialog registrationId="reg-incomplete" onClose={vi.fn()} onSuccess={vi.fn()} />);

    await screen.findByText(/Reviu Hasil Sidang Pentashihan/i);
    openSendPath();

    // 1. Banner kuning "Sidang Belum Selesai Seluruhnya" telah dihapus dari atas form
    expect(screen.queryByText(/Sidang Belum Selesai Seluruhnya/i)).not.toBeInTheDocument();

    // 2. Form keputusan langsung tampil sejak awal dan aktif
    expect(screen.getByText(/Keputusan Tindak Lanjut Distributor/i)).toBeInTheDocument();
    const passRadio = screen.getByRole('radio', { name: /Loloskan Telaah & Alihkan ke Tahap Dumi/i });
    const revRadio = screen.getByRole('radio', { name: /Kembalikan ke Penerbit \(Perbaikan\)/i });
    expect(passRadio).toBeInTheDocument();
    expect(passRadio).not.toBeDisabled();
    expect(revRadio).toBeInTheDocument();
    expect(revRadio).not.toBeDisabled();

    // 3. Catatan keputusan distributor berlabel Opsional dan textarea dapat diisi
    expect(screen.getByText('Opsional')).toBeInTheDocument();
    const textarea = screen.getByPlaceholderText(/Tambahkan catatan keputusan atau arahan dari Distributor \(opsional\)\.\.\./i);
    expect(textarea).toBeInTheDocument();
  });

  it('menerapkan alur konfirmasi dua langkah (Simpan Keputusan -> Lanjutkan Menyimpan) saat ada pentashih belum selesai', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({
      success: true,
      data: {
        id: 'reg-two-step',
        title: 'Mushaf Two Step Override',
        status: 'TASHIH_IN_PROGRESS',
        assignments: [
          {
            id: 'asg-1',
            iteration: 1,
            stage: 'INITIAL',
            status: 'ASSIGNED',
            assignee: { name: 'Pentashih Pending' },
            reviews: [],
          },
        ],
      },
    });

    const approveSpy = vi.spyOn(tashihApi, 'approveDistribution').mockResolvedValue({ success: true });
    const onSuccess = vi.fn();

    render(<DistributorReviewDialog registrationId="reg-two-step" onClose={vi.fn()} onSuccess={onSuccess} />);

    await screen.findByText(/Reviu Hasil Sidang Pentashihan/i);
    openSendPath();

    // Tombol awal bertuliskan "Simpan Keputusan Distributor"
    const submitBtn = submitButton();
    expect(submitBtn).toBeInTheDocument();

    // Kotak peringatan belum tampil
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Klik pertama
    fireEvent.click(submitBtn);

    // API belum dipanggil
    expect(approveSpy).not.toHaveBeenCalled();

    // Kotak peringatan konfirmasi kuning muncul dengan token civic-warning
    const alertBox = screen.getByRole('alert');
    expect(alertBox).toBeInTheDocument();
    expect(alertBox).toHaveClass('bg-civic-warningSoft', 'border-civic-warningLine', 'text-civic-warning');
    expect(screen.getByText(/Konfirmasi Penyimpanan Sidang Belum Selesai/i)).toBeInTheDocument();
    expect(screen.getByText(/Masih ada penugasan pentashih yang belum selesai atau belum memiliki hasil sidang/i)).toBeInTheDocument();

    // Label tombol berubah menjadi "Lanjutkan Menyimpan"
    expect(screen.getByRole('button', { name: /Lanjutkan Menyimpan/i })).toBeInTheDocument();

    // Klik kedua
    fireEvent.click(screen.getByRole('button', { name: /Lanjutkan Menyimpan/i }));

    // API dipanggil dengan flag forceOverride dan allowIncompleteAssignments
    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith('reg-two-step', expect.objectContaining({
        result: 'PASSED',
        forceOverride: true,
        allowIncompleteAssignments: true,
      }));
      expect(onSuccess).toHaveBeenCalled();
    });
  });

  it('mereset kotak konfirmasi dan tombol saat distributor mengubah pilihan keputusan', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({
      success: true,
      data: {
        id: 'reg-reset-test',
        title: 'Mushaf Reset Test',
        status: 'TASHIH_IN_PROGRESS',
        assignments: [
          {
            id: 'asg-1',
            iteration: 1,
            stage: 'INITIAL',
            status: 'ASSIGNED',
            reviews: [],
          },
        ],
      },
    });

    render(<DistributorReviewDialog registrationId="reg-reset-test" onClose={vi.fn()} onSuccess={vi.fn()} />);

    await screen.findByText(/Reviu Hasil Sidang Pentashihan/i);
    openSendPath();

    // Klik pertama memicu state konfirmasi override
    fireEvent.click(submitButton());
    expect(screen.getByText(/Konfirmasi Penyimpanan Sidang Belum Selesai/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lanjutkan Menyimpan/i })).toBeInTheDocument();

    // Ubah pilihan ke "Kembalikan ke Penerbit (Perbaikan)"
    const revRadio = screen.getByRole('radio', { name: /Kembalikan ke Penerbit \(Perbaikan\)/i });
    fireEvent.click(revRadio);

    // Kotak konfirmasi hilang dan tombol kembali menjadi "Simpan Keputusan Distributor"
    expect(screen.queryByText(/Konfirmasi Penyimpanan Sidang Belum Selesai/i)).not.toBeInTheDocument();
    expect(submitButton()).toBeInTheDocument();
  });
});

