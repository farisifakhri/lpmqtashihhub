/**
 * Normalisasi kata kunci pencarian klien agar konsisten, tahan nilai null/undefined, dan mengabaikan spasi tepi.
 */
export const normalizeSearchTerm = (value) =>
  typeof value === 'string'
    ? value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID')
    : '';

export const matchesSearchQuery = (query, fields) => {
  const normalized = normalizeSearchTerm(query);
  if (!normalized) return true;
  return fields.some((field) =>
    String(field ?? '').toLocaleLowerCase('id-ID').includes(normalized)
  );
};

export default { normalizeSearchTerm, matchesSearchQuery };
