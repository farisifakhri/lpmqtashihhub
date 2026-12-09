import { prisma } from '../config/database.js';

// Alamat tujuan label pengiriman naskah kembali ke penerbit.
// Profil penerbit kadang kosong (akun dibuat admin atau data lama), padahal alamatnya
// sudah pernah diisi penerbit di tempat lain. Urutan sumber dari yang paling resmi.
export const PUBLISHER_ADDRESS_SOURCES = {
  PROFIL_PENERBIT: 'Profil penerbit',
  PENDAFTARAN_PENERBIT: 'Formulir pendaftaran penerbit',
  PERMOHONAN_MASTER: 'Permohonan master mushaf',
  DATA_PENGAJUAN: 'Data pengajuan',
};

const clean = (value) => (typeof value === 'string' ? value.trim() : '');

// Lengkapi alamat permohonan master dengan kecamatan, kabupaten/kota, provinsi, dan kode pos
// yang disimpan terpisah, tanpa mengulang bagian yang sudah tertulis di alamat.
export const formatMasterRequestAddress = (request) => {
  const base = clean(request?.address);
  if (!base) return '';
  const lower = base.toLowerCase();
  const regions = [request.district_name, request.regency_name, request.province_name]
    .map(clean)
    .filter((part) => part && !lower.includes(part.toLowerCase()));
  let text = [base, ...regions].join(', ');
  const postal = clean(request.postal_code);
  if (postal && !text.includes(postal)) text = `${text} ${postal}`;
  return text;
};

export const pickPublisherAddress = ({ publisher, submission, masterRequest, metadata } = {}) => {
  const meta = metadata || {};
  const candidates = [
    ['PROFIL_PENERBIT', clean(publisher?.address)],
    ['PENDAFTARAN_PENERBIT', clean(submission?.address)],
    ['PERMOHONAN_MASTER', formatMasterRequestAddress(masterRequest)],
    ['DATA_PENGAJUAN', clean(meta.alamat_penerbit) || clean(meta.alamat)],
  ];
  const found = candidates.find(([, address]) => address);
  if (!found) return { address: '', source: null, source_label: null };
  return { address: found[1], source: found[0], source_label: PUBLISHER_ADDRESS_SOURCES[found[0]] };
};

// reg: registrasi dengan `publisher` (boleh null) dan `foreign_metadata`.
export const resolvePublisherShippingAddress = async (reg, db = prisma) => {
  const metadata = reg?.foreign_metadata || {};
  if (clean(reg?.publisher?.address) || !reg?.publisher_id) {
    return pickPublisherAddress({ publisher: reg?.publisher, metadata });
  }
  const [submission, masterRequest] = await Promise.all([
    db.publisherRegistration.findUnique({
      where: { publisher_id: reg.publisher_id },
      select: { address: true },
    }),
    db.masterMushafRequest.findFirst({
      where: { publisher_id: reg.publisher_id },
      orderBy: { created_at: 'desc' },
      select: { address: true, district_name: true, regency_name: true, province_name: true, postal_code: true },
    }),
  ]);
  return pickPublisherAddress({ publisher: reg.publisher, submission, masterRequest, metadata });
};
