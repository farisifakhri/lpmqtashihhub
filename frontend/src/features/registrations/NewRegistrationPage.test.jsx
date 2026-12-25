import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NewRegistrationPage, resolveMatchedServiceAndAddons } from './NewRegistrationPage';
import * as Auth from '@/features/auth/AuthContext';
import { masterApi } from '@/api/master.api';
import { registrationApi } from '@/api/registration.api';
import { fileApi } from '@/api/file.api';

describe('Publisher new registration handoff', () => {
  beforeEach(() => {
    global.URL.createObjectURL = vi.fn(() => 'blob:http://localhost/mock-receipt');
    global.URL.revokeObjectURL = vi.fn();
    vi.spyOn(masterApi, 'getJenisNaskahItems').mockResolvedValue({ data: [] });
    vi.spyOn(registrationApi, 'getReceiptPdf').mockResolvedValue(new Blob(['pdf content']));
  });

  it('menahan judul kurang dari 3 karakter dan menampilkan validasi di field', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    const createDraft = vi.spyOn(registrationApi, 'createDraft');
    render(<MemoryRouter><NewRegistrationPage /></MemoryRouter>);

    const title = await screen.findByRole('textbox', { name: /Nama Mushaf/i });
    fireEvent.change(title, { target: { value: ' A ' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Simpan Draf' })[0]);

    expect(await screen.findByText('Nama mushaf minimal 3 karakter.')).toBeInTheDocument();
    expect(title).toHaveAttribute('aria-invalid', 'true');
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('tautan perpanjangan membuka formulir dengan kategori dan nomor pendaftaran lama terisi', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { id: 'publisher', roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    vi.spyOn(registrationApi, 'listRegistrations').mockResolvedValue({ data: [] });
    render(<MemoryRouter initialEntries={['/publisher/new-registration?perpanjangan=REG-202412-0001']}><NewRegistrationPage /></MemoryRouter>);

    expect(await screen.findByLabelText(/Nomor Pendaftaran Mushaf Lama/)).toHaveValue('REG-202412-0001');
  });

  it('perpanjangan menawarkan naskah ber-STT saja dan mengisi nomor lamanya saat dipilih', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { id: 'publisher', roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    vi.spyOn(registrationApi, 'listRegistrations').mockResolvedValue({ data: [
      { id: 'lama-1', registration_no: 'REG-202412-0001', title: 'Mushaf Ber-STT', official_documents: [{ id: 'stt-1' }] },
      { id: 'lama-2', registration_no: 'REG-202412-0002', title: 'Mushaf Belum Ber-STT', official_documents: [] },
    ] });
    render(<MemoryRouter><NewRegistrationPage /></MemoryRouter>);

    fireEvent.change(await screen.findByRole('combobox', { name: /Kategori pendaftaran/i }), { target: { value: 'Perpanjangan Tanda Tashih' } });
    expect(await screen.findByRole('option', { name: /Mushaf Ber-STT/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Mushaf Belum Ber-STT/ })).not.toBeInTheDocument();

    const pilihan = screen.getByLabelText('Pilih Naskah Terdahulu dari Sistem');
    const nomor = screen.getByLabelText(/Nomor Pendaftaran Mushaf Lama/);
    fireEvent.change(pilihan, { target: { value: 'lama-1' } });
    expect(nomor).toHaveValue('REG-202412-0001');
    fireEvent.change(nomor, { target: { value: 'REG-202301-0009' } });
    expect(pilihan).toHaveValue('MANUAL');
  });

  it('restores an existing draft by ID into the form and keeps its saved attachment IDs', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { id: 'publisher', roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [{ id: 'svc1', name: 'Reguler', status: 'ACTIVE' }] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({ data: {
      id: 'draft-1', registration_no: 'REG-1', status: 'DRAFT', title: 'Mushaf Draft',
      registration_type: 'NEW', registration_category: 'NEW',
      foreign_metadata: { nama_mushaf: 'Mushaf Draft', nama_percetakan: 'Percetakan Uji', penanggung_jawab_produk: 'PJ Uji', penanggung_jawab_wa: '08123456789', penanggung_jawab_email: 'pj@example.com', jenis_naskah: ["1. Al-Qur'an 30 Juz"], jenis_mushaf: 'Mushaf Standar Usmani', kategori_pendaftaran: 'Mushaf Baru', sizes: [{ ukuran: '21 x 29', oplah: 100 }], surat_permohonan_file_id: 'file-surat' },
      service_type: { id: 'svc1' }, manuscripts: [{ id: 'm-1', seq_number: 1, title: 'Mushaf Draft', items: [{ role: 'DASAR', item: { code: 'JUZ30', name: "1. Al-Qur'an 30 Juz" } }], variants: [{ ukuran: '21 x 29', oplah: 100 }], files: [] }], manuscript_files: [{ type: 'SURAT_PERMOHONAN', file_id: 'file-surat' }],
    } });
    const createDraft = vi.spyOn(registrationApi, 'createDraft');
    render(<MemoryRouter initialEntries={['/publisher/new-registration?draftId=draft-1']}><Routes><Route path="/publisher/new-registration" element={<NewRegistrationPage />} /></Routes></MemoryRouter>);

    expect(await screen.findByPlaceholderText(/Contoh: Mushaf Al-Qur/)).toHaveValue('Mushaf Draft');
    expect(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf')).toHaveValue('PJ Uji');
    expect(registrationApi.getDetail).toHaveBeenCalledWith('draft-1');
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('removes an added ukuran dan oplah row while keeping the required first row', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [{ id: 'cat1', name: 'Mushaf' }] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [{ id: 'svc1', category_id: 'cat1', name: 'Reguler', base_fee: 1000 }] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    render(<MemoryRouter><NewRegistrationPage /></MemoryRouter>);

    await waitFor(() => expect(screen.getAllByPlaceholderText('Tulis oplah')).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: /Tambah Ukuran dan Oplah/i }));
    expect(screen.getAllByPlaceholderText('Tulis oplah')).toHaveLength(2);
    fireEvent.click(screen.getAllByTitle('Hapus baris ini')[1]);
    expect(screen.getAllByPlaceholderText('Tulis oplah')).toHaveLength(1);
    expect(screen.queryByTitle('Hapus baris ini')).not.toBeInTheDocument();
  });

  it('resets the dashboard scroll container after each successful step change without losing form data', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [{ id: 'cat1', name: 'Mushaf' }] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [{ id: 'svc1', category_id: 'cat1', name: 'Reguler', base_fee: 1000 }] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    render(
      <MemoryRouter>
        <main id="main-content"><NewRegistrationPage /></main>
      </MemoryRouter>
    );

    const scrollContainer = document.getElementById('main-content');
    const title = await screen.findByPlaceholderText(/Contoh: Mushaf Al-Qur/);
    const owner = screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf');
    fireEvent.change(title, { target: { value: 'Naskah Penerbit' } });
    fireEvent.change(owner, { target: { value: 'Penanggung Jawab' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)'), {
      target: { value: '29 x 20' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis oplah'), { target: { value: '1000' } });

    const changeStep = async (buttonName, stepNumber) => {
      scrollContainer.scrollTop = 700;
      fireEvent.click(screen.getByRole('button', { name: buttonName }));
      await waitFor(() => {
        const activeStep = document.querySelector('[aria-current="step"]');
        expect(activeStep).toHaveTextContent(`Langkah ${stepNumber}`);
        expect(activeStep).toHaveAttribute('aria-current', 'step');
      });
      expect(scrollContainer.scrollTop).toBe(0);
    };

    await changeStep('Lanjut: Langkah 2 (Jenis & Materi)', 2);
    expect(title).toHaveValue('Naskah Penerbit');
    await changeStep('Sebelumnya: Langkah 1', 1);
    await changeStep('Lanjut: Langkah 2 (Jenis & Materi)', 2);
    await changeStep('Lanjut: Langkah 3 (Berkas Persyaratan)', 3);

    fireEvent.change(document.getElementById('file-surat-permohonan'), {
      target: { files: [new File(['%PDF-1.4\n%%EOF'], 'surat.pdf', { type: 'application/pdf' })] },
    });
    fireEvent.change(document.getElementById('file-cover'), {
      target: { files: [new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9])], 'cover.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.change(document.getElementById('file-contoh-halaman'), {
      target: { files: [new File(['%PDF-1.4\n%%EOF'], 'contoh.pdf', { type: 'application/pdf' })] },
    });
    await waitFor(() => expect(screen.getAllByText('Valid')).toHaveLength(3));
    await changeStep('Lanjut: Langkah 4 (Tinjau & Kirim)', 4);
    await changeStep('Kembali ke Berkas', 3);
    await changeStep('Sebelumnya: Langkah 2', 2);
    await changeStep('Sebelumnya: Langkah 1', 1);
    expect(title).toHaveValue('Naskah Penerbit');
    expect(owner).toHaveValue('Penanggung Jawab');
  });

  it('keeps the form on step 1 and focuses oplah when a filled size has no oplah', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    render(
      <MemoryRouter>
        <main id="main-content"><NewRegistrationPage /></main>
      </MemoryRouter>
    );

    fireEvent.change(await screen.findByPlaceholderText(/Contoh: Mushaf Al-Qur/), {
      target: { value: 'Naskah Penerbit' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), {
      target: { value: 'Penanggung Jawab' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)'), {
      target: { value: '29 x 20' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 2 (Jenis & Materi)' }));

    expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Langkah 1');
    expect(screen.getByText('Oplah pada entri 1 wajib diisi.')).toBeInTheDocument();
    expect(document.getElementById('registration-size-0-oplah')).toHaveFocus();
  });

  it('requires ukuran and oplah before continuing, including whitespace-only values', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    render(
      <MemoryRouter>
        <main id="main-content"><NewRegistrationPage /></main>
      </MemoryRouter>
    );

    fireEvent.change(await screen.findByPlaceholderText(/Contoh: Mushaf Al-Qur/), {
      target: { value: 'Naskah Penerbit' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), {
      target: { value: 'Penanggung Jawab' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)'), {
      target: { value: '   ' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis oplah'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 2 (Jenis & Materi)' }));

    expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Langkah 1');
    expect(screen.getByText('Ukuran (cm) pada entri 1 wajib diisi.')).toBeInTheDocument();
    expect(document.getElementById('registration-size-0-ukuran')).toHaveFocus();
  });

  it('validates ukuran and oplah on every added row', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    render(<MemoryRouter><NewRegistrationPage /></MemoryRouter>);

    fireEvent.change(await screen.findByPlaceholderText(/Contoh: Mushaf Al-Qur/), {
      target: { value: 'Naskah Penerbit' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), {
      target: { value: 'Penanggung Jawab' },
    });
    fireEvent.change(screen.getAllByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)')[0], {
      target: { value: '29 x 20' },
    });
    fireEvent.change(screen.getAllByPlaceholderText('Tulis oplah')[0], { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Tambah Ukuran dan Oplah/i }));
    fireEvent.change(screen.getAllByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)')[1], {
      target: { value: 'A5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 2 (Jenis & Materi)' }));

    expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Langkah 1');
    expect(screen.getByText('Oplah pada entri 2 wajib diisi.')).toBeInTheDocument();
    expect(document.getElementById('registration-size-1-oplah')).toHaveFocus();
  });

  it('keeps the form on step 1 and focuses ukuran when only oplah is provided', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    render(<MemoryRouter><NewRegistrationPage /></MemoryRouter>);

    fireEvent.change(await screen.findByPlaceholderText(/Contoh: Mushaf Al-Qur/), {
      target: { value: 'Naskah Penerbit' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), {
      target: { value: 'Penanggung Jawab' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis oplah'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 2 (Jenis & Materi)' }));

    expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Langkah 1');
    expect(screen.getByText('Ukuran (cm) pada entri 1 wajib diisi.')).toBeInTheDocument();
    expect(document.getElementById('registration-size-0-ukuran')).toHaveFocus();
  });

  it('blocks navigation when the required jenis naskah selection is cleared', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    render(<MemoryRouter><NewRegistrationPage /></MemoryRouter>);

    fireEvent.change(await screen.findByPlaceholderText(/Contoh: Mushaf Al-Qur/), {
      target: { value: 'Naskah Penerbit' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), {
      target: { value: 'Penanggung Jawab' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)'), {
      target: { value: '29 x 20' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis oplah'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 2 (Jenis & Materi)' }));
    fireEvent.click(screen.getByRole('checkbox', { name: "Al-Qur'an 30 Juz" }));
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 3 (Berkas Persyaratan)' }));

    expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Langkah 2');
    expect(screen.getByText('Pilih minimal satu jenis naskah mushaf yang didaftarkan.')).toBeInTheDocument();
    expect(document.getElementById('registration-jenis-naskah')).toHaveFocus();
  });

  it('uses Data Induk labels (not UUIDs) so the default and chosen jenis naskah stay visible', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    masterApi.getJenisNaskahItems.mockResolvedValue({ data: [
      { id: 'ad93878f-0000', code: 'JUZ30', name: "Al-Qur'an 30 Juz", group_number: 1, role: 'DASAR', status: 'ACTIVE' },
      { id: 'uuid-yasin', code: 'YASIN', name: 'Surah Yasin dan Bacaan Tahlil', group_number: 1, role: 'DASAR', status: 'ACTIVE' },
      { id: 'uuid-tafsir', code: 'TAFSIR', name: 'Tafsir', group_number: 3, role: 'TAMBAHAN', status: 'ACTIVE' },
    ] });
    render(<MemoryRouter><NewRegistrationPage /></MemoryRouter>);

    fireEvent.change(await screen.findByPlaceholderText(/Contoh: Mushaf Al-Qur/), { target: { value: 'Naskah Penerbit' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), { target: { value: 'Penanggung Jawab' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)'), { target: { value: '29 x 20' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis oplah'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 2 (Jenis & Materi)' }));

    const juz30 = await screen.findByRole('checkbox', { name: "Al-Qur'an 30 Juz" });
    expect(juz30).toBeChecked();
    fireEvent.click(juz30);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Surah Yasin dan Bacaan Tahlil' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tafsir' }));

    expect(screen.getByRole('checkbox', { name: "Al-Qur'an 30 Juz" })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Surah Yasin dan Bacaan Tahlil' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Tafsir' })).toBeChecked();
  });

  it('jenis naskah (bagian 1) wajib dan hanya satu; fitur saja tidak cukup', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    masterApi.getJenisNaskahItems.mockResolvedValue({ data: [
      { id: 'u-juz', code: 'JUZ30', name: "Al-Qur'an 30 Juz", group_number: 1, role: 'DASAR', status: 'ACTIVE' },
      { id: 'u-yasin', code: 'YASIN', name: 'Surah Yasin dan Bacaan Tahlil', group_number: 1, role: 'DASAR', status: 'ACTIVE' },
      { id: 'u-tafsir', code: 'TAFSIR', name: 'Tafsir', group_number: 3, role: 'TAMBAHAN', status: 'ACTIVE' },
      { id: 'u-cetak', code: 'CETAK', name: 'Cetak', group_number: 2, role: 'DASAR', status: 'ACTIVE' },
      { id: 'u-digital', code: 'DIGITAL', name: 'Digital', group_number: 2, role: 'DASAR', status: 'ACTIVE' },
    ] });
    render(<MemoryRouter><NewRegistrationPage /></MemoryRouter>);

    fireEvent.change(await screen.findByPlaceholderText(/Contoh: Mushaf Al-Qur/), { target: { value: 'Naskah Penerbit' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), { target: { value: 'Penanggung Jawab' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)'), { target: { value: '29 x 20' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis oplah'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 2 (Jenis & Materi)' }));

    // Memilih Yasin menggantikan 30 Juz (hanya satu jenis naskah yang dihitung)
    const juz30 = await screen.findByRole('checkbox', { name: "Al-Qur'an 30 Juz" });
    expect(juz30).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Surah Yasin dan Bacaan Tahlil' }));
    expect(juz30).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Surah Yasin dan Bacaan Tahlil' })).toBeChecked();

    // Media penerbitan juga hanya satu: Digital menggantikan Cetak
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cetak' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Digital' }));
    expect(screen.getByRole('checkbox', { name: 'Cetak' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Digital' })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Digital' }));

    // Fitur dan media saja tidak cukup
    fireEvent.click(screen.getByRole('checkbox', { name: 'Surah Yasin dan Bacaan Tahlil' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tafsir' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cetak' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 3 (Berkas Persyaratan)' }));
    expect(screen.getByText("Pilih satu jenis naskah pada bagian 1. Mushaf Al-Qur'an dan Bacaan Lainnya.")).toBeInTheDocument();
    expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Langkah 2');
  });

  it.each([
    ["1. Mushaf Al-Qur'an Audio", '2. Audio'],
    ["1. Mushaf Al-Qur'an Audio"],
    ["1. Al-Qur'an 30 Juz", '2. Audio'],
  ])('jenis naskah audio dari Data Induk mewajibkan tautan di Langkah 3 (%s)', async (...jenisNaskah) => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { id: 'publisher', roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    masterApi.getJenisNaskahItems.mockResolvedValue({ data: [
      { id: 'u-juz', code: 'JUZ30', name: "Al-Qur'an 30 Juz", group_number: 1, role: 'DASAR', status: 'ACTIVE' },
      { id: 'u-audio', code: 'MUSHAF_AUDIO', name: "Mushaf Al-Qur'an Audio", group_number: 1, role: 'DASAR', status: 'ACTIVE' },
      { id: 'u-media', code: 'AUDIO', name: 'Audio', group_number: 2, role: 'DASAR', status: 'ACTIVE' },
    ] });
    render(<MemoryRouter><NewRegistrationPage /></MemoryRouter>);

    fireEvent.change(await screen.findByPlaceholderText(/Contoh: Mushaf Al-Qur/), { target: { value: 'Mushaf Audio' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), { target: { value: 'Penanggung Jawab' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)'), { target: { value: '29 x 20' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis oplah'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 2 (Jenis & Materi)' }));
    for (const label of jenisNaskah) {
      const box = await screen.findByRole('checkbox', { name: label.slice(3) });
      if (!box.checked) fireEvent.click(box);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 3 (Berkas Persyaratan)' }));
    expect(screen.getByLabelText('Tautan Naskah (HTTPS)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 4 (Tinjau & Kirim)' }));
    expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Langkah 3');
    expect(screen.getByText('Tautan naskah audio/visual wajib disediakan.')).toBeInTheDocument();
  });

  it.each([
    [["1. Al-Qur'an 30 Juz", '2. Audio'], 'svc-av'],
    [["1. Mushaf Al-Qur'an Audio"], 'svc-av'],
    [["1. Al-Qur'an 30 Juz", '2. Audio/Visual'], 'svc-av'],
    [["1. Al-Qur'an 30 Juz", '2. Cetak'], 'svc-30'],
  ])('jenis layanan untuk %s adalah %s', (selectedJenisNaskah, expected) => {
    const { matchedService } = resolveMatchedServiceAndAddons({
      selectedJenisNaskah,
      serviceTypes: [
        { id: 'svc-30', name: "Mushaf Al-Qur'an 30 Juz", status: 'ACTIVE' },
        { id: 'svc-av', name: "Al-Qur'an Audio/Visual", status: 'ACTIVE' },
      ],
    });
    expect(matchedService.id).toBe(expected);
  });

  it('blocks submission navigation when required files are missing and focuses the first file', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    render(<MemoryRouter><NewRegistrationPage /></MemoryRouter>);

    fireEvent.change(await screen.findByPlaceholderText(/Contoh: Mushaf Al-Qur/), {
      target: { value: 'Naskah Penerbit' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), {
      target: { value: 'Penanggung Jawab' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)'), {
      target: { value: '29 x 20' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tulis oplah'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 2 (Jenis & Materi)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 3 (Berkas Persyaratan)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Langkah 4 (Tinjau & Kirim)' }));

    expect(document.querySelector('[aria-current="step"]')).toHaveTextContent('Langkah 3');
    expect(screen.getByText('Surat permohonan tanda tashih (PDF) wajib diunggah sebelum mengirim.')).toBeInTheDocument();
    expect(document.getElementById('file-surat-permohonan')).toHaveFocus();
  });

  it('mewajibkan nama penanggung jawab sejak simpan draf', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    const createDraft = vi.spyOn(registrationApi, 'createDraft');
    render(<MemoryRouter><NewRegistrationPage /></MemoryRouter>);

    const title = await screen.findByRole('textbox', { name: /Nama Mushaf/i });
    fireEvent.change(title, { target: { value: 'Mushaf Baru' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Simpan Draf' })[0]);

    const owner = screen.getByRole('textbox', { name: /Nama Penanggung Jawab Produk\/Mushaf/i });
    expect(await screen.findByText('Nama penanggung jawab produk/mushaf wajib diisi.')).toBeInTheDocument();
    expect(owner).toHaveAttribute('aria-invalid', 'true');
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('creates one draft when clicking Simpan Draf', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [{ id: 'cat1', name: 'Mushaf' }] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [{ id: 'svc1', category_id: 'cat1', name: 'Reguler', base_fee: 1000 }] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    vi.spyOn(registrationApi, 'createDraft').mockResolvedValue({ data: { id: 'new-draft', registration_no: 'REG-NEW' } });
    vi.spyOn(registrationApi, 'submitRegistration').mockResolvedValue({});
    render(
      <MemoryRouter initialEntries={['/publisher/new-registration']}>
        <Routes>
          <Route path="/publisher/new-registration" element={<NewRegistrationPage />} />
        </Routes>
      </MemoryRouter>
    );
    const draftButtons = screen.getAllByRole('button', { name: 'Simpan Draf' });
    await waitFor(() => expect(draftButtons[0]).toBeEnabled());
    fireEvent.change(screen.getByPlaceholderText(/Contoh: Mushaf Al-Qur/), { target: { value: 'Naskah baru penerbit' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), { target: { value: 'Penanggung Jawab Penerbit' } });
    fireEvent.click(draftButtons[0]);
    await waitFor(() => {
      expect(registrationApi.createDraft).toHaveBeenCalledTimes(1);
    });
    expect(registrationApi.submitRegistration).not.toHaveBeenCalled();
  });

  it('renders foreign mushaf fields when Mushaf Luar Negeri is selected and creates foreign registration draft', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [{ id: 'cat1', name: 'Mushaf' }] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({
      data: [
        { id: 'svc1', category_id: 'cat1', name: 'Mushaf Al-Qur\'an 30 Juz', status: 'ACTIVE' },
        { id: 'svc-ln', category_id: 'cat1', name: 'Mushaf Al-Qur\'an Luar Negeri', status: 'ACTIVE' },
      ],
    });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    vi.spyOn(registrationApi, 'createDraft').mockResolvedValue({
      data: { id: 'ln-draft', registration_no: 'REG-LN-001' },
    });

    render(
      <MemoryRouter initialEntries={['/publisher/new-registration']}>
        <Routes>
          <Route path="/publisher/new-registration" element={<NewRegistrationPage />} />
        </Routes>
      </MemoryRouter>
    );

    const draftButtons = screen.getAllByRole('button', { name: 'Simpan Draf' });
    await waitFor(() => expect(draftButtons[0]).toBeEnabled());

    // Initially Nama Percetakan is present
    expect(screen.getByPlaceholderText('Tulis nama percetakan')).toBeInTheDocument();

    // Select 'Mushaf Luar Negeri'
    fireEvent.change(screen.getByDisplayValue('Mushaf Baru'), { target: { value: 'Mushaf Luar Negeri' } });

    // Nama Percetakan should now be hidden
    expect(screen.queryByPlaceholderText('Tulis nama percetakan')).not.toBeInTheDocument();

    // The 4 foreign fields should now be present
    expect(screen.getByRole('combobox', { name: /Negara asal mushaf/i }) || screen.getByText('Pilih negara asal mushaf')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Tulis Nama penerbit asal Mushaf')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Tulis Nama lembaga pentashih asal Mushaf')).toBeInTheDocument();
    expect(screen.getByText(/Unggah tanda tashih dari lembaga pentashih mushaf asal/i)).toBeInTheDocument();

    // Fill form
    fireEvent.change(screen.getByPlaceholderText(/Contoh: Mushaf Al-Qur/), { target: { value: 'Mushaf Madinah King Fahd' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), { target: { value: 'Penanggung Jawab Penerbit' } });
    fireEvent.change(screen.getByDisplayValue('Pilih negara asal mushaf'), { target: { value: 'Arab Saudi' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis Nama penerbit asal Mushaf'), { target: { value: 'Mujamma Al Malik Fahd' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis Nama lembaga pentashih asal Mushaf'), { target: { value: 'Lajnah Ilmiyyah Madinah' } });

    // Submit via Simpan Draf
    fireEvent.click(draftButtons[0]);

    await waitFor(() => {
      expect(registrationApi.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Mushaf Madinah King Fahd',
          registration_type: 'FOREIGN_MANUSCRIPT',
          registration_category: 'FOREIGN_MANUSCRIPT',
          service_type_id: 'svc-ln',
          foreign_metadata: expect.objectContaining({
            country_of_origin: 'Arab Saudi',
            foreign_publisher_name: 'Mujamma Al Malik Fahd',
            foreign_tashih_institution: 'Lajnah Ilmiyyah Madinah',
          }),
        })
      );
    });
  });

  it('menampilkan modal konfirmasi dengan peringatan REV-07 dan mengirim permohonan langsung tanpa perlu submit dua kali', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [{ id: 'cat1', name: 'Mushaf' }] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [{ id: 'svc1', category_id: 'cat1', name: 'Reguler', status: 'ACTIVE' }] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    vi.spyOn(fileApi, 'upload').mockResolvedValue({ id: 'file-mock-uuid' });
    vi.spyOn(registrationApi, 'createDraft').mockResolvedValue({ data: { id: 'new-reg-1', registration_no: 'REG-202610-0001' } });
    vi.spyOn(registrationApi, 'addManuscript').mockResolvedValue({});
    vi.spyOn(registrationApi, 'submitRegistration').mockResolvedValue({});

    render(
      <MemoryRouter initialEntries={['/publisher/new-registration']}>
        <Routes>
          <Route path="/publisher/new-registration" element={<NewRegistrationPage />} />
          <Route path="/publisher/registrations/new-reg-1" element={<div>Halaman Detail Permohonan</div>} />
        </Routes>
      </MemoryRouter>
    );

    const submitButtons = screen.getAllByRole('button', { name: 'Kirim Permohonan' });
    await waitFor(() => expect(submitButtons[0]).toBeEnabled());

    // Isi formulir
    fireEvent.change(screen.getByPlaceholderText(/Contoh: Mushaf Al-Qur/), { target: { value: 'Mushaf Al-Bayan Test' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), { target: { value: 'Ahmad Fauzi' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)'), { target: { value: '29 x 20' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis oplah'), { target: { value: '1000' } });

    // Mock upload file untuk 3 file wajib
    const file1 = new File(['%PDF-1.4\n%%EOF'], 'surat_permohonan.pdf', { type: 'application/pdf' });
    const file2 = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9])], 'cover.jpg', { type: 'image/jpeg' });
    const file3 = new File(['%PDF-1.4\n%%EOF'], 'contoh_halaman.pdf', { type: 'application/pdf' });

    const allInputs = document.querySelectorAll('input[type="file"]');
    if (allInputs[0]) fireEvent.change(allInputs[0], { target: { files: [file1] } });
    if (allInputs[1]) fireEvent.change(allInputs[1], { target: { files: [file2] } });
    if (allInputs[2]) fireEvent.change(allInputs[2], { target: { files: [file3] } });

    await waitFor(() => expect(screen.getAllByText('Valid')).toHaveLength(3));

    // Klik Kirim Permohonan
    fireEvent.click(submitButtons[0]);

    // Modal konfirmasi muncul dengan teks peringatan REV-07
    expect(await screen.findByText('Konfirmasi Pengiriman Permohonan STT')).toBeInTheDocument();
    expect(screen.getByText(/Pastikan semua data bertanda bintang \(\*\) telah diisi dan dipastikan benar sebelum mengirim/i)).toBeInTheDocument();

    // Klik tombol konfirmasi pengiriman di modal
    const confirmButton = screen.getByRole('button', { name: 'Ya, Kirim Permohonan' });
    fireEvent.click(confirmButton);

    // Verifikasi one-step submission
    await waitFor(() => {
      expect(registrationApi.createDraft).toHaveBeenCalledTimes(1);
      expect(registrationApi.submitRegistration).toHaveBeenCalledWith('new-reg-1');
    });

    expect(await screen.findByText('Halaman Detail Permohonan')).toBeInTheDocument();
  });

  it('memetakan transliterasi dan materi tambahan ke service type dan addon tanpa menampilkan kartu kalkulasi di penerbit', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [{ id: 'cat1', name: 'Mushaf Cetak' }] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({
      data: [
        { id: 'svc-std', category_id: 'cat1', name: "Mushaf Al-Qur'an 30 Juz", base_fee: 1000000, duration_initial: 15, status: 'ACTIVE' },
        { id: 'svc-trans', category_id: 'cat1', name: "Mushaf Al-Qur'an Transliterasi", base_fee: 1000000, duration_initial: 22, status: 'ACTIVE' },
      ],
    });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({
      data: [{ id: 'addon-materi-id', code: 'ADD-MATERI', name: 'Tambahan materi selain konten ayat', fee: 500000, status: 'ACTIVE' }],
    });
    vi.spyOn(registrationApi, 'createDraft').mockResolvedValue({ data: { id: 'reg-trans-1', registration_no: 'REG-TR-001' } });

    render(
      <MemoryRouter initialEntries={['/publisher/new-registration']}>
        <Routes>
          <Route path="/publisher/new-registration" element={<NewRegistrationPage />} />
        </Routes>
      </MemoryRouter>
    );

    const draftButtons = screen.getAllByRole('button', { name: 'Simpan Draf' });
    await waitFor(() => expect(draftButtons[0]).toBeEnabled());

    // Pastikan tidak ada Bagian IV / Estimasi Tarif PNBP di halaman penerbit
    expect(screen.queryByText(/IV\. Estimasi Tarif PNBP/i)).not.toBeInTheDocument();

    // Isi formulir
    fireEvent.change(screen.getByPlaceholderText(/Contoh: Mushaf Al-Qur/), { target: { value: 'Mushaf Transliterasi Nusantara' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), { target: { value: 'Ahmad Transliterasi' } });

    // Pilih jenis naskah "3. Transliterasi"
    const transliterasiCheckbox = screen.getByLabelText('Transliterasi');
    fireEvent.click(transliterasiCheckbox);

    // Pilih materi tambahan "Hadis"
    const hadisCheckbox = screen.getByLabelText('Hadis');
    fireEvent.click(hadisCheckbox);

    // Klik Simpan Draf
    fireEvent.click(draftButtons[0]);

    // Verifikasi createDraft menerima service_type_id svc-trans dan addon_ids
    await waitFor(() => {
      expect(registrationApi.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Mushaf Transliterasi Nusantara',
          service_type_id: 'svc-trans',
          addon_ids: expect.arrayContaining(['addon-materi-id']),
        })
      );
    });
  });

  it('does NOT attach ADD-MATERI addon when only Bagian II materi pelengkap is selected without Group 3 jenis naskah', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [{ id: 'cat1', name: 'Mushaf' }] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({
      data: [
        { id: 'svc-std', category_id: 'cat1', name: "Mushaf Al-Qur'an 30 Juz", base_fee: 1000000, duration_initial: 15, status: 'ACTIVE' },
      ],
    });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({
      data: [{ id: 'addon-materi-id', code: 'ADD-MATERI', name: 'Tambahan materi selain konten ayat', fee: 500000, status: 'ACTIVE' }],
    });
    vi.spyOn(registrationApi, 'createDraft').mockResolvedValue({ data: { id: 'reg-std-1', registration_no: 'REG-STD-001' } });

    render(
      <MemoryRouter initialEntries={['/publisher/new-registration']}>
        <Routes>
          <Route path="/publisher/new-registration" element={<NewRegistrationPage />} />
        </Routes>
      </MemoryRouter>
    );

    const draftButtons = screen.getAllByRole('button', { name: 'Simpan Draf' });
    await waitFor(() => expect(draftButtons[0]).toBeEnabled());

    fireEvent.change(screen.getByPlaceholderText(/Contoh: Mushaf Al-Qur/), { target: { value: 'Mushaf Standar dengan Hadis' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), { target: { value: 'Ahmad Hadis' } });

    // Pilih materi tambahan "Hadis" di Bagian II
    const hadisCheckbox = screen.getByLabelText('Hadis');
    fireEvent.click(hadisCheckbox);

    // Klik Simpan Draf
    fireEvent.click(draftButtons[0]);

    // Verifikasi createDraft TIDAK menyertakan addon-materi-id
    await waitFor(() => {
      expect(registrationApi.createDraft).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Mushaf Standar dengan Hadis',
          service_type_id: 'svc-std',
          addon_ids: [],
        })
      );
    });
  });

  it('menampilkan detail nama berkas dan field bermasalah di Langkah 4 ketika server menolak unggahan berkas', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [{ id: 'cat1', name: 'Mushaf' }] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [{ id: 'svc1', category_id: 'cat1', name: 'Reguler', status: 'ACTIVE' }] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });
    vi.spyOn(fileApi, 'upload').mockRejectedValueOnce(new Error('Format tidak cocok di server'));

    render(
      <MemoryRouter initialEntries={['/publisher/new-registration']}>
        <Routes>
          <Route path="/publisher/new-registration" element={<NewRegistrationPage />} />
        </Routes>
      </MemoryRouter>
    );

    const submitButtons = screen.getAllByRole('button', { name: 'Kirim Permohonan' });
    await waitFor(() => expect(submitButtons[0]).toBeEnabled());

    fireEvent.change(screen.getByPlaceholderText(/Contoh: Mushaf Al-Qur/), { target: { value: 'Mushaf Uji Error' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), { target: { value: 'Ahmad Penguji' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)'), { target: { value: '29 x 20' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis oplah'), { target: { value: '1000' } });

    fireEvent.change(document.getElementById('file-surat-permohonan'), {
      target: { files: [new File(['%PDF-1.4\n%%EOF'], 'surat_ok.pdf', { type: 'application/pdf' })] },
    });
    fireEvent.change(document.getElementById('file-cover'), {
      target: { files: [new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9])], 'sampul_bermasalah.png', { type: 'image/png' })] },
    });
    fireEvent.change(document.getElementById('file-contoh-halaman'), {
      target: { files: [new File(['%PDF-1.4\n%%EOF'], 'contoh_ok.pdf', { type: 'application/pdf' })] },
    });

    await waitFor(() => expect(screen.getAllByText('Valid')).toHaveLength(3));

    fireEvent.click(submitButtons[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Ya, Kirim Permohonan' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Gambar Cover / Sampul Mushaf');
    expect(alert).toHaveTextContent('sampul_bermasalah.png');
    expect(alert).toHaveTextContent('Format tidak cocok di server');
  });

  it('menampilkan berkas ke-4 (Bukti Pentashihan Internal) di modal Konfirmasi Pengiriman STT dan mengirimnya ke backend', async () => {
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { roles: ['PENERBIT'] } });
    vi.spyOn(masterApi, 'getCategories').mockResolvedValue({ data: [{ id: 'cat1', name: 'Mushaf' }] });
    vi.spyOn(masterApi, 'getServiceTypes').mockResolvedValue({ data: [{ id: 'svc1', category_id: 'cat1', name: 'Reguler', status: 'ACTIVE' }] });
    vi.spyOn(masterApi, 'getAddons').mockResolvedValue({ data: [] });

    const uploadSpy = vi.spyOn(fileApi, 'upload').mockImplementation(async (file) => ({
      id: `uploaded-${file.name}`,
    }));
    const createDraftSpy = vi.spyOn(registrationApi, 'createDraft').mockResolvedValue({
      data: { id: 'new-reg-4', registration_no: 'REG-202612-0004' },
    });
    vi.spyOn(registrationApi, 'submitRegistration').mockResolvedValue({
      data: { id: 'new-reg-4', registration_no: 'REG-202612-0004' },
    });

    render(
      <MemoryRouter initialEntries={['/publisher/new-registration']}>
        <Routes>
          <Route path="/publisher/new-registration" element={<NewRegistrationPage />} />
          <Route path="/publisher/registrations/new-reg-4" element={<div>Halaman Detail Permohonan 4 Berkas</div>} />
        </Routes>
      </MemoryRouter>
    );

    const submitButtons = screen.getAllByRole('button', { name: 'Kirim Permohonan' });
    await waitFor(() => expect(submitButtons[0]).toBeEnabled());

    fireEvent.change(screen.getByPlaceholderText(/Contoh: Mushaf Al-Qur/), { target: { value: 'Mushaf 4 Berkas Lengkap' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis nama penanggung jawab Produk/Mushaf'), { target: { value: 'Ahmad Lengkap' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis ukuran (cth: 29,7 x 20)'), { target: { value: '21 x 29,7' } });
    fireEvent.change(screen.getByPlaceholderText('Tulis oplah'), { target: { value: '2000' } });

    // Pilih "Ya, sudah" pada bagian opsional Tashih Internal lalu unggah berkas ke-4
    fireEvent.click(screen.getByLabelText('Ya, sudah'));

    const file1 = new File(['%PDF-1.4\n%%EOF'], 'surat_permohonan.pdf', { type: 'application/pdf' });
    const file2 = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9])], 'cover.jpg', { type: 'image/jpeg' });
    const file3 = new File(['%PDF-1.4\n%%EOF'], 'contoh_halaman.pdf', { type: 'application/pdf' });
    const file4 = new File(['%PDF-1.4\n%%EOF'], 'bukti_tashih_internal.pdf', { type: 'application/pdf' });

    fireEvent.change(document.getElementById('file-surat-permohonan'), { target: { files: [file1] } });
    fireEvent.change(document.getElementById('file-cover'), { target: { files: [file2] } });
    fireEvent.change(document.getElementById('file-contoh-halaman'), { target: { files: [file3] } });
    fireEvent.change(document.getElementById('file-bukti-tashih-internal'), { target: { files: [file4] } });

    await waitFor(() => expect(screen.getAllByText('Valid')).toHaveLength(3));
    await waitFor(() => expect(screen.getAllByText('bukti_tashih_internal.pdf').length).toBeGreaterThanOrEqual(1));

    fireEvent.click(submitButtons[0]);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Konfirmasi Pengiriman Permohonan STT')).toBeInTheDocument();
    expect(within(dialog).getByText('Berkas Digital Terlampir:')).toBeInTheDocument();
    expect(within(dialog).getByText(/Surat Permohonan:/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Cover Mushaf:/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Contoh Halaman \(1–3\):/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Bukti Pentashihan Internal:/)).toBeInTheDocument();
    expect(within(dialog).getByText('bukti_tashih_internal.pdf')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Ya, Kirim Permohonan' }));

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(4);
      expect(createDraftSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          bukti_tashih_internal_file_id: 'uploaded-bukti_tashih_internal.pdf',
          foreign_metadata: expect.objectContaining({
            sudah_tashih_internal: true,
            bukti_tashih_internal_file_id: 'uploaded-bukti_tashih_internal.pdf',
          }),
        })
      );
      expect(registrationApi.submitRegistration).toHaveBeenCalledWith('new-reg-4');
    });

    expect(await screen.findByText('Halaman Detail Permohonan 4 Berkas')).toBeInTheDocument();
  });
});
