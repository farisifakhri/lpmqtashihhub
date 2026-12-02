import apiClient from './client';
import { verificationApi } from './verification.api';
import { tashihApi } from './tashih.api';
import { documentationApi } from './documentation.api';
import { masterRequestApi } from './master-request.api';

// Paraf/pengesahan tetap lewat endpoint asal tiap alur agar seluruh aturan (penunjukan, status, audit) berlaku.
// Hasil verifikasi, surat master, dan STT memakai satu endpoint yang bercabang sendiri di server berdasarkan
// peran pemanggil (Pemaraf -> paraf, Kepala -> pengesahan). Keputusan sidang adalah pengecualian: paraf dan
// pengesahan Kepala ada di dua endpoint berbeda, jadi dipetakan terpisah di sini.
const PARAF_ACTIONS = {
  VERIFICATION_RESULT: (id) => verificationApi.approveDocument(id, { auto_number: true, auto_generate: true }),
  DISTRIBUTOR_REVIEW: (id) => tashihApi.parafDistribution(id),
  STT: (id) => documentationApi.parafTu(id, {}),
  MASTER_LETTER: (id) => masterRequestApi.sign(id),
};

const APPROVE_ACTIONS = {
  ...PARAF_ACTIONS,
  DISTRIBUTOR_REVIEW: (id) => tashihApi.headApproveDistribution(id),
  STT: (id) => documentationApi.signStt(id),
};

export const parafApi = {
  /** Dokumen yang menunggu tindakan pengguna yang login (Pemaraf: paraf, Kepala: pengesahan), dari semua alur. */
  queue: () => apiClient('/paraf/queue'),
  /**
   * Jalankan tindakan satu item antrean ({ type, action_id }).
   * @param {'paraf'|'approve'} mode Peran pemanggil; menentukan endpoint untuk alur yang memisahkannya.
   */
  paraf: (item, mode = 'paraf') => {
    const run = (mode === 'approve' ? APPROVE_ACTIONS : PARAF_ACTIONS)[item?.type];
    if (!run) return Promise.reject(new Error(`Jenis dokumen ${item?.type} tidak dikenal.`));
    return run(item.action_id);
  },
};
