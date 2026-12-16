import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { accessRoles } from '@/lib/roles';
import {
  Search,
  FileText,
  CheckSquare,
  CreditCard,
  Award,
  PackageCheck,
  Users,
  Settings,
  X,
  ArrowRight,
  PlusCircle,
  Library,
} from 'lucide-react';
import { clsx } from 'clsx';

export const CommandSearchDialog = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const role = currentUser?.role || '';
  const rawRoles = Array.isArray(currentUser?.roles) ? currentUser.roles : (role ? [role] : []);
  const activeRole = currentUser?.activeRole || role;
  const roles = accessRoles(rawRoles, activeRole);
  const isPublisher = role === 'PENERBIT' || roles.includes('PENERBIT');
  const isPemaraf = activeRole === 'PEMARAF' || rawRoles.includes('PEMARAF') || Boolean(currentUser?.isPemaraf);
  const isHead = (role === 'KEPALA_LPMQ' || roles.includes('KEPALA_LPMQ')) && !(isPemaraf && !rawRoles.includes('KEPALA_LPMQ'));
  const isSuperAdmin = role === 'SUPERADMIN' || roles.includes('SUPERADMIN');
  const isVerifikator = role === 'VERIFIKATOR' || roles.includes('VERIFIKATOR');
  const isAdmin = role === 'ADMIN_INTERNAL' || roles.includes('ADMIN_INTERNAL');
  const isDistributor = role === 'DISTRIBUTOR' || roles.includes('DISTRIBUTOR');
  const isPentashih = role === 'PENTASHIH' || roles.includes('PENTASHIH');
  const isDokumentator = role === 'DOKUMENTATOR' || roles.includes('DOKUMENTATOR');

  // Build searchable items based on user role, deduplicated by path
  const rawCommands = isPublisher
    ? [
        { label: 'Beranda Penerbit', desc: 'Kembali ke ringkasan tugas & proses aktif', path: '/publisher', icon: FileText, category: 'Navigasi', keywords: ['dashboard', 'home'] },
        { label: 'Permohonan Tanda Tashih Baru', desc: 'Daftarkan naskah mushaf baru ke LPMQ', path: '/publisher/new-registration', icon: PlusCircle, category: 'Aksi Cepat', keywords: ['daftar', 'ajukan', 'registrasi'] },
        { label: 'Portofolio Permohonan Saya', desc: 'Pantau status dan tindak lanjuti perbaikan naskah', path: '/publisher/registrations', icon: FileText, category: 'Navigasi', keywords: ['status', 'revisi', 'perbaikan', 'sla'] },
        { label: 'Tagihan PNBP & Kode Billing', desc: 'Periksa billing SIMPONI dan unggah bukti bayar', path: '/publisher/billing', icon: CreditCard, category: 'Keuangan', keywords: ['pembayaran', 'bayar', 'simponi', 'ntpn', 'tarif'] },
        { label: 'Dokumen Resmi & Surat Tanda Tashih', desc: 'Unduh dokumen STT yang telah disahkan', path: '/publisher/documents', icon: Award, category: 'Dokumen', keywords: ['stt', 'arsip', 'unduh', 'sertifikat'] },
        { label: 'Permohonan Master Mushaf', desc: 'Ajukan permintaan master mushaf Al-Qur’an LPMQ', path: '/publisher/master-requests', icon: FileText, category: 'Dokumen', keywords: ['master', 'mushaf'] },
      ]
    : [
        { label: 'Pusat Kendali Operasional', desc: 'Dashboard ringkasan tugas hari ini', path: '/internal', icon: FileText, category: 'Navigasi', keywords: ['dashboard', 'beranda', 'kendali'] },
        ...(isAdmin || isSuperAdmin
          ? [
              { label: 'Penugasan Verifikator', desc: 'Helper Admin mencatat Disposisi dan menugaskan verifikator', path: '/internal/verifications?tab=NEED_ASSIGNMENT', icon: CheckSquare, category: 'Helper Admin', keywords: ['disposisi', 'verifikator'] },
              { label: 'Intake Master Fisik', desc: 'Pencocokan print-out master A4 di Penerimaan Naskah LPMQ', path: '/internal/master-intake', icon: PackageCheck, category: 'Penerimaan Naskah', keywords: ['fisik', 'a4', 'loket'] },
              { label: 'Pendaftaran Akun Penerbit', desc: 'Verifikasi pendaftaran akun penerbit baru', path: '/internal/publishers', icon: Users, category: 'Helper Admin', keywords: ['penerbit', 'akun'] },
              { label: 'Permohonan Master Mushaf', desc: 'Kelola permohonan master mushaf dan surat pengantar', path: '/internal/master-requests', icon: FileText, category: 'Helper Admin', keywords: ['master'] },
              { label: 'Kelola Master Mushaf', desc: 'Nama master di formulir permohonan dan tautan unduhnya', path: '/internal/master-requests?tab=kelola', icon: Library, category: 'Helper Admin', keywords: ['master', 'katalog', 'tautan', 'unduh', 'link'] },
              { label: 'Pengelolaan Informasi & Regulasi', desc: 'Kelola regulasi, FAQ, panduan, dan slide beranda', path: '/internal/landing-page', icon: Settings, category: 'Helper Admin', keywords: ['faq', 'panduan', 'regulasi', 'pengaduan'] },
            ]
          : []),
        ...(isPemaraf || isHead || isSuperAdmin
          ? [
              { label: 'Antrean Paraf & Pengesahan', desc: 'Tinjau dan paraf/sahkan dokumen hasil verifikasi, sidang, master, dan STT', path: '/internal/paraf', icon: CheckSquare, category: isPemaraf && !isHead ? 'Pemaraf' : 'Kepala LPMQ', keywords: ['paraf', 'tte', 'pengesahan', 'stt'] },
            ]
          : []),
        ...(isHead || isSuperAdmin
          ? [
              { label: 'Persetujuan Draf Verifikasi', desc: 'Tinjau hasil verifikasi berkas naskah', path: '/internal/verifications?tab=WAITING_APPROVAL', icon: CheckSquare, category: 'Kepala LPMQ', keywords: ['verifikasi', 'persetujuan', 'draf'] },
              { label: 'Riwayat Penugasan Sidang', desc: 'Pantau histori penugasan tim pentashih dan hasil sidang', path: '/internal/distributions/history', icon: Users, category: 'Kepala LPMQ', keywords: ['riwayat', 'sidang', 'pentashih'] },
            ]
          : []),
        ...(isVerifikator || isAdmin || isHead || isSuperAdmin
          ? [
              { label: 'Tugas Verifikasi Naskah', desc: 'Periksa kelengkapan berkas naskah', path: '/internal/verifications', icon: CheckSquare, category: 'Verifikasi', keywords: ['verifikator', 'berkas', 'kalkulator', 'pnbp'] },
              { label: 'Verifikasi Pembayaran PNBP', desc: 'Sahkan setoran SIMPONI penerbit', path: '/internal/payments', icon: CreditCard, category: 'Verifikasi', keywords: ['billing', 'simponi', 'ntpn', 'keuangan'] },
              { label: 'Pusat Tanda Tangan Resmi', desc: 'Daftar dokumen menunggu paraf dan tanda tangan resmi', path: '/internal/signatures', icon: Award, category: 'Dokumen', keywords: ['tte', 'tanda tangan', 'berita acara', 'stt'] },
            ]
          : []),
        ...(isDistributor || isAdmin || isHead || isSuperAdmin
          ? [
              { label: 'Serah-Terima Master & Distribusi', desc: 'Konfirmasi fisik dan bagi tugas tim sidang', path: '/internal/distributions', icon: Users, category: 'Distributor', keywords: ['bast', 'sidang', 'penugasan'] },
              { label: 'Proses Perbaikan di Penerbit', desc: 'Pantau revisi naskah yang sedang diperbaiki penerbit', path: '/internal/revision-process', icon: FileText, category: 'Distributor', keywords: ['revisi', 'perbaikan', 'pengingat'] },
            ]
          : []),
        ...(isPentashih || isSuperAdmin
          ? [
              { label: 'Ruang Kerja Sidang Pentashihan', desc: 'Telaah naskah yang ditugaskan dan unggah hasil sidang', path: '/internal/tashih', icon: CheckSquare, category: 'Pentashih', keywords: ['tashih', 'sidang', 'juz', 'review'] },
            ]
          : []),
        ...(isDokumentator || isDistributor || isAdmin || isHead || isSuperAdmin
          ? [
              { label: 'Pengarsipan Naskah & Deposit', desc: 'Kelola draf STT, deposit 5 eksemplar, dan dokumentasi', path: '/internal/documents', icon: FileText, category: 'Dokumentasi', keywords: ['stt', 'deposit', 'cetak', 'dokumentator'] },
            ]
          : []),
        { label: 'Arsip Dokumen', desc: 'Telusuri arsip dokumen dan riwayat berkas pendaftaran', path: '/internal/archive', icon: FileText, category: 'Dokumen', keywords: ['arsip', 'posdok', 'berkas'] },
        ...(isAdmin || isHead || isSuperAdmin
          ? [
              { label: 'Laporan Layanan & Kinerja', desc: 'Lihat laporan pendaftaran, pentashih, aktivitas pengguna, dan ekspor', path: '/internal/reports', icon: FileText, category: 'Laporan', keywords: ['statistik', 'kinerja', 'sla', 'ekspor', 'aktivitas'] },
              { label: 'Dashboard Laporan SLA', desc: 'Capaian dan persentase kepatuhan SLA tiap proses', path: '/internal/reports/sla', icon: FileText, category: 'Laporan', keywords: ['sla', 'memenuhi', 'melebihi', 'penerbit', 'master fisik', 'awal', 'perbaikan', 'dumi'] },
            ]
          : []),
        ...(isSuperAdmin
          ? [
              { label: 'Konfigurasi Parameter & Layanan', desc: 'Tarif, SLA, kategori mushaf, dan layanan tambahan', path: '/internal/settings', icon: Settings, category: 'Tata Kelola', keywords: ['tarif', 'pnbp', 'sla', 'master'] },
              { label: 'Manajemen Pengguna & Peran', desc: 'Kelola akun internal dan wewenang pengguna', path: '/internal/users', icon: Users, category: 'Tata Kelola', keywords: ['user', 'akun', 'role'] },
              { label: 'Manajemen Tim Inti', desc: 'Atur komposisi tim verifikator, distributor, dan dokumentator', path: '/internal/core-teams', icon: Users, category: 'Tata Kelola', keywords: ['tim', 'rotasi'] },
              { label: 'Direktori Penerbit Mushaf Al-Qur’an', desc: 'Penerbit terverifikasi per alfabet, provinsi, dan pencarian', path: '/internal/publisher-directory', icon: Users, category: 'Tata Kelola', keywords: ['direktori', 'provinsi', 'penerbit'] },
              { label: 'Manajemen Survei Kepuasan', desc: 'Kelola unsur, bank pertanyaan, dan hasil survei', path: '/internal/surveys', icon: FileText, category: 'Tata Kelola', keywords: ['survei', 'ikm'] },
            ]
          : []),
      ];

  const allCommands = Array.from(new Map(rawCommands.map((item) => [item.path, item])).values());

  const filteredCommands = allCommands.filter((cmd) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      cmd.label.toLowerCase().includes(q) ||
      cmd.desc.toLowerCase().includes(q) ||
      cmd.category.toLowerCase().includes(q) ||
      (cmd.keywords || []).some((kw) => kw.toLowerCase().includes(q))
    );
  });

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const handleSelect = (item) => {
    if (!item) return;
    onClose();
    navigate(item.path);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredCommands.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredCommands.length) % Math.max(1, filteredCommands.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredCommands[selectedIndex]) {
        handleSelect(filteredCommands[selectedIndex]);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian Global dan Perintah Cepat"
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 p-4 bg-ink/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl bg-surface rounded-2xl shadow-2xl border border-line overflow-hidden animate-slideUp"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-line bg-surface">
          <Search className="w-5 h-5 text-brand-700 mr-3 shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ketik perintah, nomor registrasi, atau nama modul..."
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted/70 outline-none"
            aria-label="Cari perintah atau halaman"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 text-ink-muted hover:text-ink mr-2 cursor-pointer"
              aria-label="Hapus kata kunci"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-xs font-mono text-ink-muted bg-surface-subtle border border-line rounded">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div ref={listRef} className="max-h-80 overflow-y-auto p-2 space-y-1" role="listbox">
          {filteredCommands.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-muted">
              Tidak ada perintah atau halaman yang cocok dengan "{query}".
            </div>
          ) : (
            filteredCommands.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={item.path + item.label}
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(item)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={clsx(
                    'flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer transition-colors',
                    isSelected
                      ? 'bg-brand-50 border border-brand-200 text-brand-900'
                      : 'hover:bg-surface-subtle text-ink border border-transparent'
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={clsx(
                        'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border',
                        isSelected
                          ? 'bg-brand-700 text-white border-brand-800'
                          : 'bg-surface-subtle text-ink-muted border-line'
                      )}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold truncate">{item.label}</span>
                        <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-surface-subtle text-ink-muted border border-line/60">
                          {item.category}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted truncate mt-0.5">{item.desc}</p>
                    </div>
                  </div>
                  <ArrowRight
                    className={clsx(
                      'w-4 h-4 ml-2 shrink-0 transition-opacity',
                      isSelected ? 'text-brand-700 opacity-100' : 'opacity-0'
                    )}
                  />
                </div>
              );
            })
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="px-4 py-2 border-t border-line bg-surface-subtle/60 text-xs text-ink-muted flex items-center justify-between">
          <span>Gunakan panah ↑↓ untuk navigasi, Enter untuk memilih</span>
          <span className="font-mono">Pencarian Cepat</span>
        </div>
      </div>
    </div>
  );
};

export default CommandSearchDialog;
