/**
 * Pengganti fetch untuk mengambil berkas (PDF, naskah, lampiran). Server diminta mengirim isinya sebagai JSON
 * agar aplikasi pengunduh (mis. IDM) tidak menyambarnya, lalu di sini dikembalikan menjadi Response biner biasa.
 */
export async function fetchFile(url, { headers, ...init } = {}) {
  const response = await fetch(url, { ...init, headers: { ...headers, 'X-File-As-Json': '1' } }).catch((error) => {
    if (error?.name === 'AbortError') throw error;
    throw new Error('Tidak dapat menghubungi server. Periksa koneksi internet Anda, lalu coba lagi.');
  });
  // Galat dan jawaban tanpa berkas ditangani pemanggil; respons biner berarti server belum mendukung header ini.
  if (!response.ok || !response.headers?.get?.('content-type')?.includes('application/json')) return response;
  const { data } = await response.clone().json();
  if (!data?.file_base64) return response;
  return new Response(Uint8Array.from(atob(data.file_base64), (char) => char.charCodeAt(0)), {
    headers: { 'Content-Type': data.mime_type, 'X-File-Name': encodeURIComponent(data.filename || '') },
  });
}
