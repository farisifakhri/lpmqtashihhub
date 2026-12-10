import { MAX_DOC_BYTES } from '../services/storage.service.js';

// Penolakan dini (ukuran, sesi, batas unggah) dikirim sebelum isi berkas selesai dibaca; bila langsung dijawab,
// koneksi diputus dan browser hanya melihat "Failed to fetch". Jawaban ditahan sampai isi berkas habis dibaca
// agar pesan aslinya sampai ke penerbit. Berkas jauh di atas batas tetap diputus agar tidak dibaca tanpa batas.
export const replyAfterUploadBody = (req, res, next) => {
  const end = res.end;
  res.end = function (...args) {
    const clen = Number(req.get('content-length')) || 0;
    if (req.readableEnded || clen > 2 * MAX_DOC_BYTES) return end.apply(this, args);
    req.once('end', () => end.apply(this, args));
    req.resume();
    return this;
  };
  next();
};
