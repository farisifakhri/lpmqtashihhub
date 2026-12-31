// Aplikasi pengunduh (mis. IDM) menyambar setiap respons application/pdf walau hanya dimuat untuk pratinjau,
// sehingga berkas terunduh sendiri dan pratinjau gagal. Isi berkas karena itu dikirim sebagai JSON base64.
export const sendFileAsJson = (res, bytes, { mimeType = 'application/pdf', filename } = {}) =>
  res.json({ success: true, data: { file_base64: bytes.toString('base64'), mime_type: mimeType, filename } });

/** Permintaan ber-header X-File-As-Json (fetchFile di frontend) menerima berkas biner sebagai JSON; klien lain tidak berubah. */
export const fileAsJson = (req, res, next) => {
  if (!req.get('X-File-As-Json')) return next();
  const { send } = res;
  res.send = function sendFile(body) {
    // res.json memanggil res.send lagi dengan teks, jadi fungsi asli dikembalikan lebih dulu.
    res.send = send;
    if (!Buffer.isBuffer(body)) return res.send(body);
    const mimeType = String(res.get('Content-Type') || 'application/octet-stream').split(';')[0];
    ['Content-Type', 'Content-Length', 'Content-Disposition'].forEach((name) => res.removeHeader(name));
    return sendFileAsJson(res, body, { mimeType });
  };
  return next();
};
