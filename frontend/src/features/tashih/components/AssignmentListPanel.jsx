import React from 'react';
import { SlaPercentBadge } from '@/components/ui/SlaPercentBadge';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Clock, CheckCircle2, ShieldCheck, Search, RefreshCw, AlertCircle, BookOpen, FileText, Calendar, AlertTriangle } from 'lucide-react';
import { clsx } from 'clsx';
import { formatJuzCoverage } from '../utils/formatJuzCoverage';
import { layananLabel } from '@/lib/glossary';

export const AssignmentListPanel = ({
  activeCount, completedCount, currentUser, page, activeTab, setActiveTab,
  setPage, searchQuery, setSearchQuery, loading, error, filteredAssignments,
  getStageLabel, openReviewModal, hasMore,
  initialCount = activeCount,
  revisionCount = 0,
  onTabChange,
}) => {
  const handleTabClick = (tab) => {
    if (onTabChange) {
      onTabChange(tab);
    } else {
      setActiveTab(tab);
      setPage(1);
    }
  };

  return (
  <>
      {/* 2. Kartu Statistik Ringkas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-line p-4 bg-surface shadow-2xs hover:border-civic-warningLine transition-all">
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-lg bg-civic-warning text-white flex items-center justify-center">
              <Clock className="w-4.5 h-4.5" />
            </div>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-civic-warningSoft text-civic-warning border border-civic-warningLine">
              Perlu Ditelaah
            </span>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-civic-warning tabular-nums">{activeCount}</div>
            <div className="text-xs font-bold text-civic-warning mt-0.5">Tugas Sidang Aktif</div>
            <div className="text-xs text-ink-muted">Pada halaman {page}</div>
          </div>
        </div>

        <div className="rounded-xl border border-line p-4 bg-surface shadow-2xs hover:border-brand-100 transition-all">
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-lg bg-brand-700 text-white flex items-center justify-center">
              <CheckCircle2 className="w-4.5 h-4.5" />
            </div>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-brand-100 text-brand-900 border border-brand-100">
              Selesai
            </span>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-brand-950 tabular-nums">{completedCount}</div>
            <div className="text-xs font-bold text-brand-900 mt-0.5">Riwayat Selesai</div>
            <div className="text-xs text-ink-muted">Pada halaman {page}</div>
          </div>
        </div>

        <div className="rounded-xl border border-line p-4 bg-surface shadow-2xs hover:border-civic-infoLine transition-all">
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-lg bg-civic-info text-white flex items-center justify-center">
              <ShieldCheck className="w-4.5 h-4.5" />
            </div>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-civic-infoSoft text-civic-info border border-civic-infoLine">
              Kewenangan
            </span>
          </div>
          <div className="mt-3">
            <div className="text-sm font-black text-civic-info">{currentUser?.name || 'Pentashih'}</div>
            <div className="text-xs font-bold text-civic-info mt-0.5">Anggota Tim Pentashih LPMQ</div>
            <div className="text-xs text-ink-muted">Penugasan berbasis SK aktif Kepala LPMQ</div>
          </div>
        </div>
      </div>

      {/* 3. Panel Daftar Penugasan Sidang */}
      <div className="bg-white rounded-2xl border border-line/90 shadow-xs overflow-hidden">
        {/* Tab & Filter Bar */}
        <div className="p-5 sm:p-6 border-b border-line space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            {/* Tabs */}
            <div className="inline-flex items-center p-1 rounded-xl bg-surface-subtle border border-line text-xs font-semibold overflow-x-auto">
              <button
                type="button"
                onClick={() => handleTabClick('ACTIVE')}
                className={clsx(
                  'px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                  activeTab === 'ACTIVE'
                    ? 'bg-white text-brand-900 font-bold shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                )}
              >
                <span>Tugas Sidang Awal</span>
                <span className="px-1.5 py-0.2 rounded-full bg-civic-warningSoft text-civic-warning text-xs font-bold">
                  {initialCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleTabClick('REVISION')}
                className={clsx(
                  'px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                  activeTab === 'REVISION'
                    ? 'bg-white text-brand-900 font-bold shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                )}
              >
                <span>Tashih Revisi & Dumi</span>
                <span className="px-1.5 py-0.2 rounded-full bg-brand-50 text-brand-800 text-xs font-bold">
                  {revisionCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleTabClick('COMPLETED')}
                className={clsx(
                  'px-3.5 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                  activeTab === 'COMPLETED'
                    ? 'bg-white text-brand-900 font-bold shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                )}
              >
                <span>Riwayat Selesai</span>
                <span className="px-1.5 py-0.2 rounded-full bg-surface-strong text-ink text-xs">
                  {completedCount}
                </span>
              </button>
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-auto sm:min-w-[280px]">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Cari penugasan sidang pentashihan"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nomor, judul, penerbit, atau tim sidang..."
                className="w-full pl-9 pr-3.5 py-2 text-xs bg-canvas/70 border border-line-strong rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 transition-all text-ink"
              />
            </div>
          </div>
        </div>

        {/* Konten Daftar Tugas */}
        {loading ? (
          <div className="py-16 text-center text-ink-muted">
            <RefreshCw className="w-7 h-7 animate-spin mx-auto mb-2 text-brand-700" />
            <p className="text-xs font-semibold">Memuat daftar tugas sidang pentashihan...</p>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-civic-danger text-xs">
            <AlertCircle className="w-8 h-8 mx-auto mb-2 text-civic-danger" />
            <p className="font-bold">{error}</p>
          </div>
        ) : filteredAssignments.length === 0 ? (
          <div className="py-16 text-center text-ink-muted max-w-sm mx-auto">
            <div className="w-12 h-12 rounded-full bg-surface-subtle text-ink-muted flex items-center justify-center mx-auto mb-2.5">
              <BookOpen className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-ink">
              {activeTab === 'ACTIVE'
                ? 'Tidak ada tugas sidang aktif'
                : 'Belum ada riwayat sidang selesai'}
            </p>
            <p className="text-xs text-ink-muted mt-1">
              {searchQuery
                ? `Tidak ada hasil untuk pencarian "${searchQuery}"`
                : activeTab === 'ACTIVE'
                ? 'Seluruh naskah yang ditugaskan kepada Anda telah selesai ditelaah.'
                : 'Hasil telaah sidang yang Anda selesaikan akan tercatat di sini.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {filteredAssignments.map((assignment) => {
              const reg = assignment.registration;
              const hasReview = assignment.reviews && assignment.reviews.length > 0;
              const review = hasReview ? assignment.reviews[0] : null;
              const juzCoverage = formatJuzCoverage({
                juzItems: assignment.juz_items,
                juzFrom: assignment.juz_from,
                juzTo: assignment.juz_to,
              });
              // Terlambat/Tepat Waktu pentashih dinilai dari tanggal target pilihan distributor (sla_due_at dari backend).
              const slaDueAt = assignment.sla_due_at || assignment.due_at;
              const isOverdue = !hasReview && Boolean(slaDueAt) && new Date(slaDueAt) < new Date();

              return (
                <div
                  key={assignment.id}
                  className="p-5 sm:p-6 hover:bg-canvas/60 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-brand-800 bg-brand-50 px-2 py-0.5 rounded-md border border-brand-100">
                        {reg?.registration_no || 'REG-LPMQ'}
                      </span>
                      <span className="inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded-md bg-surface-subtle text-ink border border-line">
                        {getStageLabel(assignment.stage)} • Iterasi #{assignment.iteration}
                      </span>
                      {assignment.team && (
                        <span className="text-xs text-ink-muted font-medium">
                          {assignment.team.name}
                        </span>
                      )}
                      {juzCoverage && (
                        <span className="max-w-full break-words rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-xs font-semibold leading-snug text-brand-900" title="Cakupan juz penugasan">
                          {juzCoverage}
                        </span>
                      )}
                      {!hasReview && assignment.sla_started_at && assignment.sla_target_minutes ? (
                        <SlaPercentBadge
                          className="rounded-md px-2 py-0.5 font-bold"
                          startAt={assignment.sla_started_at}
                          targetMinutes={assignment.sla_target_minutes}
                          holidays={assignment.sla_holidays}
                          workdays={assignment.sla_workdays}
                        />
                      ) : !hasReview && slaDueAt && (isOverdue ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md bg-civic-dangerSoft text-civic-danger border border-civic-dangerLine">
                          <AlertTriangle className="w-3 h-3" /> Terlambat
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md bg-civic-successSoft text-civic-success border border-civic-successLine">
                          <CheckCircle2 className="w-3 h-3" /> Tepat Waktu
                        </span>
                      ))}
                    </div>

                    <div>
                      <h4 className="text-base font-bold text-ink line-clamp-1">
                        {reg?.title || 'Judul Naskah Master Mushaf'}
                      </h4>
                      <p className="text-xs text-ink-muted flex flex-wrap items-center gap-2 mt-0.5">
                        <span className="font-semibold text-ink">
                          {reg?.publisher?.legal_name || 'Penerbit'}
                        </span>
                        <span>•</span>
                        <span>{layananLabel(reg, 'Layanan Mushaf')}</span>
                      </p>
                    </div>

                    {/* Meta Tenggat & Telaah */}
                    <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted pt-1">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-ink-muted" />
                        <span>
                          Ditugaskan:{' '}
                          {new Date(assignment.created_at).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                      {slaDueAt && (
                        <div
                          className={clsx(
                            'flex items-center gap-1.5 font-medium',
                            isOverdue && !hasReview ? 'text-civic-danger font-bold' : 'text-ink-muted'
                          )}
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>
                            Target selesai:{' '}
                            {new Date(slaDueAt).toLocaleString('id-ID', {
                              timeZone: 'Asia/Jakarta',
                              hour: '2-digit',
                              minute: '2-digit',
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Ringkasan Telaah jika sudah selesai */}
                    {review && (
                      <div className="mt-3 p-3 rounded-xl bg-canvas border border-line text-xs space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-ink">Rekomendasi Anda:</span>
                          {review.result === 'PASSED' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-100 text-brand-800 font-bold border border-brand-100 text-xs">
                              <CheckCircle2 className="w-3 h-3" /> Lolos Tanpa Catatan (Bersih)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-civic-warningSoft text-civic-warning font-bold border border-civic-warningLine text-xs">
                              <AlertTriangle className="w-3 h-3" /> Perlu Perbaikan Naskah
                            </span>
                          )}
                          <span className="text-ink-muted text-xs ml-auto">
                            {new Date(review.completed_at).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            WIB
                          </span>
                        </div>
                        {review.notes && (
                          <p className="text-ink-muted italic line-clamp-2">
                            "{review.notes}"
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Tombol Aksi */}
                  <div className="flex md:flex-col items-center md:items-end justify-end gap-2 shrink-0">
                    {!hasReview ? (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => openReviewModal(assignment)}
                        className="font-bold text-xs bg-brand-700 hover:bg-brand-800 text-white"
                        icon={<BookOpen className="w-4 h-4" />}
                      >
                        Buka Lembar Telaah
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openReviewModal(assignment)}
                        className="text-xs text-ink"
                        icon={<FileText className="w-3.5 h-3.5" />}
                      >
                        Lihat Hasil Telaah
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <nav aria-label="Halaman daftar tugas" className="flex justify-end items-center gap-3 text-xs">
        <Button variant="outline" size="sm" disabled={loading || page === 1} onClick={() => setPage(page - 1)}>Sebelumnya</Button>
        <span>Halaman {page}</span>
        <Button variant="outline" size="sm" disabled={loading || !hasMore} onClick={() => setPage(page + 1)}>Berikutnya</Button>
      </nav>

  </>
);
};
