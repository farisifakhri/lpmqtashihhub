import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiUpload, UPLOAD_INTERRUPTED, UPLOAD_RESPONSE_LOST } from './client';

// XHR palsu: tiap test menentukan apa yang terjadi setelah send().
let script;
class FakeXhr {
  constructor() { this.upload = {}; this.headers = {}; FakeXhr.last = this; }
  open(method, url) { this.method = method; this.url = url; }
  setRequestHeader(name, value) { this.headers[name] = value; }
  send() { queueMicrotask(() => script(this)); }
}
const progress = (xhr, loaded, total) => xhr.upload.onprogress?.({ lengthComputable: true, loaded, total });

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const stub = (fn) => { script = fn; vi.stubGlobal('XMLHttpRequest', FakeXhr); };

describe('apiUpload', () => {
  it('melaporkan kemajuan, menahan 99% sampai unggah selesai, lalu mengembalikan JSON', async () => {
    stub((xhr) => {
      progress(xhr, 50, 100);
      progress(xhr, 100, 100);
      xhr.upload.onload();
      xhr.status = 201; xhr.responseText = JSON.stringify({ success: true, data: { kode_pendaftaran: 'PNB-1' } });
      xhr.onload();
    });
    localStorage.setItem('lpmq_token', 'jwt');
    const seen = [];
    const res = await apiUpload('/publisher-registrations', new FormData(), { onProgress: (p) => seen.push(p) });
    expect(seen).toEqual([50, 99, 100]);
    expect(res.data.kode_pendaftaran).toBe('PNB-1');
    expect(FakeXhr.last.method).toBe('POST');
    expect(FakeXhr.last.headers.Authorization).toBe('Bearer jwt');
    expect(FakeXhr.last.headers['Content-Type']).toBeUndefined();
  });

  it('putus sebelum berkas terkirim → UPLOAD_INTERRUPTED (aman dikirim ulang)', async () => {
    stub((xhr) => { progress(xhr, 30, 100); xhr.onerror(); });
    await expect(apiUpload('/x', new FormData())).rejects.toMatchObject({ status: 0, data: { code: UPLOAD_INTERRUPTED } });
  });

  it('putus setelah berkas terkirim → UPLOAD_RESPONSE_LOST (periksa dulu sebelum kirim ulang)', async () => {
    stub((xhr) => { xhr.upload.onload(); xhr.ontimeout(); });
    await expect(apiUpload('/x', new FormData())).rejects.toMatchObject({
      status: 0, data: { code: UPLOAD_RESPONSE_LOST }, message: expect.stringContaining('mungkin sudah tercatat'),
    });
  });

  it('meneruskan galat HTTP dengan data dan pesan backend', async () => {
    stub((xhr) => {
      xhr.status = 409; xhr.responseText = JSON.stringify({ code: 'DUPLICATE_ACTIVE_REGISTRATION', message: 'NPWP sudah terdaftar.' });
      xhr.onload();
    });
    await expect(apiUpload('/x', new FormData(), { method: 'PUT' })).rejects.toMatchObject({
      status: 409, message: 'NPWP sudah terdaftar.', data: { code: 'DUPLICATE_ACTIVE_REGISTRATION' },
    });
    expect(FakeXhr.last.method).toBe('PUT');
  });

  it('memakai pesan status bila proxy mengirim HTML', async () => {
    stub((xhr) => { xhr.status = 504; xhr.responseText = '<html>Gateway Timeout</html>'; xhr.onload(); });
    await expect(apiUpload('/x', new FormData())).rejects.toMatchObject({ status: 504, message: expect.stringContaining('belum merespons tepat waktu') });
  });
});
