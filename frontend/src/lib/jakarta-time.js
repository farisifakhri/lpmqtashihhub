/**
 * Memformat tanggal dan waktu ke zona waktu Asia/Jakarta (WIB) dengan presisi jam dan menit.
 * Format waktu mengikuti konvensi PDF Lembar Disposisi backend (HH.mm WIB).
 */
export function formatJakartaDateTime(value, { month = 'long', withPukul = false } = {}) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;

  const datePart = date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month,
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
  const hm = new Date(date.getTime() + 7 * 3600_000).toISOString().slice(11, 16).replace(':', '.');
  return withPukul ? `${datePart} Pukul ${hm} WIB` : `${datePart}, ${hm} WIB`;
}
