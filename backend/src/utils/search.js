/**
 * Helper bersama untuk menormalkan parameter pencarian dan menyusun filter OR tanpa menimpa OR lain.
 */
export const normalizeSearch = (value) => (typeof value === 'string' ? value.trim() : '');

export const appendSearchFilter = (where, search, buildConditions) => {
  const q = normalizeSearch(search);
  if (!q) return where;
  const conditions = buildConditions(q);
  if (!Array.isArray(conditions) || conditions.length === 0) return where;
  where.AND = [...(Array.isArray(where.AND) ? where.AND : []), { OR: conditions }];
  return where;
};

export default { normalizeSearch, appendSearchFilter };
