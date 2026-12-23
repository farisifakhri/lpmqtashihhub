import { statusLabel, roleLabel } from '../utils/user-messages.js';

export function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}

export function requireRole(user, roles) {
  if (!user?.roles?.some(role => roles.includes(role))) {
    fail(403, `Tindakan ini hanya dapat dilakukan oleh ${roles.map(roleLabel).join(' atau ')}. Gunakan akun dengan kewenangan tersebut atau hubungi petugas terkait.`);
  }
}

// Staf tim inti (verifikator/distributor/dokumentator) hanya menangani pengajuan timnya;
// Admin, Kepala LPMQ, dan Super Admin memantau semua. Pengajuan tanpa tim (data lama) tetap terbuka.
export function requireCoreTeamMember(reg, user) {
  if (!reg?.core_team_number) return;
  if (user.roles.some(role => ['ADMIN_INTERNAL', 'SUPERADMIN', 'KEPALA_LPMQ'].includes(role))) return;
  if ([reg.core_verifier_id, reg.core_distributor_id, reg.core_documenter_id].includes(user.id)) return;
  fail(403, 'Pengajuan ini ditangani tim inti lain. Anda hanya dapat menangani pengajuan tim Anda.');
}

// Dokumentator yang menerima notifikasi: dokumentator tim inti; tanpa tim, semua dokumentator aktif.
export async function documenterRecipientIds(tx, reg) {
  if (reg.core_documenter_id) return [reg.core_documenter_id];
  const users = await tx.user.findMany({
    where: { status: 'ACTIVE', roles: { some: { role: { code: 'DOKUMENTATOR' } } } },
    select: { id: true },
  });
  return users.map(u => u.id);
}

export async function registration(tx, id) {
  const reg = await tx.registration.findUnique({ where: { id } });
  if (!reg) fail(404, 'Pengajuan tidak ditemukan.');
  // Serialize every domain mutation against the parent registration.
  await tx.$queryRaw`SELECT id FROM registrations WHERE id = ${id} FOR UPDATE`;
  return tx.registration.findUnique({ where: { id } });
}

export async function audit(tx, user, action, subjectType, subjectId, after, req = null, before = null) {
  await tx.auditLog.create({ data: {
    actor_id: user.id, action, subject_type: subjectType, subject_id: subjectId,
    before_json: before === null ? undefined : JSON.parse(JSON.stringify(before)),
    after_json: JSON.parse(JSON.stringify(after)),
    ip_address: req?.ip || req?.socket?.remoteAddress || null,
    user_agent: req?.headers?.['user-agent'] || null,
  } });
}

export async function move(tx, reg, status, user, notes, req = null) {
  const enteredAt = new Date();
  const result = await tx.registration.updateMany({
    where: { id: reg.id, status: reg.status }, data: { status, stage_entered_at: enteredAt },
  });
  if (result.count !== 1) fail(409, 'Status pengajuan berubah. Muat ulang dan coba kembali.');
  await tx.statusHistory.create({ data: {
    registration_id: reg.id, from_status: reg.status, to_status: status, actor_id: user.id, notes, changed_at: enteredAt,
  } });
  await audit(tx, user, 'STATUS_TRANSITION', 'Registration', reg.id, { from: reg.status, to: status, notes }, req, { status: reg.status });
}

export const RESUBMIT_NOTE_PREFIX = 'Pengajuan perbaikan disubmit penerbit';

// Penerbit sudah menekan "Ajukan ulang perbaikan" dan fisik belum diterima (riwayat terakhir = catatan submit penerbit):
// berkas digital iterasi ini terkunci. Pengembalian fisik oleh Admin menulis catatan lain, jadi kunci terbuka lagi.
export async function revisionResubmitted(db, registrationId) {
  const last = await db.statusHistory?.findFirst?.({ where: { registration_id: registrationId }, orderBy: { changed_at: 'desc' }, select: { to_status: true, notes: true } });
  return last?.to_status === 'REVISION_REQUIRED' && String(last?.notes || '').startsWith(RESUBMIT_NOTE_PREFIX);
}

// Berkas perbaikan hanya sekali kirim per putaran perbaikan: sudah ada berkas sejak naskah terakhir dikembalikan.
export async function revisionFileUploaded(db, registrationId) {
  const since = await db.statusHistory?.findFirst?.({
    where: { registration_id: registrationId, to_status: 'REVISION_REQUIRED' },
    orderBy: { changed_at: 'desc' },
    select: { changed_at: true },
  });
  if (!since?.changed_at || !db.manuscriptFile?.count) return false;
  return (await db.manuscriptFile.count({ where: { registration_id: registrationId, created_at: { gt: since.changed_at } } })) > 0;
}

