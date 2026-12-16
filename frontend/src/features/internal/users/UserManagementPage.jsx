import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { userApi } from '@/api/user.api';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  Users,
  UserPlus,
  Search,
  RefreshCw,
  Edit2,
  Trash2,
  Shield,
  ShieldCheck,
  Building2,
  Key,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  AlertCircle,
  X,
  Lock,
  Mail,
  UserCheck,
  Filter,
} from 'lucide-react';

const ROLE_OPTIONS = [
  { code: 'SUPERADMIN', label: 'Super Admin', desc: 'Akses penuh ke konfigurasi dan seluruh alur' },
  { code: 'ADMIN_INTERNAL', label: 'Helper Admin', desc: 'Baca permohonan, pantau progres, dan tetapkan tim pentashih' },
  { code: 'PENERBIT', label: 'Penerbit (Pemohon)', desc: 'Permohonan naskah dan pemantauan billing' },
  { code: 'VERIFIKATOR', label: 'Verifikator Naskah', desc: 'Pemeriksaan berkas digital dan master fisik' },
  { code: 'DISTRIBUTOR', label: 'Distributor Sidang', desc: 'Penugasan tim pentashih dan tanda terima' },
  { code: 'PENTASHIH', label: 'Pentashih', desc: 'Penelaahan lafazh, ayat, rasm, dan harakat' },
  { code: 'DOKUMENTATOR', label: 'Dokumentator', desc: 'Pemberkasan eksemplar pasca-STT' },
  { code: 'KEPALA_LPMQ', label: 'Kepala LPMQ', desc: 'Disposisi penugasan dan pengesahan STT' },
  { code: 'PEMARAF', label: 'Pemaraf', desc: 'Akses setara Kepala; membubuhkan paraf sebelum persetujuan Kepala' },
];

