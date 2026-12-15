/**
 * Helper bersama untuk menormalkan parameter pencarian dan menyusun filter OR tanpa menimpa OR lain.
 */
export const normalizeSearch = (value) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';

export const appendSearchFilter = (where, search, buildConditions) => {
  const q = normalizeSearch(search);
  if (!q) return where;
  const conditions = buildConditions(q);
  if (!Array.isArray(conditions) || conditions.length === 0) return where;
  where.AND = [...(Array.isArray(where.AND) ? where.AND : []), { OR: conditions }];
  return where;
};

/**
 * Bangun variasi format NIP/kode (apa adanya, tanpa spasi/tanda hubung, serta pengelompokan 8-6-1-3).
 */
export const getNipSearchVariants = (value) => {
  const q = normalizeSearch(value);
  if (!q) return [];
  const variants = new Set([q]);
  const compact = q.replace(/[\s-]+/g, '');
  if (compact && compact !== q) {
    variants.add(compact);
  }
  if (/^\d{9,18}$/.test(compact)) {
    const parts = [
      compact.slice(0, 8),
      compact.slice(8, 14),
      compact.slice(14, 15),
      compact.slice(15, 18),
    ].filter(Boolean);
    variants.add(parts.join(' '));
    variants.add(parts.join('-'));
  }
  return Array.from(variants);
};

/**
 * Bangun variasi pencarian nomor telepon/WhatsApp Indonesia (+62 / 62 / 08).
 */
export const getPhoneSearchVariants = (value) => {
  const q = normalizeSearch(value);
  if (!q) return [];
  const variants = new Set([q]);
  const stripped = q.replace(/[\s\-().]+/g, '');
  if (stripped && /^\+?\d{4,16}$/.test(stripped)) {
    variants.add(stripped);
    if (stripped.startsWith('+62')) {
      const local = stripped.slice(3);
      variants.add(`62${local}`);
      variants.add(`0${local}`);
    } else if (stripped.startsWith('62')) {
      const local = stripped.slice(2);
      variants.add(`+62${local}`);
      variants.add(`0${local}`);
    } else if (stripped.startsWith('0')) {
      const local = stripped.slice(1);
      variants.add(`62${local}`);
      variants.add(`+62${local}`);
    }
  }
  return Array.from(variants);
};

export const isNonPnsSearchQuery = (value) => {
  const q = normalizeSearch(value).toLowerCase();
  if (!q) return false;
  const collapsed = q.replace(/[\s\-_/]+/g, '');
  return (
    collapsed === 'nonpns' ||
    collapsed === 'tanpanip' ||
    collapsed === 'tanpanipnonpns' ||
    collapsed.includes('nonpns') ||
    collapsed.includes('tanpanip')
  );
};

const ROLE_SEARCH_ALIASES = {
  SUPERADMIN: ['superadmin', 'super admin', 'administrator sistem'],
  ADMIN_INTERNAL: ['admin_internal', 'admin internal', 'helper admin'],
  PENERBIT: ['penerbit', 'admin penerbit'],
  VERIFIKATOR: ['verifikator'],
  DISTRIBUTOR: ['distributor', 'koordinator distribusi'],
  PENTASHIH: ['pentashih', 'tim pentashih'],
  DOKUMENTATOR: ['dokumentator'],
  KEPALA_LPMQ: ['kepala_lpmq', 'kepala lpmq'],
  PEMARAF: ['pemaraf'],
  PENANDATANGAN: ['penandatangan'],
};

const PUBLISHER_TYPE_ALIASES = {
  PERUSAHAAN: ['perusahaan', 'pt', 'cv', 'badan usaha', 'pt/cv'],
  YAYASAN: ['yayasan'],
  LEMBAGA_PEMERINTAH: ['lembaga_pemerintah', 'lembaga pemerintah', 'pemerintah', 'instansi pemerintah', 'kementerian', 'universitas'],
};

export const getMatchingPublisherTypes = (value) => {
  const q = normalizeSearch(value).toLowerCase();
  if (!q) return [];
  const matches = [];
  for (const [code, aliases] of Object.entries(PUBLISHER_TYPE_ALIASES)) {
    const exactMatch = aliases.some((alias) => alias === q);
    const partialMatch = q.length >= 2 && aliases.some((alias) => alias.includes(q));
    if (exactMatch || partialMatch) {
      matches.push(code);
    }
  }
  return matches;
};

export const getMatchingRoleCodes = (value) => {
  const q = normalizeSearch(value).toLowerCase();
  if (!q) return [];
  const matches = [];
  for (const [code, aliases] of Object.entries(ROLE_SEARCH_ALIASES)) {
    const exactMatch = aliases.some((alias) => alias === q);
    const partialMatch = q.length >= 3 && aliases.some((alias) => alias.includes(q));
    if (exactMatch || partialMatch) {
      matches.push(code);
    }
  }
  return matches;
};

export default { normalizeSearch, appendSearchFilter };
