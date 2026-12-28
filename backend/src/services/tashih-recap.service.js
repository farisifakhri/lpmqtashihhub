// Rekap pelaporan milik pentashih yang sedang masuk: penugasan sidang serta kegiatan pembinaan/pengawasan yang diikutinya.
import { prisma } from '../config/database.js';
import { getReportDateRange } from './dashboard-report.service.js';
import { attachSlaDueAt } from './sla.service.js';
import { pageOf } from './supervision-shared.js';
import { requireRole } from './workflow-utils.js';

const ROLES = ['PENTASHIH'];
const ACTIVE = ['ASSIGNED', 'IN_PROGRESS', 'OVERDUE'];

/** Ketepatan terhadap batas SLA; null bila belum jatuh tempo atau waktu selesainya tidak tercatat (rekap diwakili tim). */
export function timeliness({ status, due_at: due, completed_at: completed }, now = new Date()) {
  if (!due || status === 'REVOKED') return null;
  if (completed) return new Date(completed) <= new Date(due) ? 'Tepat Waktu' : 'Terlambat';
  return ACTIVE.includes(status) && now > new Date(due) ? 'Terlambat' : null;
}

// shortcut: semua penugasan satu pentashih pada periode dimuat sekaligus agar ringkasan dan tabel selalu sama; pindah ke agregat SQL bila melewati ribuan baris.
async function loadRows(query, user) {
  requireRole(user, ROLES);
  const range = getReportDateRange(query);
  const rows = await prisma.assignment.findMany({
    where: {
      assignee_id: user.id,
      ...(range && { created_at: range }), ...(query.status && { status: query.status }), ...(query.stage && { stage: query.stage }),
      ...(query.search && { OR: [
        { registration: { registration_no: { contains: query.search } } }, { registration: { title: { contains: query.search } } },
        { registration: { publisher: { legal_name: { contains: query.search } } } },
      ] }),
    },
    orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
    select: {
      id: true, stage: true, iteration: true, status: true, created_at: true, due_at: true, due_meta: true,
      team: { select: { name: true } }, juz_items: { orderBy: { juz_number: 'asc' }, select: { juz_number: true, result: true } },
      registration: { select: { registration_no: true, title: true, publisher: { select: { legal_name: true } } } },
      reviews: { orderBy: { completed_at: 'desc' }, take: 1, select: { result: true, completed_at: true, notes: true } },
    },
  });
  return (await attachSlaDueAt(prisma, rows)).map(row => {
    const item = {
      id: row.id, registration_no: row.registration.registration_no, title: row.registration.title, publisher_name: row.registration.publisher.legal_name,
      stage: row.stage, iteration: row.iteration, team_name: row.team?.name || null, juz: row.juz_items.map(juz => juz.juz_number).join(', ') || null,
      // Penugasan yang dibatalkan tidak ditashih, jadi tidak ikut terhitung.
      juz_count: row.status === 'REVOKED' ? 0 : row.juz_items.length, juz_revision_count: row.juz_items.filter(juz => juz.result === 'REVISION_REQUIRED').length,
      assigned_at: row.created_at, due_at: row.sla_due_at, completed_at: row.reviews[0]?.completed_at || null,
      status: row.status, result: row.reviews[0]?.result || null, notes: row.reviews[0]?.notes || null,
    };
    return { ...item, timeliness: timeliness(item) };
  });
}

const slice = (rows, { page, limit }) => pageOf(rows.slice((page - 1) * limit, page * limit), rows.length, { page, limit });

export async function getMyTashihRecap(query, user) {
  const rows = await loadRows(query, user);
  const count = test => rows.filter(test).length;
  return {
    summary: {
      total: rows.length, active: count(row => ACTIVE.includes(row.status)), completed: count(row => row.status === 'COMPLETED'),
      on_time: count(row => row.timeliness === 'Tepat Waktu'), late: count(row => row.timeliness === 'Terlambat'),
      juz: rows.reduce((sum, row) => sum + row.juz_count, 0),
    },
    ...slice(rows, query),
  };
}

export const listMyTashihRows = async (query, user) => slice(await loadRows(query, user), query);

export async function listMyActivityRows(query, user) {
  requireRole(user, ROLES);
  const range = getReportDateRange(query);
  const where = {
    status: { notIn: ['DRAF', 'DIBATALKAN'] }, members: { some: { user_id: user.id } },
    ...(range && { starts_on: { gte: new Date(`${query.from}T00:00:00Z`), lte: new Date(`${query.to}T00:00:00Z`) } }),
  };
  const [total, rows] = await Promise.all([
    prisma.supervisionActivity.count({ where }),
    prisma.supervisionActivity.findMany({
      where, orderBy: [{ starts_on: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.limit, take: query.limit,
      select: { id: true, kind: true, activity_no: true, title: true, status: true, starts_on: true, ends_on: true, members: { where: { user_id: user.id }, select: { role: true } } },
    }),
  ]);
  return pageOf(rows.map(({ members, ...row }) => ({ ...row, role: members[0].role })), total, query);
}
