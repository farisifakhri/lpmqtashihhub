// Bagian yang dipakai bersama oleh kegiatan pembinaan/pengawasan dan temuan.
import { fail } from './workflow-utils.js';

export const VIEW_ROLES = ['PENTASHIH', 'KEPALA_LPMQ', 'ADMIN_INTERNAL', 'SUPERADMIN'];
export const userBrief = { select: { id: true, name: true } };
export const fileInclude = {
  orderBy: { created_at: 'asc' },
  select: { id: true, file_id: true, created_at: true, file: { select: { file_name: true, mime_type: true, file_size: true } } },
};

const jakartaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' });
/** Tanggal WIB "YYYY-MM-DD"; kolom @db.Date memakai tengah malam UTC. */
export const todayWib = (now = new Date()) => jakartaDay.format(now);
export const toDate = value => new Date(`${value}T00:00:00.000Z`);
export const dayOf = value => (value ? new Date(value).toISOString().slice(0, 10) : null);

export async function notify(tx, userIds, type, title, link, message) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length) {
    await tx.notification.createMany({
      data: ids.map(user_id => ({ user_id, type, title: title.slice(0, 191), payload: { link, notes: message } })),
    });
  }
}

export async function headIds(tx) {
  const heads = await tx.user.findMany({
    where: { status: 'ACTIVE', roles: { some: { role: { code: 'KEPALA_LPMQ' } } } }, select: { id: true },
  });
  return heads.map(user => user.id);
}

/** Pastikan semua berkas milik pengguna yang melampirkan (mencegah melampirkan berkas orang lain lewat ID). */
export async function ownedFileIds(tx, fileIds, user) {
  const ids = [...new Set(fileIds || [])];
  if (ids.length && await tx.storedFile.count({ where: { id: { in: ids }, owner_id: user.id } }) !== ids.length) {
    fail(403, 'Sebagian berkas tidak tersedia untuk akun Anda. Unggah ulang berkas memakai akun yang sedang masuk.');
  }
  return ids;
}

export const pageOf = (items, total, { page, limit }) => ({
  items, pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
});

export async function timeline(db, subjectType, subjectId) {
  const logs = await db.auditLog.findMany({
    where: { subject_type: subjectType, subject_id: subjectId },
    orderBy: { created_at: 'asc' },
    select: { id: true, action: true, before_json: true, after_json: true, created_at: true, actor: userBrief },
  });
  return logs.map(({ before_json: before, after_json: after, actor, ...log }) => ({
    ...log, actor_name: actor?.name || 'Sistem', from: before?.status || null, to: after?.status || null, note: after?.note || null,
  }));
}
