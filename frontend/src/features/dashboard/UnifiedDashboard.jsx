import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { accessRoles } from '@/lib/roles';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { confirmAction } from '@/components/ui/confirm';
import {
  CheckSquare,
  Users,
  Award,
  Filter,
  RefreshCw,
  AlertCircle,
  Clock,
  BookOpen,
  Send,
  Sliders,
  Compass,
  CreditCard,
  PlusCircle,
  Layers,
  Search,
  Building2,
  FileText,
  ShieldCheck,
  CheckCircle2,
  Activity,
  TrendingUp,
  AlertTriangle,
  UserCheck,
  PackageCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { registrationApi } from '@/api/registration.api';
import { reminderState, cooldownLabel } from '@/features/distribution/reminder-cooldown';
import { reportApi } from '@/api/report.api';
import { GreetingHeroCard } from '@/components/dashboard/GreetingHeroCard';
import { DailyQuranWidget } from '@/components/dashboard/DailyQuranWidget';
import { QueueOverview, QueueItemMeta, QueuePagination } from '@/components/common/QueueOverview';
import { RegistrationDetailDialog } from '@/components/common/RegistrationDetailDialog';
import { ManualTeamAssignmentDialog } from '@/features/distribution/ManualTeamAssignmentDialog';
import { AssignVerificationDialog } from '@/features/verification/AssignVerificationDialog';
import { registrationNoLabel } from '@/lib/registration-number';
import { layananLabel } from '@/lib/glossary';

export const UnifiedDashboard = () => {
  const { currentUser } = useAuth();
  const userRoles = accessRoles(currentUser?.roles || (currentUser?.role ? [currentUser.role] : []), currentUser?.activeRole || currentUser?.role);
  const isPublisher = userRoles.includes('PENERBIT') || currentUser?.role === 'PENERBIT';
  const isSuperAdmin = userRoles.includes('SUPERADMIN') || currentUser?.role === 'SUPERADMIN';
  const isAdmin = userRoles.includes('ADMIN_INTERNAL') || currentUser?.role === 'ADMIN_INTERNAL' || isSuperAdmin;
  const isKepala = userRoles.includes('KEPALA_LPMQ') || currentUser?.role === 'KEPALA_LPMQ';

  // Super Admin dapat melihat perspektif Operasional Internal atau Perspektif Layanan Penerbit
  const [adminViewMode, setAdminViewMode] = useState('OPERATIONAL'); // 'OPERATIONAL' | 'PUBLISHER'
  const [filterMyTasksOnly, setFilterMyTasksOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState(isPublisher && !isAdmin ? 'ALL' : 'ACTIVE');
  const [searchQuery, setSearchQuery] = useState('');
  const [registrations, setRegistrations] = useState([]);
  const [performanceReport, setPerformanceReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 0 });
  const [counts, setCounts] = useState(null);
  const requestId = useRef(0);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [detailId, setDetailId] = useState(null);
  const [assignmentId, setAssignmentId] = useState(null);
  const [assignmentSuccess, setAssignmentSuccess] = useState('');
  const [verificationAssignReg, setVerificationAssignReg] = useState(null);
  const [remindingId, setRemindingId] = useState(null);
  const [reminderMessage, setReminderMessage] = useState('');
  const isAdminInternal = userRoles.includes('ADMIN_INTERNAL');
  const isDistributor = userRoles.includes('DISTRIBUTOR');
  // Tim pentashih: naskah tim inti hanya oleh distributornya; naskah lama tanpa tim inti oleh Helper Admin. Super Admin hanya memantau.
  const canAssignTeam = isAdminInternal;
  const canAssignTeamFor = (item) => (item.core_team_number ? isDistributor && item.core_distributor_id === currentUser?.id : isAdminInternal);
  const canAssignVerification = isAdmin;

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchQuery.trim();
      setDebouncedSearch((prev) => {
        if (prev === next) return prev;
        setPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const changeStatusFilter = value => { setStatusFilter(value); setPage(1); };

  const handleRemindPublisher = async (item) => {
    if (!(await confirmAction({
      title: 'Kirim pengingat perbaikan?',
      message: `Notifikasi pengingat perbaikan naskah dikirim ke ${item.publisher?.legal_name || 'penerbit'}.`,
      confirmLabel: 'Kirim Pengingat',
    }))) return;
    setRemindingId(item.id);
    setReminderMessage('');
    try {
      const res = await registrationApi.remindPublisher(item.id);
      setReminderMessage(res.message || `Pengingat berhasil dikirim kepada ${item.publisher?.legal_name || 'penerbit'}.`);
      fetchRegistrations();
    } catch (err) {
      setReminderMessage(`Gagal mengirim pengingat: ${err.message || 'Terjadi kesalahan'}`);
    } finally {
      setRemindingId(null);
    }
  };

  const fetchRegistrations = async () => {
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const res = await registrationApi.listRegistrations({
        my_tasks: filterMyTasksOnly ? 'true' : undefined,
        page,
        limit: 20,
        search: debouncedSearch || undefined,
        segment: ['VERIFICATION', 'TASHIH', 'COMPLETED'].includes(statusFilter) ? statusFilter : undefined,
        queue_only: statusFilter === 'ACTIVE' ? 'true' : undefined,
      });
      if (request !== requestId.current) return;
      if (res?.data) {
        setRegistrations(res.data);
        setPagination(res.pagination || { total: res.data.length, page, limit: 20, totalPages: 1 });
        setCounts(res.summary?.by_status || null);
      }
    } catch (err) {
      if (request === requestId.current) setError(err.message || 'Gagal memuat antrean data dari server');
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchRegistrations();
    return () => { requestId.current += 1; };
  }, [currentUser, filterMyTasksOnly, page, statusFilter, debouncedSearch]);

  useEffect(() => {
    const canViewPerformance = userRoles.some(r =>
      ['SUPERADMIN', 'ADMIN_INTERNAL', 'KEPALA_LPMQ', 'VERIFIKATOR'].includes(r)
    );
    if (canViewPerformance) {
      reportApi
        .getVerificationPerformance()
        .then((res) => {
          if (res?.data) {
            setPerformanceReport(res.data);
          }
        })
        .catch(() => {
          // Metrik non-kritis, diamkan agar tidak mengganggu tabel utama
        });
    }
  }, [currentUser, isPublisher, userRoles]);

  // Kalkulasi Metrik Internal
  const countStatuses = statuses => counts
    ? statuses.reduce((sum, status) => sum + (counts[status] || 0), 0)
    : registrations.filter(item => statuses.includes(item.status)).length;
  const countVerification = countStatuses(['READY_FOR_VERIFICATION', 'VERIFICATION_ASSIGNED', 'IN_VERIFICATION', 'WAITING_VERIFICATION_APPROVAL', 'VERIFICATION_APPROVED']);

  const countTashih = countStatuses(['WAITING_DISTRIBUTOR_RECEIPT', 'WAITING_DISTRIBUTION', 'TASHIH_IN_PROGRESS']);

  const countSTT = countStatuses(['STT_ISSUED', 'DOCUMENTATION_IN_PROGRESS', 'COMPLETED']);

  // Kalkulasi Metrik Penerbit / PNBP
  const inProgressCount = countStatuses(['READY_FOR_VERIFICATION', 'VERIFICATION_ASSIGNED', 'IN_VERIFICATION', 'WAITING_DISTRIBUTOR_RECEIPT', 'WAITING_DISTRIBUTION', 'TASHIH_IN_PROGRESS']);

  const completedCount = countSTT;

  const totalBilling = registrations.reduce((sum, r) => {
    const fee = r.fee_sla_snapshot?.base_fee || r.service_type?.base_fee || 0;
    return sum + Number(fee);
  }, 0);

  const formatRupiah = (val) =>
    new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(val);

  // Quick Actions disesuaikan dengan role - Harmonisasi satu warna aksen brand untuk semua modul
  const quickActions = useMemo(() => {
    if (isPublisher && !isAdmin) {
      return [
        {
          title: 'Ajukan Naskah Baru',
          desc: 'Inisiasi registrasi dan pengiriman dokumen naskah',
          icon: PlusCircle,
          path: '/publisher/new-registration',
          iconBg: 'bg-brand-700 text-white',
          cardHover: 'hover:border-brand-700 hover:bg-brand-50/40',
        },
        {
          title: 'Portofolio Pengajuan',
          desc: 'Pantau tahapan proses dan rekam jejak status',
          icon: Layers,
          path: '/publisher/registrations',
          iconBg: 'bg-brand-700 text-white',
          cardHover: 'hover:border-brand-700 hover:bg-brand-50/40',
        },
        {
          title: 'Tagihan PNBP',
          desc: 'Kelola kode billing SIMPONI dan bukti pembayaran',
          icon: CreditCard,
          path: '/publisher/billing',
          iconBg: 'bg-brand-700 text-white',
          cardHover: 'hover:border-brand-700 hover:bg-brand-50/40',
        },
        {
          title: 'Arsip Surat Tashih',
          desc: 'Akses dokumen STT resmi dengan validasi QR',
          icon: Award,
          path: '/publisher/documents',
          iconBg: 'bg-brand-700 text-white',
          cardHover: 'hover:border-brand-700 hover:bg-brand-50/40',
        },
      ];
    }

    const items = [
      {
        title: 'Penerimaan Master Fisik',
        desc: 'Penerimaan dan verifikasi master fisik naskah per juz',
        icon: PackageCheck,
        path: '/internal/master-intake',
        iconBg: 'bg-brand-50 text-brand-fg border border-brand-100',
        cardHover: 'hover:border-brand-700 hover:bg-brand-50/30',
        allowed: isAdmin || isSuperAdmin || isKepala,
      },
      {
        title: 'Penugasan Tim Pentashih',
        desc: 'Penetapan tim pentashih pada naskah yang siap ditashih',
        icon: Users,
        path: '/internal#antrean-tim',
        iconBg: 'bg-brand-50 text-brand-fg border border-brand-100',
        cardHover: 'hover:border-brand-700 hover:bg-brand-50/30',
        allowed: canAssignTeam,
      },
      {
        title: isKepala ? 'Persetujuan Verifikasi' : 'Verifikasi Berkas',
        desc: isKepala ? 'Disposisi penugasan dan persetujuan draf surat' : 'Pemeriksaan naskah dan legalitas penerbit',
        icon: CheckSquare,
        path: '/internal/verifications',
        iconBg: 'bg-brand-50 text-brand-fg border border-brand-100',
        cardHover: 'hover:border-brand-700 hover:bg-brand-50/30',
        allowed: isSuperAdmin || userRoles.includes('VERIFIKATOR') || isKepala,
      },
      {
        title: 'Distribusi Pentashihan',
        desc: 'Penyerahan naskah dan berkas kerja tim pentashih',
        icon: Send,
        path: '/internal/distributions',
        iconBg: 'bg-brand-50 text-brand-fg border border-brand-100',
        cardHover: 'hover:border-brand-700 hover:bg-brand-50/30',
        allowed: isSuperAdmin || userRoles.includes('DISTRIBUTOR') || userRoles.includes('VERIFIKATOR') || isKepala,
      },
      {
        title: 'Sidang Pentashihan',
        desc: 'Pencatatan hasil telaah lafaz, rasm, dan waqaf',
        icon: BookOpen,
        path: '/internal/tashih',
        iconBg: 'bg-brand-50 text-brand-fg border border-brand-100',
        cardHover: 'hover:border-brand-700 hover:bg-brand-50/30',
        allowed: isSuperAdmin || userRoles.includes('PENTASHIH'),
      },
      {
        title: 'Penetapan STT',
        desc: 'Berita acara sidang dan pengesahan dokumen tanda tashih',
        icon: Award,
        path: '/internal/documents',
        iconBg: 'bg-brand-50 text-brand-fg border border-brand-100',
        cardHover: 'hover:border-brand-700 hover:bg-brand-50/30',
        allowed: isSuperAdmin || userRoles.includes('DOKUMENTATOR') || userRoles.includes('KEPALA_LPMQ'),
      },
      {
        title: 'Pengaturan Layanan',
        desc: 'Kelola kategori naskah, tarif PNBP, batas waktu, dan parameter',
        icon: Sliders,
        path: '/internal/settings',
        iconBg: 'bg-brand-50 text-brand-fg border border-brand-100',
        cardHover: 'hover:border-brand-700 hover:bg-brand-50/30',
        allowed: isSuperAdmin,
      },
      {
        title: 'Manajemen Pengguna',
        desc: 'Kelola akun staf, hak akses peran, dan kewenangan',
        icon: Users,
        path: '/internal/users',
        iconBg: 'bg-brand-50 text-brand-fg border border-brand-100',
        cardHover: 'hover:border-brand-700 hover:bg-brand-50/30',
        allowed: isSuperAdmin,
      },
    ];

    return items.filter((item) => item.allowed);
  }, [isPublisher, isAdmin, userRoles]);

  // Filtering happens before server pagination, so older tasks remain searchable.
  const filteredRegistrations = registrations;

  // Label nama dan role pengguna untuk Greeting Card
  const greetingUserName = isPublisher
    ? (currentUser?.publisherName || currentUser?.name || 'Penerbit Mushaf')
    : (currentUser?.name || 'Petugas LPMQ');
  const greetingRoleLabel = isPublisher
    ? 'Penerbit Mushaf Terdaftar'
    : isSuperAdmin
    ? 'Super Admin LPMQ'
    : (userRoles.includes('ADMIN_INTERNAL') || currentUser?.role === 'ADMIN_INTERNAL')
    ? 'Helper Admin LPMQ'
    : `Petugas LPMQ — ${currentUser?.role || 'Staff'}`;
  const greetingExtra = isPublisher
    ? (currentUser?.publisherId ? `ID: ${currentUser.publisherId.slice(0, 8)}` : 'Verifikasi Kemenag')
    : (currentUser?.nip ? `NIP: ${currentUser.nip}` : 'LPMQ Kemenag RI');

  const showOperationalCards = !isPublisher || (isSuperAdmin && adminViewMode === 'OPERATIONAL');

  return (
    <div className="space-y-6">
      {/* 1. Greeting Hero Card */}
      <GreetingHeroCard
        userName={greetingUserName}
        roleLabel={greetingRoleLabel}
        badgeExtra={greetingExtra}
        subtext={
          isPublisher
            ? 'Layanan Mandiri Pendaftaran, Pemantauan Pentashihan, dan Pengunduhan Dokumen STT Resmi LPMQ Kemenag RI'
            : 'Pemantauan terintegrasi untuk verifikasi, distribusi, pentashihan, dan pengesahan Surat Tanda Tashih'
        }
      />

      {/* 2. Daily Hadith & Al-Qur'an Widget */}
      <DailyQuranWidget />

      {/* 3. Role-based operational actions */}
      <div className="bg-white rounded-xl border border-line shadow-2xs p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-3 border-b border-line">
          <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-ink flex items-center gap-2">
            <Compass className="w-4 h-4 text-brand-700" />
            <span>Akses Proses Utama</span>
          </h3>
          <span className="text-xs text-ink-muted font-medium">
            {isPublisher ? 'Layanan sesuai profil penerbit' : 'Akses berbasis peran dan kewenangan'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {quickActions.map((action, idx) => {
            const Icon = action.icon;
            return (
              <Link
                key={idx}
                to={action.path}
                className={`group p-4 rounded-xl border border-line bg-surface hover:bg-white ${action.cardHover || 'hover:border-brand-700 hover:shadow-xs'} active:scale-[0.98] transition-all duration-200 flex flex-col justify-between`}
              >
                <div>
                  <div className={`w-10 h-10 rounded-xl ${action.iconBg} flex items-center justify-center shadow-xs mb-3 group-hover:scale-105 transition-transform`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h4 className="text-sm font-bold text-ink group-hover:text-brand-800 leading-snug mb-1.5">
                    {action.title}
                  </h4>
                  <p className="text-xs text-ink-muted group-hover:text-ink leading-relaxed">
                    {action.desc}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* 4. Statistics Overview Section */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-brand-700" />
            <h3 className="text-sm font-bold text-ink">
              Indikator Operasional
            </h3>
          </div>

          <div className="flex items-center gap-2">
            {/* Super Admin Perspective Switcher */}
            {isSuperAdmin && (
              <div className="inline-flex items-center p-1 rounded-lg bg-surface-subtle border border-line text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setAdminViewMode('OPERATIONAL')}
                  className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                    adminViewMode === 'OPERATIONAL'
                      ? 'bg-white text-brand-800 shadow-2xs font-bold'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Alur Sidang Internal
                </button>
                <button
                  type="button"
                  onClick={() => setAdminViewMode('PUBLISHER')}
                  className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                    adminViewMode === 'PUBLISHER'
                      ? 'bg-white text-brand-800 shadow-2xs font-bold'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Layanan Penerbit & PNBP
                </button>
              </div>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={fetchRegistrations}
              disabled={loading}
              icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-brand-700' : ''}`} />}
            >
              Segarkan
            </Button>
          </div>
        </div>

        {/* Grid Kartu Metrik dengan Palet Warna Kaya & Elegan */}
        {showOperationalCards ? (
          /* Kartu Perspektif Operasional Internal */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: Verifikasi Berkas */}
            <div className="rounded-xl border border-line p-4 shadow-2xs hover:border-civic-infoLine transition-all bg-surface">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-civic-info text-white flex items-center justify-center shadow-sm shadow-civic-info/25">
                  <CheckSquare className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-civic-infoSoft text-civic-info border border-civic-infoLine">
                  Tahap 1
                </span>
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-3xl font-black text-civic-info tabular-nums">
                  {countVerification}
                </div>
                <div className="text-xs font-bold text-civic-info mt-1">Verifikasi Berkas</div>
                <div className="text-xs text-ink-muted mt-0.5">Pemeriksaan naskah & kelengkapan</div>
              </div>
            </div>

            {/* Card 2: Sidang Pentashihan */}
            <div className="rounded-xl border border-line p-4 shadow-2xs hover:border-civic-warningLine transition-all bg-surface">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-civic-warning text-white flex items-center justify-center shadow-sm shadow-civic-warning/25">
                  <BookOpen className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-civic-warningSoft text-civic-warning border border-civic-warningLine">
                  Tahap 2
                </span>
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-3xl font-black text-civic-warning tabular-nums">
                  {countTashih}
                </div>
                <div className="text-xs font-bold text-civic-warning mt-1">Sidang Pentashihan</div>
                <div className="text-xs text-ink-muted mt-0.5">Telaah lafaz & rasm usmani</div>
              </div>
            </div>

            {/* Card 3: Penetapan STT */}
            <div className="rounded-xl border border-line p-4 shadow-2xs hover:border-civic-infoLine transition-all bg-surface">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-civic-info text-white flex items-center justify-center shadow-sm shadow-civic-info/25">
                  <Award className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-civic-infoSoft text-civic-info border border-civic-infoLine">
                  Tahap 3
                </span>
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-3xl font-black text-civic-info tabular-nums">
                  {countSTT}
                </div>
                <div className="text-xs font-bold text-civic-info mt-1">Penetapan Dokumen STT</div>
                <div className="text-xs text-ink-muted mt-0.5">Berita acara & tanda tashih sah</div>
              </div>
            </div>

            {/* Card 4: Total Naskah */}
            <div className="rounded-xl border border-line p-4 shadow-2xs hover:border-brand-100 transition-all bg-surface">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-brand-700 text-white flex items-center justify-center shadow-sm shadow-brand-700/25">
                  <Users className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-brand-100 text-brand-900 border border-brand-100">
                  Total
                </span>
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-3xl font-black text-brand-950 tabular-nums">
                  {registrations.length}
                </div>
                <div className="text-xs font-bold text-brand-900 mt-1">Total Naskah Masuk</div>
                <div className="text-xs text-ink-muted mt-0.5">Seluruh berkas dalam antrean</div>
              </div>
            </div>
          </div>
        ) : (
          /* Kartu Perspektif Layanan Penerbit & PNBP */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: Billing PNBP */}
            <div className="rounded-xl border border-line p-4 shadow-2xs hover:border-civic-warningLine transition-all bg-surface">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-civic-warning text-white flex items-center justify-center shadow-sm shadow-civic-warning/25">
                  <CreditCard className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-civicGold-100 text-civicGold-700 border border-civicGold-700">
                  SIMPONI
                </span>
              </div>
              <div className="mt-3">
                <div className="text-xl sm:text-2xl font-black text-civic-warning tabular-nums">
                  {formatRupiah(totalBilling)}
                </div>
                <div className="text-xs font-bold text-civic-warning mt-1">Billing PNBP Terdaftar</div>
                <div className="text-xs text-ink-muted mt-0.5">Nominal naskah pada halaman ini</div>
              </div>
            </div>

            {/* Card 2: Sedang Diproses */}
            <div className="rounded-xl border border-line p-4 shadow-2xs hover:border-civic-infoLine transition-all bg-surface">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-civic-info text-white flex items-center justify-center shadow-sm shadow-civic-info/25">
                  <Clock className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-civic-infoSoft text-civic-info border border-civic-infoLine">
                  Diproses
                </span>
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-3xl font-black text-civic-info tabular-nums">
                  {inProgressCount}
                </div>
                <div className="text-xs font-bold text-civic-info mt-1">Sedang Ditashih</div>
                <div className="text-xs text-ink-muted mt-0.5">Dalam verifikasi & sidang</div>
              </div>
            </div>

            {/* Card 3: STT Terbit */}
            <div className="rounded-xl border border-line p-4 shadow-2xs hover:border-brand-100 transition-all bg-surface">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-brand-700 text-white flex items-center justify-center shadow-sm shadow-brand-700/25">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-brand-100 text-brand-900 border border-brand-100">
                  Selesai
                </span>
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-3xl font-black text-brand-950 tabular-nums">
                  {completedCount}
                </div>
                <div className="text-xs font-bold text-brand-900 mt-1">Surat Tashih Terbit</div>
                <div className="text-xs text-ink-muted mt-0.5">Dokumen sah bersertifikat</div>
              </div>
            </div>

            {/* Card 4: Total Pengajuan */}
            <div className="rounded-xl border border-line p-4 shadow-2xs hover:border-civic-infoLine transition-all bg-surface">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-civic-info text-white flex items-center justify-center shadow-sm shadow-civic-info/25">
                  <FileText className="w-5 h-5" />
                </div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-civic-infoSoft text-civic-info border border-civic-infoLine">
                  Naskah
                </span>
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-3xl font-black text-civic-info tabular-nums">
                  {registrations.length}
                </div>
                <div className="text-xs font-bold text-civic-info mt-1">Total Permohonan</div>
                <div className="text-xs text-ink-muted mt-0.5">Semua riwayat permohonan</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4b. Ringkasan Kinerja & Kepatuhan SLA (VER-I06) - Clean & Professional */}
      {showOperationalCards && performanceReport && (
        <div className="bg-surface rounded-xl p-5 text-ink shadow-2xs border border-line">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-4 border-b border-line">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-brand-50 text-brand-fg flex items-center justify-center border border-brand-100">
                <Activity className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-bold tracking-wide uppercase text-ink">
                  Kinerja Verifikasi & Standar Pelayanan Pentashihan LPMQ
                </h4>
                <p className="text-xs text-ink-muted">
                  Standar Waktu Layanan: telaah berkas maksimal 48 jam • batas pembayaran PNBP 7 hari
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-50 text-brand-800 text-xs font-bold border border-brand-200 self-start sm:self-auto">
              <TrendingUp className="w-3.5 h-3.5 text-brand-fg" />
              <span>Kepatuhan Target Waktu: {performanceReport.summary?.compliance_rate_percent ?? 100}%</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-surface-subtle/80 rounded-xl p-3.5 border border-line">
              <div className="text-ink-muted text-xs mb-1">Rata-rata Waktu Telaah</div>
              <div className="text-xl font-black text-ink">
                {performanceReport.summary?.avg_duration_hours ?? 0}{' '}
                <span className="text-xs font-normal text-ink-muted">jam</span>
              </div>
              <div className="text-xs text-brand-fg font-semibold mt-0.5">Target Maksimal: 48 jam</div>
            </div>

            <div className="bg-surface-subtle/80 rounded-xl p-3.5 border border-line">
              <div className="text-ink-muted text-xs mb-1">Keputusan Telaah</div>
              <div className="text-xl font-black text-ink">
                <span className="text-brand-fg font-bold">{performanceReport.summary?.total_passed ?? 0}</span>
                <span className="text-ink-muted text-xs font-normal mx-1">/</span>
                <span className="text-civic-warning font-bold">{performanceReport.summary?.total_revision ?? 0}</span>
              </div>
              <div className="text-xs text-ink-muted font-medium mt-0.5">Lolos vs Perlu Revisi</div>
            </div>

            <div className="bg-surface-subtle/80 rounded-xl p-3.5 border border-line">
              <div className="text-ink-muted text-xs mb-1">Melebihi Batas Waktu</div>
              <div className="text-xl font-black text-ink">
                {performanceReport.summary?.total_overdue ?? 0}{' '}
                <span className="text-xs font-normal text-ink-muted">berkas</span>
              </div>
              <div className="text-xs mt-0.5">
                {(performanceReport.summary?.total_overdue || 0) > 0 ? (
                  <span className="text-civic-danger font-semibold flex items-center gap-1">
                    <AlertTriangle className="w-2.5 h-2.5" /> Perlu tindak lanjut
                  </span>
                ) : (
                  <span className="text-brand-fg font-semibold">Semua tepat waktu</span>
                )}
              </div>
            </div>

            <div className="bg-surface-subtle/80 rounded-xl p-3.5 border border-line">
              <div className="text-ink-muted text-xs mb-1">PNBP Terverifikasi</div>
              <div className="text-base sm:text-lg font-black text-civicGold-700 truncate">
                {formatRupiah(performanceReport.payments?.total_verified_amount ?? 0)}
              </div>
              <div className="text-xs text-ink-muted font-medium mt-0.5">
                {performanceReport.payments?.verified_count ?? 0} transaksi lunas
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-civic-dangerSoft border border-civic-dangerLine text-civic-danger text-sm flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Gangguan layanan data: </span>
            {error}
          </div>
        </div>
      )}

      {!error && <QueueOverview total={pagination.total} oldest={registrations[0]?.queue_entered_at} fifo={!isPublisher || isSuperAdmin} loading={loading} />}

      {/* 5. Tabel Antrean & Riwayat Pengajuan Naskah */}
      {assignmentSuccess && <p role="status" className="rounded-xl border border-brand-100 bg-brand-50 p-4 text-sm text-brand-800">{assignmentSuccess}</p>}
      {reminderMessage && (
        <div role="status" className="rounded-xl border border-civic-warningLine bg-civic-warningSoft p-4 text-sm font-semibold text-civic-warning flex items-center justify-between">
          <span>{reminderMessage}</span>
          <button type="button" onClick={() => setReminderMessage('')} className="text-civic-warning hover:text-ink font-bold ml-2">✕</button>
        </div>
      )}
      <div id="antrean-tim" className="bg-white rounded-xl border border-line shadow-2xs overflow-hidden scroll-mt-6">
        {/* Header & Filter Controls */}
        <div className="p-5 sm:p-6 border-b border-line space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-ink">
                {isPublisher
                  ? 'Portofolio Permohonan Terkini'
                  : 'Antrean Kerja Pentashihan'}
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                {pagination.total} naskah dalam filter • maksimal 20 per halaman
              </p>
            </div>

            {/* Search Input */}
            <div className="relative w-full md:w-auto md:min-w-[260px]">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Cari permohonan naskah"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nomor, judul, penerbit..."
                className="w-full pl-9 pr-3.5 py-2 text-xs bg-canvas/70 border border-line-strong rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 transition-all text-ink"
              />
            </div>
          </div>

          {/* Filter Status Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-ink-muted uppercase tracking-wider mr-1 flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-brand-700" />
                Segmentasi:
              </span>
              <button
                onClick={() => changeStatusFilter('ACTIVE')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all ${statusFilter === 'ACTIVE' ? 'bg-brand-700 text-white' : 'bg-brand-50 text-brand-800 border border-brand-100'}`}
              >Antrean Aktif</button>
              <button
                onClick={() => changeStatusFilter('ALL')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  statusFilter === 'ALL'
                    ? 'bg-ink text-canvas shadow-xs'
                    : 'bg-surface-subtle text-ink-muted hover:bg-surface-strong'
                }`}
              >
                Semua & Riwayat
              </button>
              <button
                onClick={() => changeStatusFilter('VERIFICATION')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  statusFilter === 'VERIFICATION'
                    ? 'bg-civic-info text-white shadow-xs'
                    : 'bg-civic-infoSoft text-civic-info hover:bg-civic-infoSoft border border-civic-infoLine/60'
                }`}
              >
                Verifikasi ({countVerification})
              </button>
              <button
                onClick={() => changeStatusFilter('TASHIH')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  statusFilter === 'TASHIH'
                    ? 'bg-civic-warning text-white shadow-xs'
                    : 'bg-civic-warningSoft text-civic-warning hover:bg-civic-warningSoft border border-civic-warningLine/60'
                }`}
              >
                Sidang Tashih ({countTashih})
              </button>
              <button
                onClick={() => changeStatusFilter('COMPLETED')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  statusFilter === 'COMPLETED'
                    ? 'bg-brand-700 text-white shadow-xs'
                    : 'bg-brand-50 text-brand-900 hover:bg-brand-100 border border-brand-100/60'
                }`}
              >
                STT Terbit ({countSTT})
              </button>
            </div>

            {!isPublisher && (
              <button
                onClick={() => { setFilterMyTasksOnly(!filterMyTasksOnly); setPage(1); }}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                  filterMyTasksOnly
                    ? 'bg-civic-warning text-white border-civic-warning shadow-xs'
                    : 'bg-white text-ink border-line-strong hover:bg-canvas'
                }`}
              >
                {filterMyTasksOnly ? '✓ Penugasan Saya' : 'Seluruh Penugasan'}
              </button>
            )}
          </div>
        </div>

        {/* Tabel Data */}
        {loading ? (
          <div className="py-16 text-center text-ink-muted">
            <RefreshCw className="w-7 h-7 animate-spin mx-auto mb-2 text-brand-700" />
            <p className="text-xs font-semibold">Memuat data naskah pentashihan...</p>
          </div>
        ) : error ? null : filteredRegistrations.length === 0 ? (
          <div className="py-16 text-center text-ink-muted max-w-sm mx-auto">
            <div className="w-12 h-12 rounded-full bg-surface-subtle text-ink-muted flex items-center justify-center mx-auto mb-2.5">
              <CheckSquare className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-ink">Tidak ada data naskah</p>
            <p className="text-xs text-ink-muted mt-1">
              {searchQuery
                ? `Tidak ditemukan hasil untuk "${searchQuery}"`
                : 'Belum ada antrean naskah pada kriteria filter ini.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-canvas/80 text-ink-muted text-xs font-bold uppercase tracking-wider border-b border-line">
                  <th className="py-3.5 px-6">Referensi & Tanggal</th>
                  <th className="py-3.5 px-6">Entitas & Naskah</th>
                  <th className="py-3.5 px-6">Profil Layanan</th>
                  {!isPublisher && <th className="py-3.5 px-6">Penanggung Jawab</th>}
                  <th className="py-3.5 px-6">Status Sistem</th>
                  <th className="py-3.5 px-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {filteredRegistrations.map((item) => (
                  <tr key={item.id} className="hover:bg-brand-50/40 transition-colors">
                    <td className="py-4 px-6">
                      <span className="font-mono text-xs font-bold text-ink block">
                        {item.registration_no || item.registrationNumber || registrationNoLabel(item)}
                      </span>
                      <span className="text-xs text-ink-muted">
                        {new Date(item.created_at || item.submittedAt).toLocaleDateString('id-ID', {
                           day: 'numeric',
                           month: 'short',
                           year: 'numeric',
                        })}
                      </span>
                    </td>
                    <td className="py-4 px-6">
                      <span className="font-bold text-ink block line-clamp-1">
                        {item.title || item.mushafTitle}
                      </span>
                      <span className="text-xs text-brand-800 font-semibold block">
                        {item.publisher?.legal_name || item.publisherName || 'Penerbit Terdaftar'}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-xs text-ink-muted">
                      <span className="font-semibold text-ink block">
                        {layananLabel(item, item.serviceType || 'Tashih Reguler')}
                      </span>
                      <span className="text-xs text-ink-muted">
                        {item.service_type?.category?.name || 'Mushaf Cetak'}
                      </span>
                    </td>
                    {!isPublisher && (
                      <td className="py-4 px-6 text-xs">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5" title="Verifikator Berkas">
                            <span className="text-2xs font-bold px-1.5 py-0.5 rounded bg-brand-50 text-brand-900 border border-brand-200 shrink-0">
                              Verifikator
                            </span>
                            <span className="font-semibold text-ink truncate max-w-[130px]">
                              {item.assigned_verifier?.name || item.core_verifier?.name || item.verification_assignments?.[0]?.verifier?.name || (
                                <span className="text-ink-muted italic font-normal">Belum ditugaskan</span>
                              )}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5" title="Distributor Sidang">
                            <span className="text-2xs font-bold px-1.5 py-0.5 rounded bg-civic-infoSoft text-civic-info border border-civic-infoLine shrink-0">
                              Distributor
                            </span>
                            <span className="font-semibold text-ink truncate max-w-[130px]">
                              {item.core_distributor?.name || (
                                item.core_team_number ? `Tim Inti #${item.core_team_number}` : (
                                  <span className="text-ink-muted italic font-normal">Belum ditetapkan</span>
                                )
                              )}
                            </span>
                          </div>
                        </div>
                      </td>
                    )}
                    <td className="py-4 px-6">
                      <StatusBadge registration={item} status={item.status} />
                      <div className="mt-2"><QueueItemMeta item={item} /></div>
                    </td>
                    <td className="py-4 px-6 text-right">
                      {isAdmin && item.status === 'REVISION_REQUIRED' && (() => {
                        const remind = reminderState(item);
                        return (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-xs mb-2 block ml-auto font-bold border-civic-warningLine text-civic-warning bg-civic-warningSoft hover:bg-civic-warningSoft/80"
                            onClick={() => handleRemindPublisher(item)}
                            disabled={remindingId === item.id || remind.msLeft > 0}
                            title={remind.msLeft > 0 ? `Pengingat baru saja dikirim. Bisa dikirim lagi ${cooldownLabel(remind.msLeft)}.` : undefined}
                          >
                            <Send className="w-3.5 h-3.5 mr-1 inline" />
                            {remindingId === item.id
                              ? 'Mengirim...'
                              : remind.msLeft > 0
                              ? `Bisa diingatkan ${cooldownLabel(remind.msLeft)}`
                              : 'Kirim Pengingat'}
                          </Button>
                        );
                      })()}
                      {canAssignTeamFor(item) && item.status === 'WAITING_DISTRIBUTION' && (
                        <Button variant="primary" size="sm" className="text-xs mb-2 block ml-auto" onClick={() => setAssignmentId(item.id)}>
                          Tetapkan Tim
                        </Button>
                      )}
                      {canAssignVerification && item.status === 'READY_FOR_VERIFICATION' && (item.physical_master_intake?.status === 'RECEIVED' || item.physical_master?.status === 'RECEIVED') && (
                        <Button
                          variant="primary"
                          size="sm"
                          className="text-xs mb-2 block ml-auto font-bold"
                          onClick={() => setVerificationAssignReg(item)}
                        >
                          <UserCheck className="w-3.5 h-3.5 mr-1" />
                          Tugaskan Verifikator
                        </Button>
                      )}
                      {isAdmin && item.status === 'READY_FOR_VERIFICATION' && (item.physical_master_intake?.status !== 'RECEIVED' && item.physical_master?.status !== 'RECEIVED') && (
                        <Link
                          to={`/internal/master-intake?search=${encodeURIComponent(item.registration_no || item.registrationNumber || '')}`}
                          className="inline-flex items-center text-xs mb-2 ml-auto font-bold bg-civic-warning hover:bg-civic-warning text-white px-2.5 py-1.5 rounded-lg shadow-2xs transition-colors"
                        >
                          <PackageCheck className="w-3.5 h-3.5 mr-1" />
                          Intake Master Fisik
                        </Link>
                      )}
                      <Button variant="outline" size="sm" className="text-xs" onClick={() => setDetailId(item.id)}>
                        Tinjau Detail
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {!error && <QueuePagination pagination={pagination} loading={loading} onPageChange={setPage} />}
      {detailId && <RegistrationDetailDialog key={detailId} id={detailId} onClose={() => setDetailId(null)} />}
      {assignmentId && <ManualTeamAssignmentDialog key={assignmentId} id={assignmentId} onClose={() => setAssignmentId(null)} onAssigned={() => { setAssignmentId(null); setAssignmentSuccess('Tim pentashih berhasil ditetapkan. Penugasan dan notifikasi telah dicatat.'); fetchRegistrations(); }} />}
      {verificationAssignReg && (
        <AssignVerificationDialog
          key={verificationAssignReg.id}
          registration={verificationAssignReg}
          onClose={() => setVerificationAssignReg(null)}
          onSuccess={() => {
            setVerificationAssignReg(null);
            setAssignmentSuccess('Verifikator berhasil ditugaskan dan Disposisi telah diterbitkan.');
            fetchRegistrations();
          }}
          onConflict={() => {
            setVerificationAssignReg(null);
            fetchRegistrations();
          }}
        />
      )}
    </div>
  );
};

export default UnifiedDashboard;
