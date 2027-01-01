import { withFileExtension } from './stored-file-name';

// Hanya jenis yang benar-benar ditampilkan browser; HEIC, TIFF, Word, dan APK diunduh dengan nama yang benar.
const PREVIEWABLE = /^(application\/pdf|image\/(png|jpeg|webp|gif|bmp|avif))\b/;
export const isPreviewable = (mime = '') => PREVIEWABLE.test(mime);

export function downloadBlob(blob, filename = 'dokumen') {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = withFileExtension(filename, blob.type).replace(/[\\/:*?"<>|]/g, '-');
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Safari dan Firefox membatalkan unduhan bila alamatnya dicabut saat itu juga.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Tab dibuka langsung saat klik agar tidak diblokir, lalu diisi setelah berkas dimuat. Bila tab tetap diblokir
 * atau jenisnya tidak dapat ditampilkan, berkas diunduh; halaman aplikasi tidak pernah ditimpa.
 */
export async function openBlobInTab(loadBlob, filename) {
  const tab = window.open('', '_blank');
  try {
    const blob = await loadBlob();
    if (!tab || !isPreviewable(blob.type)) {
      tab?.close();
      downloadBlob(blob, filename);
      return;
    }
    const url = URL.createObjectURL(blob);
    tab.opener = null;
    tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    tab?.close();
    throw error;
  }
}
