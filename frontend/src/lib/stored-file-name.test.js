import { describe, it, expect } from 'vitest';
import { storedFileName, fileSizeLabel, withFileExtension } from './stored-file-name';

describe('storedFileName', () => {
  it('memakai nama asli, atau ekstensi dari tipe berkas bila nama tidak ada', () => {
    expect(storedFileName({ file_name: 'rekap.docx', mime_type: 'application/pdf' }, 'Rekap')).toBe('rekap.docx');
    expect(storedFileName({ mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }, 'Rekap')).toBe('Rekap.docx');
    expect(storedFileName(null, 'Rekap')).toBe('Rekap');
  });
  it('ukuran berkas dalam KB/MB', () => {
    expect(fileSizeLabel(0)).toBe('');
    expect(fileSizeLabel(2048)).toBe('2 KB');
    expect(fileSizeLabel(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});

describe('withFileExtension', () => {
  it.each([
    ['Sampul.pdf', 'image/png', 'Sampul.png'],
    ['Sampul', 'image/webp', 'Sampul.webp'],
    ['aplikasi.pdf', 'application/vnd.android.package-archive', 'aplikasi.apk'],
    ['Surat No. 5', 'application/pdf; charset=binary', 'Surat No. 5.pdf'],
    ['foto.JPEG', 'image/jpeg', 'foto.JPEG'],
    ['rekap.docx', 'application/zip', 'rekap.docx'],
    ['catatan.pdf', 'application/octet-stream', 'catatan.pdf'],
  ])('%s (%s) menjadi %s', (name, mime, expected) => expect(withFileExtension(name, mime)).toBe(expected));
});