export const UserManagementPage = () => {
  const { currentUser } = useAuth();

  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Filters & Search
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const listRequestId = React.useRef(0);

  // Modal States
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [deletingUser, setDeletingUser] = useState(null);
  const [forceDelete, setForceDelete] = useState(false);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState(null);

  // Form State for Create / Edit
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    whatsappNumber: '',
    nip: '',
    password: '',
    status: 'ACTIVE',
    roles: ['VERIFIKATOR'],
    publisherName: '',
  });

  const fetchUsers = useCallback(
    async (overrides = {}) => {
      const req = ++listRequestId.current;
      setLoading(true);
      setError(null);
      try {
        const targetPage = overrides.page ?? pagination.page;
        const targetSearch = overrides.search !== undefined ? overrides.search : submittedSearch;
        const targetRole = overrides.role !== undefined ? overrides.role : roleFilter;
        const targetStatus = overrides.status !== undefined ? overrides.status : statusFilter;

        const params = {
          page: targetPage,
          limit: pagination.limit,
        };
        if (targetSearch && targetSearch.trim()) params.search = targetSearch.trim();
        if (targetRole) params.role = targetRole;
        if (targetStatus) params.status = targetStatus;

        const res = await userApi.listUsers(params);
        if (req !== listRequestId.current) return;
        if (res?.data) {
          setUsers(res.data.items || []);
          if (res.data.pagination) setPagination(res.data.pagination);
        }
      } catch (err) {
        if (req === listRequestId.current) {
          setError(err.message || 'Gagal memuat data pengguna.');
        }
      } finally {
        if (req === listRequestId.current) {
          setLoading(false);
        }
      }
    },
    [pagination.page, pagination.limit, submittedSearch, roleFilter, statusFilter]
  );

  useEffect(() => {
    fetchUsers();
    return () => { listRequestId.current += 1; };
  }, [pagination.page, submittedSearch, roleFilter, statusFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const query = search.trim().replace(/\s+/g, ' ');
    if (pagination.page !== 1) {
      setSubmittedSearch(query);
      setPagination((prev) => ({ ...prev, page: 1 }));
    } else if (submittedSearch !== query) {
      setSubmittedSearch(query);
    } else {
      fetchUsers({ page: 1, search: query });
    }
  };

  const handleResetFilters = () => {
    const alreadyClean = pagination.page === 1 && !submittedSearch && !roleFilter && !statusFilter;
    setSearch('');
    setSubmittedSearch('');
    setRoleFilter('');
    setStatusFilter('');
    if (pagination.page !== 1) {
      setPagination((prev) => ({ ...prev, page: 1 }));
    } else if (alreadyClean) {
      fetchUsers({ page: 1, search: '', role: '', status: '' });
    }
  };

  const openCreateModal = () => {
    setFormData({
      name: '',
      email: '',
      whatsappNumber: '',
      nip: '',
      password: '',
      status: 'ACTIVE',
      roles: ['VERIFIKATOR'],
      publisherName: '',
    });
    setModalError(null);
    setShowCreateModal(true);
  };

  const openEditModal = (user) => {
    setEditingUser(user);
    setFormData({
      name: user.name || '',
      email: user.email || '',
      whatsappNumber: user.whatsapp_number || '',
      nip: user.nip || '',
      password: '', // blank unless resetting
      status: user.status || 'ACTIVE',
      roles: Array.isArray(user.roles) ? [...user.roles] : [],
      publisherName: user.publisher?.legal_name || '',
    });
    setModalError(null);
  };

  const handleToggleRole = (roleCode) => {
    setFormData((prev) => {
      const currentRoles = prev.roles;
      if (currentRoles.includes(roleCode)) {
        if (currentRoles.length === 1) return prev; // keep at least 1 role
        return { ...prev, roles: currentRoles.filter((r) => r !== roleCode) };
      }
      return { ...prev, roles: [...currentRoles, roleCode] };
    });
  };

  const handleSelectAllRoles = () => {
    const allCodes = ROLE_OPTIONS.map((r) => r.code);
    if (formData.roles.length === allCodes.length) {
      setFormData((prev) => ({ ...prev, roles: ['VERIFIKATOR'] }));
    } else {
      setFormData((prev) => ({ ...prev, roles: allCodes }));
    }
  };

  const handleSaveCreate = async (e) => {
    e.preventDefault();
    setModalLoading(true);
    setModalError(null);
    try {
      const payload = {
        name: formData.name.trim(),
        email: formData.email.trim(),
        whatsapp_number: formData.whatsappNumber.trim() || null,
        password: formData.password,
        nip: formData.nip?.trim() || null,
        status: formData.status,
        roles: formData.roles,
      };
      if (formData.roles.includes('PENERBIT') && formData.publisherName.trim()) {
        payload.publisher = {
          legal_name: formData.publisherName.trim(),
        };
      }
      await userApi.createUser(payload);
      setShowCreateModal(false);
      setSuccessMessage('Pengguna baru berhasil ditambahkan.');
      fetchUsers();
    } catch (err) {
      setModalError(err.message || 'Gagal menambahkan pengguna.');
    } finally {
      setModalLoading(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setModalLoading(true);
    setModalError(null);
    try {
      const payload = {
        name: formData.name.trim(),
        email: formData.email.trim(),
        whatsapp_number: formData.whatsappNumber.trim() || null,
        nip: formData.nip?.trim() || null,
        status: formData.status,
        roles: formData.roles,
      };
      if (formData.password?.trim()) {
        payload.password = formData.password.trim();
      }
      if (formData.roles.includes('PENERBIT') && formData.publisherName?.trim()) {
        payload.publisher = {
          legal_name: formData.publisherName.trim(),
        };
      }
      await userApi.updateUser(editingUser.id, payload);
      setEditingUser(null);
      setSuccessMessage('Data pengguna berhasil diperbarui.');
      fetchUsers();
    } catch (err) {
      setModalError(err.message || 'Gagal memperbarui pengguna.');
    } finally {
      setModalLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingUser) return;
    setModalLoading(true);
    setModalError(null);
    try {
      const res = await userApi.deleteUser(deletingUser.id, forceDelete);
      setDeletingUser(null);
      setForceDelete(false);
      setSuccessMessage(res?.data?.message || 'Pengguna berhasil dihapus / dinonaktifkan.');
      fetchUsers();
    } catch (err) {
      setModalError(err.message || 'Gagal menghapus pengguna.');
    } finally {
      setModalLoading(false);
    }
  };

  // Helper Badge
  const getRoleBadge = (roleCode) => {
    switch (roleCode) {
      case 'SUPERADMIN':
        return { label: 'Super Admin', className: 'bg-civic-dangerSoft text-civic-danger border-civic-dangerLine' };
      case 'ADMIN_INTERNAL':
        return { label: 'Helper Admin', className: 'bg-civic-infoSoft text-civic-info border-civic-infoLine' };
      case 'PENERBIT':
        return { label: 'Penerbit', className: 'bg-brand-50 text-brand-800 border-brand-100' };
      case 'VERIFIKATOR':
        return { label: 'Verifikator', className: 'bg-civic-infoSoft text-civic-info border-civic-infoLine' };
      case 'DISTRIBUTOR':
        return { label: 'Distributor', className: 'bg-civic-warningSoft text-civic-warning border-civic-warningLine' };
      case 'PENTASHIH':
        return { label: 'Pentashih', className: 'bg-brand-50 text-brand-800 border-brand-100' };
      case 'DOKUMENTATOR':
        return { label: 'Dokumentator', className: 'bg-surface-subtle text-ink border-line' };
      case 'KEPALA_LPMQ':
        return { label: 'Kepala LPMQ', className: 'bg-civic-warningSoft text-civic-warning border-civic-warningLine' };
      case 'PEMARAF':
        return { label: 'Pemaraf', className: 'bg-civic-warningSoft text-civic-warning border-civic-warningLine' };
      default:
        return { label: roleCode, className: 'bg-surface-subtle text-ink border-line' };
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Header Banner */}
      <div className="bg-brand-900 text-white rounded-xl p-6 sm:p-7 shadow-2xs border border-brand-800">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-md bg-white/10 border border-white/20 text-xs font-semibold tracking-wide text-brand-100 uppercase">
              <ShieldCheck className="w-3.5 h-3.5 text-civicGold-700" />
              Kontrol Administrator & Hak Akses
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white font-sans">
              Manajemen Pengguna & Penugasan Peran
            </h1>
            <p className="text-sm text-brand-100/90 max-w-2xl leading-relaxed">
              Kelola seluruh akun pengguna sistem LPMQ. Super Admin dapat menambahkan akun baru,
              mengedit identitas, menonaktifkan pengguna, serta memberikan multi-role.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button
              onClick={openCreateModal}
              className="bg-white text-brand-900 hover:bg-brand-50 shadow-md font-semibold text-xs px-4 py-2.5 inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4 text-brand-700" />
              Tambah Pengguna Baru
            </Button>
          </div>
        </div>
      </div>

      {/* Alert Notices */}
      {successMessage && (
        <div className="p-4 bg-brand-50 border border-brand-100 rounded-xl flex items-center justify-between text-brand-800 text-xs font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-brand-700 flex-shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button onClick={() => setSuccessMessage(null)} className="text-ink-muted hover:text-ink-muted">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 bg-civic-dangerSoft border border-civic-dangerLine rounded-xl flex items-center justify-between text-civic-danger text-xs font-medium">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-civic-danger flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-ink-muted hover:text-ink-muted">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter & Toolbar */}
      <div className="bg-white rounded-xl shadow-xs border border-line p-4">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full md:max-w-md">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearch(next);
                  if (!next.trim() && submittedSearch) {
                    setSubmittedSearch('');
                    if (pagination.page !== 1) setPagination((prev) => ({ ...prev, page: 1 }));
                  }
                }}
                placeholder="Cari nama, nama PT/penerbit, email, NIP/Non-PNS, atau peran..."
                className="w-full pl-9 pr-8 py-2 text-xs rounded-lg border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Hapus kata kunci pencarian"
                  onClick={() => {
                    setSearch('');
                    if (submittedSearch) {
                      setSubmittedSearch('');
                      if (pagination.page !== 1) {
                        setPagination((p) => ({ ...p, page: 1 }));
                      }
                    }
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                  title="Hapus teks pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <Button type="submit" variant="secondary" className="text-xs px-3 py-2">
              Cari
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {/* Filter Role */}
            <select
              value={roleFilter}
              onChange={(e) => {
                const val = e.target.value;
                setRoleFilter(val);
                if (pagination.page !== 1) {
                  setPagination((p) => ({ ...p, page: 1 }));
                } else {
                  fetchUsers({ page: 1, role: val });
                }
              }}
              className="text-xs px-3 py-2 rounded-lg border border-line-strong bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
            >
              <option value="">Semua Peran (Role)</option>
              {ROLE_OPTIONS.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>

            {/* Filter Status */}
            <select
              value={statusFilter}
              onChange={(e) => {
                const val = e.target.value;
                setStatusFilter(val);
                if (pagination.page !== 1) {
                  setPagination((p) => ({ ...p, page: 1 }));
                } else {
                  fetchUsers({ page: 1, status: val });
                }
              }}
              className="text-xs px-3 py-2 rounded-lg border border-line-strong bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
            >
              <option value="">Semua Status</option>
              <option value="ACTIVE">Aktif (ACTIVE)</option>
              <option value="INACTIVE">Nonaktif (INACTIVE)</option>
              <option value="SUSPENDED">Ditangguhkan (SUSPENDED)</option>
            </select>

            <Button
              variant="outline"
              size="sm"
              onClick={() => fetchUsers()}
              disabled={loading}
              className="text-xs py-2"
              title="Segarkan Data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {/* Indikator Filter & Status Pencarian Aktif */}
        {(submittedSearch || roleFilter || statusFilter) && (
          <div className="mt-3 pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-ink-muted font-medium">Filter Aktif:</span>
              {submittedSearch && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-brand-50 text-brand-800 border border-brand-200 font-medium">
                  <Search className="w-3 h-3 text-brand-700" />
                  <span>&ldquo;{submittedSearch}&rdquo;</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setSubmittedSearch('');
                      if (pagination.page !== 1) setPagination((p) => ({ ...p, page: 1 }));
                      else fetchUsers({ page: 1, search: '' });
                    }}
                    className="ml-1 text-brand-800 hover:text-brand-900"
                    title="Hapus pencarian kata kunci"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {roleFilter && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-civic-infoSoft text-civic-info border border-civic-infoLine font-medium">
                  <span>Peran: {ROLE_OPTIONS.find((r) => r.code === roleFilter)?.label || roleFilter}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setRoleFilter('');
                      if (pagination.page !== 1) setPagination((p) => ({ ...p, page: 1 }));
                      else fetchUsers({ page: 1, role: '' });
                    }}
                    className="ml-1 text-civic-info hover:text-civic-info"
                    title="Hapus filter peran"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {statusFilter && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-subtle text-ink border border-line font-medium">
                  <span>
                    Status: {statusFilter === 'ACTIVE' ? 'Aktif' : statusFilter === 'INACTIVE' ? 'Nonaktif' : 'Ditangguhkan'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('');
                      if (pagination.page !== 1) setPagination((p) => ({ ...p, page: 1 }));
                      else fetchUsers({ page: 1, status: '' });
                    }}
                    className="ml-1 text-ink-muted hover:text-ink"
                    title="Hapus filter status"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleResetFilters}
              className="text-xs text-ink-muted hover:text-civic-danger h-7 px-2"
            >
              Reset Semua Filter
            </Button>
          </div>
        )}
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-xl border border-line shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-canvas border-b border-line text-ink-muted uppercase font-semibold tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Nama & Identitas</th>
                <th className="px-5 py-3.5">Email Akun</th>
                <th className="px-5 py-3.5">Peran / Role Sistem</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Terdaftar</th>
                <th className="px-5 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-ink-muted">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-brand-700 mb-2" />
                    Memuat daftar pengguna...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8">
                    <EmptyState
                      title="Pengguna tidak ditemukan"
                      description={
                        submittedSearch || roleFilter || statusFilter
                          ? `Tidak ada data pengguna yang sesuai dengan filter pencarian "${submittedSearch || 'kriteria aktif'}".`
                          : "Belum ada data pengguna yang terdaftar di sistem."
                      }
                      action={
                        (submittedSearch || roleFilter || statusFilter) && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={handleResetFilters}
                            className="text-xs mt-3"
                          >
                            Reset Filter & Tampilkan Semua
                          </Button>
                        )
                      }
                    />
                  </td>
                </tr>
              ) : (
                users.map((user) => {
                  const isSelf = currentUser?.id === user.id;

                  return (
                    <tr key={user.id} className="hover:bg-canvas/70 transition-colors">
                      <td className="px-5 py-4">
                        <div className="font-bold text-ink text-sm">{user.name}</div>
                        {user.nip ? (
                          <div className="text-xs text-ink-muted font-mono">NIP: {user.nip}</div>
                        ) : user.publisher ? (
                          <div className="text-xs text-brand-700 font-medium flex items-center gap-1">
                            <Building2 className="w-3 h-3" />
                            {user.publisher.legal_name}
                          </div>
                        ) : (
                          <div className="text-xs text-ink-muted">Tanpa NIP / Non-PNS</div>
                        )}
                      </td>
                      <td className="px-5 py-4 font-mono text-ink">{user.email}</td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {user.roles && user.roles.length > 0 ? (
                            user.roles.map((rCode) => {
                              const badge = getRoleBadge(rCode);
                              return (
                                <span
                                  key={rCode}
                                  className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-ink-muted italic">Tidak ada role</span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        {user.status === 'ACTIVE' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-brand-50 text-brand-800 border border-brand-100">
                            <span className="w-1.5 h-1.5 rounded-full bg-brand-700" />
                            Aktif
                          </span>
                        )}
                        {user.status === 'INACTIVE' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-surface-subtle text-ink border border-line">
                            <span className="w-1.5 h-1.5 rounded-full bg-line-strong" />
                            Nonaktif
                          </span>
                        )}
                        {user.status === 'SUSPENDED' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-civic-dangerSoft text-civic-danger border border-civic-dangerLine">
                            <span className="w-1.5 h-1.5 rounded-full bg-civic-danger" />
                            Ditangguhkan
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-ink-muted text-xs">
                        {new Date(user.created_at).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditModal(user)}
                            className="text-xs px-2.5 py-1 text-ink hover:text-brand-700"
                            title="Edit Data Pengguna"
                          >
                            <Edit2 className="w-3.5 h-3.5 mr-1" />
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isSelf}
                            onClick={() => {
                              setDeletingUser(user);
                              setForceDelete(user.status === 'INACTIVE');
                            }}
                            className="text-xs px-2.5 py-1 text-civic-danger hover:bg-civic-dangerSoft hover:border-civic-dangerLine disabled:opacity-40"
                            title={isSelf ? 'Anda tidak dapat menghapus akun sendiri' : user.status === 'INACTIVE' ? 'Hapus permanen akun nonaktif' : 'Hapus / Nonaktifkan'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination & Summary Controls */}
        {users.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-3 border-t border-line text-xs bg-canvas/40">
            <p className="text-ink-muted">
              Menampilkan{' '}
              <span className="font-semibold text-ink">
                {Math.min((pagination.page - 1) * pagination.limit + 1, pagination.total)}
              </span>
              {' - '}
              <span className="font-semibold text-ink">
                {Math.min(pagination.page * pagination.limit, pagination.total)}
              </span>{' '}
              dari <span className="font-semibold text-ink">{pagination.total}</span> pengguna
              {submittedSearch && (
                <span className="ml-1 text-brand-800 font-medium">
                  (hasil pencarian &ldquo;{submittedSearch}&rdquo;)
                </span>
              )}
            </p>
            {pagination.totalPages > 1 ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1 || loading}
                  onClick={() => setPagination((p) => ({ ...p, page: p.page - 1 }))}
                  className="text-xs px-2.5 py-1"
                >
                  Sebelumnya
                </Button>
                <span className="text-ink-muted px-1">
                  Halaman {pagination.page} dari {pagination.totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= pagination.totalPages || loading}
                  onClick={() => setPagination((p) => ({ ...p, page: p.page + 1 }))}
                  className="text-xs px-2.5 py-1"
                >
                  Selanjutnya
                </Button>
              </div>
            ) : (
              <span className="text-xs text-ink-muted">Halaman 1 dari 1</span>
            )}
          </div>
        )}
      </div>

      {/* Modal Tambah Pengguna */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-line max-w-xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-line flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-brand-100 text-brand-800 flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-ink">Tambah Pengguna Baru</h3>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-ink-muted hover:text-ink-muted rounded-lg p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCreate} className="p-6 space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-ink">Nama Lengkap & Gelar *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Contoh: Dr. H. Ahmad Fauzan, M.Ag"
                  className="w-full px-3 py-2 rounded-lg border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-ink">Email Akun (Login) *</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="nama@lpmq.kemenag.go.id"
                    className="w-full px-3 py-2 rounded-lg border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-ink">NIP Pegawai (Opsional)</label>
                  <input
                    type="text"
                    value={formData.nip}
                    onChange={(e) => setFormData({ ...formData, nip: e.target.value })}
                    placeholder="198502022010011002"
                    className="w-full px-3 py-2 rounded-lg border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-ink">WhatsApp Petugas (Opsional, +62...)</label>
                <input type="tel" value={formData.whatsappNumber} onChange={(e) => setFormData({ ...formData, whatsappNumber: e.target.value })} placeholder="Belum diisi / belum diverifikasi" className="w-full px-3 py-2 rounded-lg border border-line-strong" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-ink">Password Awal *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    placeholder="Minimal 6 karakter"
                    className="w-full px-3 py-2 rounded-lg border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-ink">Status Akun</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-line-strong bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
                  >
                    <option value="ACTIVE">Aktif (ACTIVE)</option>
                    <option value="INACTIVE">Nonaktif (INACTIVE)</option>
                    <option value="SUSPENDED">Ditangguhkan (SUSPENDED)</option>
                  </select>
                </div>
              </div>

              {/* Multi-Role Selector */}
              <div className="space-y-2 pt-2 border-t border-line">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-ink">
                    Penugasan Peran (Multi-Role Support) *
                  </label>
                  <button
                    type="button"
                    onClick={handleSelectAllRoles}
                    className="text-xs font-semibold text-brand-700 hover:underline inline-flex items-center gap-1"
                  >
                    {formData.roles.length === ROLE_OPTIONS.length
                      ? 'Reset Pilihan'
                      : 'Pilih Semua Role (Akses Penuh)'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ROLE_OPTIONS.map((r) => {
                    const isChecked = formData.roles.includes(r.code);
                    return (
                      <label
                        key={r.code}
                        className={`p-2.5 rounded-lg border flex items-start gap-2.5 cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-brand-50/60 border-brand-700 shadow-2xs'
                            : 'bg-white border-line hover:border-line-strong'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleRole(r.code)}
                          className="mt-0.5 rounded text-brand-700 focus:ring-brand-700"
                        />
                        <div>
                          <div className="font-bold text-ink text-xs">{r.label}</div>
                          <div className="text-xs text-ink-muted">{r.desc}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Optional Publisher Name if role includes PENERBIT */}
              {formData.roles.includes('PENERBIT') && (
                <div className="space-y-1 p-3 bg-canvas rounded-lg border border-line">
                  <label className="font-semibold text-ink">Nama Penerbit / Badan Hukum</label>
                  <input
                    type="text"
                    value={formData.publisherName}
                    onChange={(e) => setFormData({ ...formData, publisherName: e.target.value })}
                    placeholder="Contoh: PT Mushaf Nusantara Mandiri"
                    className="w-full px-3 py-1.5 rounded-lg border border-line-strong bg-white"
                  />
                </div>
              )}

              {modalError && (
                <div role="alert" className="p-3 bg-civic-dangerSoft border border-civic-dangerLine rounded-lg text-civic-danger flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="pt-4 border-t border-line flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowCreateModal(false)}
                  disabled={modalLoading}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={modalLoading}
                  className="bg-brand-700 hover:bg-brand-800 text-white font-semibold"
                >
                  {modalLoading ? 'Menyimpan...' : 'Simpan Pengguna'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Pengguna */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-line max-w-xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-line flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-civic-infoSoft text-civic-info flex items-center justify-center">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-ink">Edit Data Pengguna</h3>
                  <p className="text-xs text-ink-muted font-mono">ID: {editingUser.id}</p>
                </div>
              </div>
              <button
                onClick={() => setEditingUser(null)}
                className="text-ink-muted hover:text-ink-muted rounded-lg p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-ink">Nama Lengkap & Gelar *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-ink">Email Akun (Login) *</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-ink">NIP Pegawai</label>
                  <input
                    type="text"
                    value={formData.nip}
                    onChange={(e) => setFormData({ ...formData, nip: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-ink">WhatsApp Petugas (Opsional, +62...)</label>
                <input type="tel" value={formData.whatsappNumber} onChange={(e) => setFormData({ ...formData, whatsappNumber: e.target.value })} placeholder="Belum diisi / belum diverifikasi" className="w-full px-3 py-2 rounded-lg border border-line-strong" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-ink">
                    Reset Password (Opsional)
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    placeholder="Kosongkan jika tidak diubah"
                    className="w-full px-3 py-2 rounded-lg border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-ink">Status Akun</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-line-strong bg-white focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
                  >
                    <option value="ACTIVE">Aktif (ACTIVE)</option>
                    <option value="INACTIVE">Nonaktif (INACTIVE)</option>
                    <option value="SUSPENDED">Ditangguhkan (SUSPENDED)</option>
                  </select>
                </div>
              </div>

              {/* Multi-Role Selector */}
              <div className="space-y-2 pt-2 border-t border-line">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-ink">
                    Penugasan Peran (Multi-Role Support) *
                  </label>
                  <button
                    type="button"
                    onClick={handleSelectAllRoles}
                    className="text-xs font-semibold text-brand-700 hover:underline inline-flex items-center gap-1"
                  >
                    {formData.roles.length === ROLE_OPTIONS.length
                      ? 'Reset Pilihan'
                      : 'Pilih Semua Role (Akses Penuh)'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ROLE_OPTIONS.map((r) => {
                    const isChecked = formData.roles.includes(r.code);
                    return (
                      <label
                        key={r.code}
                        className={`p-2.5 rounded-lg border flex items-start gap-2.5 cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-brand-50/60 border-brand-700 shadow-2xs'
                            : 'bg-white border-line hover:border-line-strong'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleRole(r.code)}
                          className="mt-0.5 rounded text-brand-700 focus:ring-brand-700"
                        />
                        <div>
                          <div className="font-bold text-ink text-xs">{r.label}</div>
                          <div className="text-xs text-ink-muted">{r.desc}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {formData.roles.includes('PENERBIT') && (
                <div className="space-y-1 p-3 bg-canvas rounded-lg border border-line">
                  <label className="font-semibold text-ink">Nama Penerbit / Badan Hukum</label>
                  <input
                    type="text"
                    value={formData.publisherName}
                    onChange={(e) => setFormData({ ...formData, publisherName: e.target.value })}
                    placeholder="Contoh: PT Mushaf Nusantara Mandiri"
                    className="w-full px-3 py-1.5 rounded-lg border border-line-strong bg-white"
                  />
                </div>
              )}

              {modalError && (
                <div role="alert" className="p-3 bg-civic-dangerSoft border border-civic-dangerLine rounded-lg text-civic-danger flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="pt-4 border-t border-line flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingUser(null)}
                  disabled={modalLoading}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={modalLoading}
                  className="bg-brand-700 hover:bg-brand-800 text-white font-semibold"
                >
                  {modalLoading ? 'Menyimpan...' : 'Perbarui Pengguna'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deletingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-line max-w-md w-full p-6 space-y-4">
            <div className="w-12 h-12 rounded-full bg-civic-dangerSoft text-civic-danger flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-base font-bold text-ink">Hapus / Nonaktifkan Pengguna</h3>
              <p className="text-xs text-ink-muted">
                Apakah Anda yakin ingin menghapus akun{' '}
                <strong className="text-ink font-semibold">{deletingUser.name}</strong> ({deletingUser.email})?
              </p>
            </div>

            <div className="p-3 bg-civic-warningSoft border border-civic-warningLine rounded-lg text-civic-warning text-xs">
              <p className="font-semibold flex items-center gap-1">
                <AlertTriangle className="w-4 h-4 text-civic-warning" />
                Ketentuan Keamanan Data:
              </p>
              <p className="mt-0.5 text-ink-muted">
                Jika akun ini memiliki riwayat transaksi resmi, sistem secara otomatis
                mengubah statusnya menjadi <strong>TIDAK AKTIF</strong> agar integritas penugasan dan tanda tangan tetap terlindungi.
              </p>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-line bg-surface-subtle cursor-pointer hover:bg-surface-neutral transition-colors">
              <input
                type="checkbox"
                checked={forceDelete}
                onChange={(e) => setForceDelete(e.target.checked)}
                className="mt-0.5 rounded border-line text-civic-danger focus:ring-civic-danger"
              />
              <span className="text-xs text-ink leading-relaxed">
                <strong className="block text-ink font-semibold">Hapus Permanen</strong>
                Akun hilang dari daftar dan tidak bisa login; email dan NIP bisa dipakai akun baru. Bila akun punya riwayat
                aktivitas (penugasan, tanda tangan, dan lainnya), riwayat itu tetap tersimpan. Khusus Super Admin.
              </span>
            </label>

            {modalError && (
              <div className="p-3 bg-civic-dangerSoft border border-civic-dangerLine rounded-lg text-civic-danger text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setDeletingUser(null)}
                disabled={modalLoading}
                className="text-xs"
              >
                Batal
              </Button>
              <Button
                onClick={handleConfirmDelete}
                disabled={modalLoading}
                className="bg-civic-danger hover:bg-civic-danger text-white font-semibold text-xs"
              >
                {modalLoading ? 'Memproses...' : forceDelete ? 'Ya, Hapus Permanen' : 'Ya, Hapus / Nonaktifkan'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserManagementPage;

