import apiClient from './client';

const FAQ_API = '/faqs';

function createQuery({ page, limit, search, category, is_published } = {}) {
  const query = new URLSearchParams();
  if (page) query.set('page', String(page));
  if (limit) query.set('limit', String(limit));
  if (search?.trim()) query.set('search', search.trim());
  if (category?.trim()) query.set('category', category.trim());
  if (is_published !== undefined && is_published !== 'ALL') {
    query.set('is_published', String(is_published));
  }
  const value = query.toString();
  return value ? `?${value}` : '';
}

export const faqApi = {
  listPublic: (params = {}, options) => apiClient(`${FAQ_API}${createQuery(params)}`, { method: 'GET', silent: true, ...(options || {}) }),
  listCategories: (options) => apiClient(`${FAQ_API}/categories`, { method: 'GET', silent: true, ...(options || {}) }),
  listAdmin: (params = {}, options) => apiClient(`/admin${FAQ_API}${createQuery(params)}`, { method: 'GET', silent: true, ...(options || {}) }),
  listAdminCategories: (options) => apiClient(`/admin${FAQ_API}/categories`, { method: 'GET', silent: true, ...(options || {}) }),
  createCategory: (data) => apiClient(`/admin${FAQ_API}/categories`, { method: 'POST', body: data }),
  updateCategory: (code, data) => apiClient(`/admin${FAQ_API}/categories/${encodeURIComponent(code)}`, { method: 'PATCH', body: data }),
  deleteCategory: (code) => apiClient(`/admin${FAQ_API}/categories/${encodeURIComponent(code)}`, { method: 'DELETE' }),
  getAdmin: (id) => apiClient(`/admin${FAQ_API}/${encodeURIComponent(id)}`, { method: 'GET' }),
  create: (data) => apiClient(`/admin${FAQ_API}`, { method: 'POST', body: data }),
  update: (id, data) => apiClient(`/admin${FAQ_API}/${encodeURIComponent(id)}`, { method: 'PATCH', body: data }),
  delete: (id) => apiClient(`/admin${FAQ_API}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
