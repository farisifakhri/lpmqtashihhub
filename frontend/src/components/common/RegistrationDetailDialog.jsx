import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, Clock, AlertCircle, UserCheck, ArrowRight, Send, Users, Layers } from 'lucide-react';
import { registrationApi } from '@/api/registration.api';
import { reminderState, cooldownLabel } from '@/features/distribution/reminder-cooldown';
import { reportApi } from '@/api/report.api';
import { useOptionalAuth } from '@/features/auth/AuthContext';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { AssignVerificationDialog } from '@/features/verification/AssignVerificationDialog';
import { TOKENS } from '@/app/tokens';
import { clsx } from 'clsx';
import { waitingLabel } from './QueueOverview';
import { WorkflowPhaseStatus } from './WorkflowPhaseStatus';
import { DocumentArchive } from './DocumentArchive';
import { formatRegistrationStatus, layananLabel } from '@/lib/glossary';
import { accessRoles } from '@/lib/roles';
import { registrationNoLabel } from '@/lib/registration-number';

export function RegistrationDetailDialog({ id, onClose }) {
  const authContext = useOptionalAuth();
  const currentUser = authContext?.currentUser || null;
  const userRoles = accessRoles(currentUser?.roles || (currentUser?.role ? [currentUser.role] : []), currentUser?.activeRole || currentUser?.role);
  const isHead = userRoles.includes('KEPALA_LPMQ') || currentUser?.role === 'KEPALA_LPMQ';
  const isVerifier = userRoles.includes('VERIFIKATOR') || currentUser?.role === 'VERIFIKATOR';
  const isAdmin = userRoles.includes('ADMIN_INTERNAL') || userRoles.includes('SUPERADMIN') || currentUser?.role === 'ADMIN_INTERNAL' || currentUser?.role === 'SUPERADMIN';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [reminderMessage, setReminderMessage] = useState('');

  const handleRemindPublisher = async () => {
    if (!data?.id) return;
    setReminding(true);
    setReminderMessage('');
    try {
      const res = await registrationApi.remindPublisher(data.id);
      setReminderMessage(res.message || 'Pengingat berhasil dikirim ke penerbit.');
      reloadData();
    } catch (err) {
      setReminderMessage(`Gagal: ${err.message || 'Tidak dapat mengirim pengingat.'}`);
    } finally {
      setReminding(false);
    }
  };
  const closeButton = useRef(null);
  const panel = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;

  const reloadData = () => {
    Promise.all([registrationApi.getDetail(id), reportApi.getRegistrationTimeline(id)])
      .then(([detail, timeline]) => {
        setData({ ...detail.data, status_histories: timeline.data.timeline });
      })
      .catch(err => {
        setError(err.message || 'Detail naskah tidak dapat dimuat.');
      });
  };

  useEffect(() => {
    let active = true;
    const previousFocus = document.activeElement;
    closeButton.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const keydown = event => {
      if (event.key === 'Escape') close.current();
      if (event.key === 'Tab') {
        const controls = panel.current?.querySelectorAll('button, a[href], input, [tabindex="0"]');
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', keydown);
    // Use the permission-aware timeline, not internal notes from the detail payload.
    Promise.all([registrationApi.getDetail(id), reportApi.getRegistrationTimeline(id)])
      .then(([detail, timeline]) => { if (active) setData({ ...detail.data, status_histories: timeline.data.timeline }); })
      .catch(err => { if (active) setError(err.message || 'Detail naskah tidak dapat dimuat.'); });
    return () => { active = false; document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', keydown); previousFocus?.focus(); };
  }, [id]);

  const intake = data?.physical_master_intake || data?.physical_master;
  const isIntakeReceived = intake?.status === 'RECEIVED';

  return <div className="fixed inset-0 z-50 bg-ink/50 p-4 sm:p-6 flex items-center justify-center" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={panel} role="dialog" aria-modal="true" aria-labelledby="registration-detail-title" className="w-full max-w-2xl max-h-[85vh] overflow-auto rounded-2xl bg-white shadow-xl flex flex-col justify-between">
      <div>
        <div className="sticky top-0 bg-white border-b border-line p-5 flex items-center justify-between gap-4 z-10">
          <h2 id="registration-detail-title" className="font-bold text-ink">Detail & perjalanan naskah</h2>
          <button ref={closeButton} onClick={onClose} aria-label="Tutup detail naskah" className="rounded-lg p-2 hover:bg-surface-subtle"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5 sm:p-6 space-y-5">
          {error ? <p role="alert" className="flex gap-2 text-sm text-civic-danger"><AlertCircle className="h-5 w-5 shrink-0" />{error}</p> : !data ? <p role="status" className="text-sm text-ink-muted">Memuat detail naskah…</p> : <>
            <div><p className="font-mono text-xs text-brand-fg">{registrationNoLabel(data)}</p><h3 className="text-xl font-bold text-ink mt-1">{data.title}</h3><p className="text-sm text-ink-muted mt-1">{data.publisher?.legal_name}</p></div>

            {/* Penanggung Jawab Naskah (Internal & Super Admin Context) */}
            {(isAdmin || isHead || isVerifier || userRoles.length > 0) && (
              <div className="rounded-xl bg-surface-subtle/80 border border-line p-3.5 space-y-2.5">
                <div className="flex items-center justify-between border-b border-line/60 pb-2">
                  <h4 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-brand-700" />
                    Penanggung Jawab Operasional (PIC)
                  </h4>
                  {data.core_team?.teamNumber && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-brand-50 text-brand-900 border border-brand-200">
                      Tim Inti #{data.core_team.teamNumber}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-surface border border-line/60 space-y-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted block">
                      Verifikator Berkas
                    </span>
                    <p className="font-bold text-ink truncate flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                      <span className="truncate">
                        {data.assigned_verifier?.name || data.core_team?.verifier?.name || data.verification_assignments?.[0]?.verifier?.name || (
                          <span className="text-ink-muted italic font-normal">Belum ditugaskan</span>
                        )}
                      </span>
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface border border-line/60 space-y-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted block">
                      Distributor Sidang
                    </span>
                    <p className="font-bold text-ink truncate flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-civic-info shrink-0" />
                      <span className="truncate">
                        {data.core_distributor?.name || data.core_team?.distributor?.name || (
                          data.core_team_number ? `Tim Inti #${data.core_team_number}` : (
                            <span className="text-ink-muted italic font-normal">Belum ditetapkan</span>
                          )
                        )}
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            )}

            {(isAdmin || userRoles.includes('DOKUMENTATOR')) && <DocumentArchive registrationId={data.id} />}
            <div className="rounded-xl bg-canvas border border-line p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge registration={data} />
                {data.external_sync_status && (
                  <span
                    className={clsx(
                      'inline-flex items-center rounded-md font-semibold border px-2 py-0.5 text-xs',
                      TOKENS.externalSyncStatus?.[data.external_sync_status]?.bgClass || 'bg-surface-subtle',
                      TOKENS.externalSyncStatus?.[data.external_sync_status]?.textClass || 'text-ink',
                      TOKENS.externalSyncStatus?.[data.external_sync_status]?.borderClass || 'border-line'
                    )}
                    title={data.external_sync_error || TOKENS.externalSyncStatus?.[data.external_sync_status]?.description}
                  >
                    Integrasi: {TOKENS.externalSyncStatus?.[data.external_sync_status]?.label || data.external_sync_status}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-muted">{layananLabel(data)}</p>
              {data.apk_url && (
                <p className="text-xs text-ink-muted flex items-center gap-1.5 pt-1">
                  <span>Tautan Aplikasi:</span>
                  <a
                    href={data.apk_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-brand-fg underline hover:text-brand-800 break-all"
                  >
                    {data.apk_url}
                  </a>
                </p>
              )}
            </div>
            {data.status === 'REVISION_REQUIRED' && (
              <div className="rounded-xl bg-civic-warningSoft border border-civic-warningLine p-4 space-y-2 text-xs">
                <div className="flex items-center gap-2 text-ink font-bold">
                  <Clock className="w-4 h-4 shrink-0 text-civic-warning" />
                  <span>Naskah Sedang Dalam Tahap Perbaikan Penerbit (Di Luar SLA Internal)</span>
                </div>
                <p className="text-ink-muted">
                  Naskah menunggu perbaikan berkas atau naskah dumi dari pemohon. Perhitungan SLA internal LPMQ berada dalam status jeda.
                </p>
                {reminderMessage && (
                  <p className="font-semibold text-ink bg-civic-warningSoft px-2.5 py-1 rounded border border-civic-warningLine">
                    {reminderMessage}
                  </p>
                )}
              </div>
            )}
            <WorkflowPhaseStatus registration={data} />
            <div><h4 className="text-sm font-bold text-ink mb-3">Riwayat proses</h4>
              {data.status_histories?.length ? <ol className="space-y-4 border-l-2 border-brand-100 pl-4">{data.status_histories.map(history => <li key={history.id} className="text-xs space-y-1"><StatusBadge status={history.to_status} /><p className="text-ink-muted">{new Date(history.changed_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB</p>{history.notes && <p className="text-ink break-words">{history.notes}</p>}</li>)}</ol> : <p className="text-xs text-ink-muted">Belum ada perubahan status tercatat.</p>}
            </div>
          </>}
        </div>
      </div>

      {data && (
        <div className="sticky bottom-0 bg-canvas border-t border-line p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 z-10">
          <div className="text-xs text-ink-muted">
            {data.status === 'READY_FOR_VERIFICATION' && isIntakeReceived ? (
              <span className="text-brand-fg font-semibold">Master fisik diterima petugas penerima. Siap ditugaskan Helper Admin.</span>
            ) : data.status === 'READY_FOR_VERIFICATION' ? (
              <span className="text-civic-warning font-semibold">Menunggu intake master fisik A4 di Kantor LPMQ.</span>
            ) : data.status === 'VERIFICATION_ASSIGNED' ? (
              <span className="text-civic-info font-semibold">Verifikator telah ditugaskan (Disposisi terbit).</span>
            ) : (
              <span>Tahap saat ini: <strong className="text-ink">{formatRegistrationStatus(data.status)}</strong></span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data.status === 'READY_FOR_VERIFICATION' && isIntakeReceived && isAdmin && (
              <Button
                variant="primary"
                size="sm"
                className="text-xs font-bold"
                onClick={() => setAssignDialogOpen(true)}
              >
                <UserCheck className="w-3.5 h-3.5 mr-1" />
                Tugaskan Verifikator
              </Button>
            )}
            {data.status === 'READY_FOR_VERIFICATION' && isIntakeReceived && !isAdmin && (
              <Link
                to={`/internal/verifications?tab=NEED_ASSIGNMENT&id=${data.id}`}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs shadow-2xs transition-colors"
              >
                <span>Antrean Penugasan</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
            {data.status === 'READY_FOR_VERIFICATION' && !isIntakeReceived && isAdmin && (
              <Link
                to={`/internal/master-intake?search=${encodeURIComponent(data.registration_no || data.id)}`}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-civic-warning hover:bg-civic-warning text-white font-bold text-xs shadow-2xs transition-colors"
              >
                <span>Penerimaan Fisik Naskah</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
            {['VERIFICATION_ASSIGNED', 'IN_VERIFICATION'].includes(data.status) && (isVerifier || isHead) && (
              <Link
                to={`/internal/verifications?id=${data.id}`}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ink hover:bg-ink text-canvas font-bold text-xs shadow-2xs transition-colors"
              >
                <span>Buka Pemeriksaan</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
            {data.status === 'REVISION_REQUIRED' && isAdmin && (() => {
              const remind = reminderState(data);
              return (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs font-bold border-civic-warningLine text-civic-warning bg-civic-warningSoft hover:bg-civic-warningSoft/80"
                  onClick={handleRemindPublisher}
                  disabled={reminding || remind.msLeft > 0}
                  title={remind.msLeft > 0 ? `Pengingat baru saja dikirim. Bisa dikirim lagi ${cooldownLabel(remind.msLeft)}.` : undefined}
                >
                  <Send className="w-3.5 h-3.5 mr-1" />
                  {reminding
                    ? 'Mengirim Pengingat…'
                    : remind.msLeft > 0
                    ? `Bisa diingatkan ${cooldownLabel(remind.msLeft)}`
                    : 'Kirim Pengingat Penerbit'}
                </Button>
              );
            })()}
            <Button variant="outline" size="sm" className="text-xs" onClick={onClose}>
              Tutup
            </Button>
          </div>
        </div>
      )}

      {assignDialogOpen && data && (
        <AssignVerificationDialog
          isOpen={assignDialogOpen}
          onClose={() => setAssignDialogOpen(false)}
          registration={data}
          onSuccess={() => {
            setAssignDialogOpen(false);
            reloadData();
          }}
          onConflict={() => {
            setAssignDialogOpen(false);
            reloadData();
          }}
        />
      )}
    </section>
  </div>;
}