// Pencabutan STT tidak mengubah status pengajuan, jadi STT terbaru yang dicabut diperiksa dari dokumennya.
export async function rejectRevokedStt(db, registrationId, message) {
  const last = await db.officialDocument.findFirst({
    where: { registration_id: registrationId, document_type: 'SURAT_TANDA_TASHIH' }, orderBy: { version: 'desc' }, select: { status: true },
  });
  if (last?.status === 'REVOKED') fail(409, message);
}

// STT dicabut karena pelanggaran berat, jadi mushafnya tidak boleh diperpanjang (keputusan LPMQ). Perpanjangan sesudahnya
// ikut ditelusuri agar STT perpanjangan yang dicabut tidak dihindari dengan memperpanjang STT pertamanya.
export async function rejectExtensionOfRevokedStt(db, previousRegistrationId) {
  for (let ids = [previousRegistrationId].filter(Boolean); ids.length;) {
    const revoked = await db.officialDocument.findFirst({
      where: { registration_id: { in: ids }, document_type: 'SURAT_TANDA_TASHIH', status: 'REVOKED' }, select: { document_no: true },
    });
    if (revoked) fail(409, `Perpanjangan ditolak karena STT mushaf ini (${revoked.document_no}) sudah dicabut oleh LPMQ.`);
    ids = (await db.registration.findMany({ where: { previous_registration_id: { in: ids } }, select: { id: true } })).map(r => r.id);
  }
}

export function requireStatus(reg, statuses) {
  if (!statuses.includes(reg.status)) fail(409, `Pengajuan saat ini berstatus "${statusLabel(reg.status)}". Tindakan ini tersedia pada status "${statuses.map(statusLabel).join('" atau "')}". Muat ulang detail pengajuan untuk melihat langkah berikutnya.`);
}

export function requireOwner(reg, user) {
  // SUPERADMIN has access across all tenants
  if (user?.roles?.includes('SUPERADMIN')) return;

  // ADMIN_INTERNAL internal cannot touch publisher submissions
  if (!user?.roles?.includes('PENERBIT')) {
    fail(403, 'Tindakan ini khusus untuk akun Penerbit.');
  }

  if (!user.publisherId || reg.publisher_id !== user.publisherId) {
    fail(403, 'Pengajuan bukan milik penerbit Anda.');
  }
}

export async function resolveTashihRound(tx, reg) {
  const lastRevLetter = await tx.officialDocument?.findFirst({
    where: { registration_id: reg.id, document_type: 'REVISION_RETURN_LETTER' },
    orderBy: { created_at: 'desc' },
  });

  const isTashihRevision = !!lastRevLetter;
  const roundNumber = lastRevLetter
    ? (lastRevLetter.content_snapshot?.revision_round || lastRevLetter.version || 1)
    : 1;
  const revisionKind = lastRevLetter?.content_snapshot?.revision_kind === 'NASKAH_DUMI'
    ? 'DUMMY'
    : 'CORRECTION';

  let hasAssignmentsForRound = false;
  if (lastRevLetter && tx.assignment?.findFirst) {
    const existing = await tx.assignment.findFirst({
      where: {
        registration_id: reg.id,
        created_at: { gt: lastRevLetter.created_at },
      },
      select: { id: true },
    });
    hasAssignmentsForRound = !!existing;
  }

  return {
    lastRevLetter,
    isTashihRevision,
    roundNumber,
    revisionKind,
    hasAssignmentsForRound,
  };
}

// Temuan sidang untuk surat hasil sidang ke penerbit: juz yang perlu perbaikan beserta catatannya.
// Catatan umum pentashih tidak dimuat. Nama pentashih sengaja tidak dicantumkan (kerahasiaan internal).
export function sidangFindings(assignments = []) {
  const byJuz = new Map();
  for (const a of assignments) {
    if (a.status === 'REVOKED') continue;
    for (const j of a.juz_items || []) {
      if (j.result !== 'REVISION_REQUIRED') continue;
      const notes = byJuz.get(j.juz_number) || [];
      const note = (j.notes || '').trim();
      if (note && !notes.includes(note)) notes.push(note);
      byJuz.set(j.juz_number, notes);
    }
  }
  const juzLines = [...byJuz.entries()].sort(([a], [b]) => a - b)
    .map(([juz, notes]) => `Juz ${juz}: ${notes.length ? notes.join('; ') : 'perlu perbaikan'}`);
  return juzLines;
}
