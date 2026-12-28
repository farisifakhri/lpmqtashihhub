// Kegiatan pembinaan pentashihan & pengawasan mushaf: rencana, persetujuan, pelaksanaan, laporan.
import { prisma } from '../config/database.js';
import { kepalaSigner } from '../utils/officials.js';
import { forbidPemaraf } from '../utils/pemaraf.js';
import { getNextDocumentNumber } from './document-number.service.js';
import { linkCoaching } from './supervision-finding.service.js';
import { period, renderAssignmentLetter, renderActivityReport } from './supervision-letter.service.js';
import {
  VIEW_ROLES, dayOf, fileInclude, headIds, notify, ownedFileIds, pageOf, timeline, toDate, todayWib, userBrief,
} from './supervision-shared.js';
import { audit, fail, requireRole } from './workflow-utils.js';

const SUBJECT = 'SupervisionActivity';
const EDITABLE = ['DRAF', 'DIKEMBALIKAN'];
const RUNNING = ['BERLANGSUNG', 'MENUNGGU_LAPORAN'];
const KIND_LABEL = { PEMBINAAN: 'pembinaan', PENGAWASAN: 'pengawasan' };

export const ACTIVITY_ACTIONS = {
  ajukan: { from: EDITABLE, to: 'DIAJUKAN', actor: 'PEMBUAT' },
  setujui: { from: ['DIAJUKAN'], to: 'DISETUJUI', actor: 'PIMPINAN' },
  kembalikan: { from: ['DIAJUKAN'], to: 'DIKEMBALIKAN', actor: 'PIMPINAN', note: true },
  mulai: { from: ['DISETUJUI'], to: 'BERLANGSUNG', actor: 'KETUA' },
  akhiri: { from: ['BERLANGSUNG'], to: 'MENUNGGU_LAPORAN', actor: 'KETUA' },
  sahkan: { from: ['MENUNGGU_LAPORAN'], to: 'SELESAI', actor: 'PIMPINAN' },
  batalkan: { from: [...EDITABLE, 'DIAJUKAN', 'DISETUJUI'], to: 'DIBATALKAN', actor: 'PEMBUAT_PIMPINAN', note: true },
};

const link = activity => `/internal/${KIND_LABEL[activity.kind]}/${activity.id}`;
const isMember = (activity, user) => activity.members.some(member => member.user_id === user.id);
const isLead = (activity, user) => activity.members.some(member => member.user_id === user.id && member.role === 'KETUA');
const isHead = user => user.roles.includes('KEPALA_LPMQ') && !user.isPemaraf;
const isStaff = user => user.roles.includes('PENTASHIH') || isHead(user);
const canPlan = (activity, user) => isStaff(user) && (activity.created_by_id === user.id || isLead(activity, user));
const participantUser = item => item.publisher?.user_id || item.user_id;

export function canRunAction(name, activity, user) {
  const rule = ACTIVITY_ACTIONS[name];
  if (!rule?.from.includes(activity.status)) return false;
  const creator = isStaff(user) && activity.created_by_id === user.id;
  if (rule.actor === 'PEMBUAT') return creator;
  if (rule.actor === 'KETUA') return isStaff(user) && isLead(activity, user);
  if (rule.actor === 'PEMBUAT_PIMPINAN') return creator || isHead(user);
  // Pembuat tidak menyetujui rencananya sendiri.
  return isHead(user) && !(name === 'setujui' && activity.created_by_id === user.id);
}

const detailInclude = {
  created_by: userBrief,
  approved_by: userBrief,
  ratified_by: userBrief,
  instrument: { include: { items: { orderBy: { position: 'asc' } } } },
  members: { orderBy: { role: 'desc' }, include: { user: { select: { id: true, name: true, nip: true } } } },
  participants: { orderBy: { created_at: 'asc' }, include: { publisher: { select: { id: true, legal_name: true, user_id: true } }, user: userBrief } },
  materials: { include: { material: { select: { id: true, title: true, version: true, file_id: true, status: true } } } },
  files: fileInclude,
  inspections: {
    orderBy: { inspected_at: 'asc' },
    include: {
      mushaf: { select: { id: true, title: true, publisher_id: true, publisher_name: true, stt_number: true, stt_document_id: true, print_year: true } },
      inspector: userBrief,
      files: fileInclude,
      answers: { include: { item: { select: { question: true, position: true } } } },
      findings: { orderBy: { created_at: 'asc' }, select: { id: true, finding_no: true, error_type: true, severity: true, status: true, surah: true, ayah: true, page: true, description: true } },
    },
  },
  findings: { include: { finding: { select: { id: true, finding_no: true, status: true, severity: true, error_type: true } } } },
};

const load = async (db, id) => {
  const activity = await db.supervisionActivity.findUnique({ where: { id }, include: detailInclude });
  if (!activity) fail(404, 'Kegiatan tidak ditemukan.');
  return activity;
};

// Kunci baris kegiatan agar pemeriksaan syarat dan perubahan status tidak balapan.
export const withActivity = (id, fn) => prisma.$transaction(async tx => {
  await tx.$queryRaw`SELECT id FROM supervision_activities WHERE id = ${id} FOR UPDATE`;
  return fn(tx, await load(tx, id));
});

function requireMember(activity, user) {
  requireRole(user, ['PENTASHIH', 'KEPALA_LPMQ']);
  if (!isMember(activity, user)) fail(403, 'Hanya ketua atau anggota tim kegiatan ini yang dapat mengisi data pelaksanaan.');
}
function requireStatus(activity, statuses, message) {
  if (!statuses.includes(activity.status)) fail(409, message);
}

// ---------------------------------------------------------------------------
// Daftar & detail
// ---------------------------------------------------------------------------
export async function listActivities(query, user) {
  requireRole(user, VIEW_ROLES);
  const { kind, status, type, province, scale, search, from, to, mine } = query;
  const and = [];
  if (mine) and.push({ OR: [{ created_by_id: user.id }, { members: { some: { user_id: user.id } } }] });
  if (from) and.push({ ends_on: { gte: toDate(from) } });
  if (to) and.push({ starts_on: { lte: toDate(to) } });
  if (search) {
    and.push({ OR: [
      { title: { contains: search } }, { activity_no: { contains: search } },
      { participants: { some: { name: { contains: search } } } }, { members: { some: { user: { name: { contains: search } } } } },
    ] });
  }
  const where = {
    kind, ...(status && { status }), ...(province && { province }), ...(scale && { scale }),
    ...(type && (kind === 'PEMBINAAN' ? { coaching_type: type } : { object_type: type })),
    AND: and,
  };
  const [total, rows] = await Promise.all([
    prisma.supervisionActivity.count({ where }),
    prisma.supervisionActivity.findMany({
      where, orderBy: [{ starts_on: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.limit, take: query.limit,
      select: {
        id: true, activity_no: true, title: true, status: true, scale: true, province: true, location: true, starts_on: true, ends_on: true,
        coaching_type: true, object_type: true,
        members: { where: { role: 'KETUA' }, select: { user: userBrief } },
        _count: { select: { participants: true, inspections: true } },
      },
    }),
  ]);
  return pageOf(rows.map(({ members, _count, ...row }) => ({
    ...row, lead_name: members[0]?.user.name || null, participant_count: _count.participants, inspection_count: _count.inspections,
  })), total, query);
}

const ATTENDANCE_LABEL = { DIUNDANG: 'Belum konfirmasi', KONFIRMASI: 'Konfirmasi hadir', BERHALANGAN: 'Berhalangan', HADIR: 'Hadir', TIDAK_HADIR: 'Tidak hadir' };

/** Draf laporan otomatis dari data pelaksanaan; tim menyunting dan melengkapi rekomendasi. */
export function draftReport(activity) {
  const when = period({ starts_on: dayOf(activity.starts_on), ends_on: dayOf(activity.ends_on) });
  if (activity.kind === 'PEMBINAAN') {
    const present = activity.participants.filter(item => item.attendance === 'HADIR');
    const scored = present.filter(item => item.pre_score !== null && item.post_score !== null);
    const mean = key => (scored.reduce((sum, item) => sum + item[key], 0) / scored.length).toFixed(1);
    return [
      `Kegiatan "${activity.title}" dilaksanakan pada ${when} dan dihadiri ${present.length} dari ${activity.participants.length} peserta.`,
      activity.materials.length ? `Materi yang disampaikan: ${activity.materials.map(({ material }) => material.title).join(', ')}.` : '',
      scored.length ? `Rata-rata nilai tes awal ${mean('pre_score')} dan tes akhir ${mean('post_score')} dari ${scored.length} peserta.` : '',
    ].filter(Boolean).join('\n');
  }
  const findings = activity.inspections.flatMap(item => item.findings);
  const count = severity => findings.filter(item => item.severity === severity).length;
  return `Pengawasan "${activity.title}" dilaksanakan pada ${when} dengan ${activity.inspections.length} pemeriksaan mushaf. `
    + `Ditemukan ${findings.length} temuan: ${count('KRITIS')} kritis, ${count('MAYOR')} mayor, dan ${count('MINOR')} minor.`;
}

const reportComplete = activity => Boolean(activity.report_summary && activity.recommendation && activity.files.length);

async function present(db, activity, user) {
  const { letter_snapshot: _letter, report_snapshot: _report, ...rest } = activity;
  const mine = activity.participants.find(item => item.user_id === user.id);
  return {
    ...rest,
    materials: activity.materials.map(({ material }) => material),
    findings: activity.findings.map(({ finding }) => finding),
    report_draft: draftReport(activity),
    report_complete: reportComplete(activity),
    timeline: await timeline(db, SUBJECT, activity.id),
    allowed_actions: Object.keys(ACTIVITY_ACTIONS).filter(name => canRunAction(name, activity, user)),
    permissions: {
      edit_plan: canPlan(activity, user) && EDITABLE.includes(activity.status),
      edit_participants: canPlan(activity, user) && [...EDITABLE, 'DISETUJUI', 'BERLANGSUNG'].includes(activity.status),
      record: isStaff(user) && isMember(activity, user) && activity.status === 'BERLANGSUNG',
      report: isStaff(user) && isMember(activity, user) && RUNNING.includes(activity.status),
      confirm: Boolean(mine) && activity.status === 'DISETUJUI',
      feedback: mine?.attendance === 'HADIR',
    },
  };
}

export async function getActivity(id, user) {
  requireRole(user, VIEW_ROLES);
  return present(prisma, await load(prisma, id), user);
}

/** Pilihan formulir: hanya pentashih aktif, instrumen & materi yang berlaku. */
export async function activityOptions(user) {
  requireRole(user, VIEW_ROLES);
  const [pentashih, publishers, instruments, materials] = await Promise.all([
    prisma.user.findMany({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'PENTASHIH' } } } }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.publisher.findMany({ where: { verification_status: 'VERIFIED' }, orderBy: { legal_name: 'asc' }, select: { id: true, legal_name: true } }),
    prisma.inspectionInstrument.findMany({ where: { status: 'BERLAKU' }, orderBy: { name: 'asc' }, select: { id: true, name: true, version: true } }),
    prisma.coachingMaterial.findMany({ where: { status: 'BERLAKU' }, orderBy: { title: 'asc' }, select: { id: true, title: true, version: true, valid_from: true, valid_until: true } }),
  ]);
  return { pentashih, publishers, instruments, materials };
}

// ---------------------------------------------------------------------------
// Rencana
// ---------------------------------------------------------------------------
async function planData(tx, data, kind) {
  const ids = data.members.map(member => member.user_id);
  const eligible = await tx.user.count({ where: { id: { in: ids }, status: 'ACTIVE', roles: { some: { role: { code: 'PENTASHIH' } } } } });
  if (eligible !== ids.length) fail(422, 'Anggota tim harus akun pentashih yang masih aktif.');
  if (kind === 'PENGAWASAN' && data.instrument_id) {
    const instrument = await tx.inspectionInstrument.findUnique({ where: { id: data.instrument_id }, select: { status: true } });
    if (instrument?.status !== 'BERLAKU') fail(422, 'Instrumen yang dipilih tidak sedang berlaku.');
  }
  const { title, scale, province, location, objective } = data;
  return {
    title, scale, province: province || null, location: location || null, objective: objective || null,
    starts_on: toDate(data.starts_on), ends_on: toDate(data.ends_on),
    ...(kind === 'PEMBINAAN'
      ? { coaching_type: data.coaching_type, method: data.method }
      : { object_type: data.object_type, instrument_id: data.instrument_id || null }),
  };
}

async function resolveVerifiedPublishers(tx, publisherIds) {
  const uniqueIds = [...new Set((publisherIds || []).filter(Boolean))];
  if (!uniqueIds.length) return [];
  const publishers = await tx.publisher.findMany({
    where: { id: { in: uniqueIds }, verification_status: 'VERIFIED' },
    select: { id: true, legal_name: true },
  });
  if (publishers.length !== uniqueIds.length) {
    fail(400, 'Sebagian penerbit sasaran tidak ditemukan atau belum berstatus terverifikasi.');
  }
  return publishers;
}

export async function createActivity({ finding_id: findingId, target_publisher_ids: targetPublisherIds, ...data }, user, req) {
  if (!isStaff(user)) fail(403, 'Kegiatan hanya dapat dibuat oleh pentashih atau Kepala LPMQ.');
  if (data.kind !== 'PEMBINAAN' && targetPublisherIds?.length) {
    fail(422, 'Sasaran penerbit hanya berlaku untuk kegiatan pembinaan.');
  }
  const id = await prisma.$transaction(async tx => {
    const verifiedPublishers = data.kind === 'PEMBINAAN' && targetPublisherIds?.length
      ? await resolveVerifiedPublishers(tx, targetPublisherIds)
      : [];
    const activity = await tx.supervisionActivity.create({ data: {
      ...await planData(tx, data, data.kind),
      kind: data.kind,
      activity_no: await getNextDocumentNumber(tx, `KEGIATAN_${data.kind}`),
      created_by_id: user.id,
      members: { create: data.members },
      ...(verifiedPublishers.length && {
        participants: { create: verifiedPublishers.map(item => ({ publisher_id: item.id, name: item.legal_name })) },
      }),
    } });
    await audit(tx, user, 'SUPERVISION_CREATED', SUBJECT, activity.id, {
      status: 'DRAF',
      title: activity.title,
      ...(targetPublisherIds !== undefined && { target_publisher_ids: verifiedPublishers.map(item => item.id) }),
    }, req);
    if (findingId) await linkCoaching(tx, findingId, activity, user, req);
    return activity.id;
  });
  return getActivity(id, user);
}

export async function updateActivity(id, { target_publisher_ids: targetPublisherIds, ...data }, user, req) {
  await withActivity(id, async (tx, activity) => {
    if (!canPlan(activity, user)) fail(403, 'Rencana hanya dapat diubah oleh pembuat atau ketua tim.');
    requireStatus(activity, EDITABLE, 'Rencana hanya dapat diubah saat berstatus Draf atau Dikembalikan.');
    if (activity.kind !== 'PEMBINAAN' && targetPublisherIds?.length) {
      fail(422, 'Sasaran penerbit hanya berlaku untuk kegiatan pembinaan.');
    }
    const verifiedPublishers = activity.kind === 'PEMBINAAN' && targetPublisherIds !== undefined
      ? await resolveVerifiedPublishers(tx, targetPublisherIds)
      : null;
    await tx.supervisionMember.deleteMany({ where: { activity_id: id } });
    await tx.supervisionActivity.update({ where: { id }, data: { ...await planData(tx, data, activity.kind), members: { create: data.members } } });
    if (verifiedPublishers !== null) {
      const desiredIds = new Set(verifiedPublishers.map(item => item.id));
      const existingPublisherIds = new Set(activity.participants.map(item => item.publisher_id).filter(Boolean));
      const removedIds = activity.participants
        .filter(item => item.publisher_id && !desiredIds.has(item.publisher_id))
        .map(item => item.id);
      if (removedIds.length) {
        await tx.supervisionParticipant.deleteMany({ where: { id: { in: removedIds }, activity_id: id } });
      }
      const addedRows = verifiedPublishers
        .filter(item => !existingPublisherIds.has(item.id))
        .map(item => ({ activity_id: id, publisher_id: item.id, name: item.legal_name }));
      if (addedRows.length) {
        await tx.supervisionParticipant.createMany({ data: addedRows, skipDuplicates: true });
      }
    }
    await audit(tx, user, 'SUPERVISION_UPDATED', SUBJECT, id, {
      title: data.title,
      members: data.members,
      ...(verifiedPublishers !== null && { target_publisher_ids: verifiedPublishers.map(item => item.id) }),
    }, req);
  });
  return getActivity(id, user);
}

// ---------------------------------------------------------------------------
// Peserta, kehadiran, evaluasi
// ---------------------------------------------------------------------------
const tellParticipants = (tx, activity, participants, type, title, message) => {
  const send = (items, target) => notify(tx, items.map(participantUser), type, `${title}: ${activity.title}`, target, message);
  return Promise.all([send(participants.filter(item => item.publisher), '/publisher/pembinaan'), send(participants.filter(item => !item.publisher), link(activity))]);
};
const invite = (tx, activity, participants) => tellParticipants(tx, activity, participants, 'COACHING_INVITATION',
  'Undangan pembinaan', 'Anda diundang mengikuti kegiatan pembinaan. Mohon konfirmasi kehadiran.');

export async function addParticipants(id, { publisher_ids: publisherIds, user_ids: userIds }, user, req) {
  await withActivity(id, async (tx, activity) => {
    if (activity.kind !== 'PEMBINAAN') fail(422, 'Peserta hanya untuk kegiatan pembinaan.');
    if (!canPlan(activity, user)) fail(403, 'Peserta hanya dapat diatur oleh pembuat atau ketua tim.');
    requireStatus(activity, [...EDITABLE, 'DISETUJUI', 'BERLANGSUNG'], 'Peserta tidak dapat ditambah pada tahap ini.');
    const [publishers, users] = await Promise.all([
      tx.publisher.findMany({ where: { id: { in: publisherIds } }, select: { id: true, legal_name: true } }),
      tx.user.findMany({ where: { id: { in: userIds }, status: 'ACTIVE' }, select: { id: true, name: true } }),
    ]);
    const rows = [
      ...publishers.map(item => ({ activity_id: id, publisher_id: item.id, name: item.legal_name })),
      ...users.map(item => ({ activity_id: id, user_id: item.id, name: item.name })),
    ];
    if (!rows.length) fail(422, 'Pilih minimal satu peserta.');
    await tx.supervisionParticipant.createMany({ data: rows, skipDuplicates: true });
    if (['DISETUJUI', 'BERLANGSUNG'].includes(activity.status)) {
      const known = new Set(activity.participants.map(item => item.id));
      await invite(tx, activity, (await load(tx, id)).participants.filter(item => !known.has(item.id)));
    }
    await audit(tx, user, 'SUPERVISION_PARTICIPANTS_ADDED', SUBJECT, id, { names: rows.map(row => row.name) }, req);
  });
  return getActivity(id, user);
}

export async function removeParticipant(id, participantId, user, req) {
  await withActivity(id, async (tx, activity) => {
    if (!canPlan(activity, user)) fail(403, 'Peserta hanya dapat diatur oleh pembuat atau ketua tim.');
    requireStatus(activity, EDITABLE, 'Peserta hanya dapat dihapus sebelum rencana diajukan.');
    const participant = activity.participants.find(item => item.id === participantId);
    if (!participant) fail(404, 'Peserta tidak ditemukan.');
    await tx.supervisionParticipant.delete({ where: { id: participantId } });
    await audit(tx, user, 'SUPERVISION_PARTICIPANT_REMOVED', SUBJECT, id, { name: participant.name }, req);
  });
  return getActivity(id, user);
}

export async function recordAttendance(id, { items }, user, req) {
  await withActivity(id, async (tx, activity) => {
    requireMember(activity, user);
    requireStatus(activity, ['BERLANGSUNG'], 'Kehadiran dan nilai hanya dapat diisi saat kegiatan berlangsung.');
    const known = new Set(activity.participants.map(item => item.id));
    if (items.some(item => !known.has(item.id))) fail(404, 'Peserta tidak ditemukan pada kegiatan ini.');
    for (const { id: participantId, ...data } of items) await tx.supervisionParticipant.update({ where: { id: participantId }, data });
    await audit(tx, user, 'SUPERVISION_ATTENDANCE_RECORDED', SUBJECT, id, { items }, req);
  });
  return getActivity(id, user);
}

const myParticipation = user => ({ OR: [{ user_id: user.id }, ...(user.publisherId ? [{ publisher_id: user.publisherId }] : [])] });

/** Undangan pembinaan milik penerbit/peserta yang masuk; hanya data yang perlu diketahui peserta. */
export async function listMyInvitations(query, user) {
  const where = { ...myParticipation(user), activity: { status: { in: ['DISETUJUI', 'BERLANGSUNG', 'MENUNGGU_LAPORAN', 'SELESAI'] } } };
  const [total, rows] = await Promise.all([
    prisma.supervisionParticipant.count({ where }),
    prisma.supervisionParticipant.findMany({
      where, orderBy: [{ activity: { starts_on: 'desc' } }, { id: 'asc' }], skip: (query.page - 1) * query.limit, take: query.limit,
      select: {
        id: true, attendance: true, pre_score: true, post_score: true, feedback: true,
        activity: { select: {
          id: true, activity_no: true, title: true, status: true, coaching_type: true, method: true, objective: true, location: true, province: true, starts_on: true, ends_on: true,
          materials: { select: { material: { select: { id: true, title: true, version: true, file_id: true } } } },
        } },
      },
    }),
  ]);
  return pageOf(rows.map(row => ({ ...row, activity: { ...row.activity, materials: row.activity.materials.map(({ material }) => material) } })), total, query);
}

export async function respondInvitation(id, data, user, req) {
  await withActivity(id, async (tx, activity) => {
    const mine = await tx.supervisionParticipant.findFirst({ where: { activity_id: id, ...myParticipation(user) } });
    if (!mine) fail(404, 'Undangan tidak ditemukan.');
    if (data.feedback !== undefined) {
      if (mine.attendance !== 'HADIR') fail(409, 'Umpan balik dapat diisi setelah kehadiran Anda dicatat.');
      await tx.supervisionParticipant.update({ where: { id: mine.id }, data: { feedback: data.feedback } });
    } else {
      requireStatus(activity, ['DISETUJUI'], 'Konfirmasi hanya dapat diubah sebelum kegiatan dimulai.');
      await tx.supervisionParticipant.update({ where: { id: mine.id }, data: { attendance: data.hadir ? 'KONFIRMASI' : 'BERHALANGAN', confirmed_at: new Date() } });
    }
    await audit(tx, user, 'SUPERVISION_INVITATION_ANSWERED', SUBJECT, id, { participant_id: mine.id, ...data }, req);
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Materi, dokumentasi, laporan
// ---------------------------------------------------------------------------
export async function setMaterials(id, { material_ids: materialIds }, user, req) {
  await withActivity(id, async (tx, activity) => {
    if (!canPlan(activity, user)) fail(403, 'Materi hanya dapat diatur oleh pembuat atau ketua tim.');
    requireStatus(activity, [...EDITABLE, 'DISETUJUI', 'BERLANGSUNG'], 'Materi tidak dapat diubah pada tahap ini.');
    // Materi yang sudah terpasang boleh tetap ada walau kemudian ditarik; yang baru harus berlaku pada tanggal kegiatan.
    const attached = new Set(activity.materials.map(item => item.material_id));
    const added = materialIds.filter(materialId => !attached.has(materialId));
    const valid = await tx.coachingMaterial.count({ where: {
      id: { in: added }, status: 'BERLAKU', valid_from: { lte: activity.ends_on }, OR: [{ valid_until: null }, { valid_until: { gte: activity.starts_on } }],
    } });
    if (valid !== added.length) fail(422, 'Hanya materi yang berlaku pada tanggal kegiatan yang dapat dipakai.');
    await tx.supervisionMaterial.deleteMany({ where: { activity_id: id, material_id: { notIn: materialIds } } });
    await tx.supervisionMaterial.createMany({ data: added.map(material_id => ({ activity_id: id, material_id })) });
    await audit(tx, user, 'SUPERVISION_MATERIALS_SET', SUBJECT, id, { material_ids: materialIds }, req);
  });
  return getActivity(id, user);
}

export async function addDocumentation(id, { file_ids: fileIds }, user, req) {
  await withActivity(id, async (tx, activity) => {
    requireMember(activity, user);
    requireStatus(activity, RUNNING, 'Dokumentasi hanya dapat diunggah saat kegiatan berlangsung atau menunggu laporan.');
    const ids = await ownedFileIds(tx, fileIds, user);
    await tx.supervisionFile.createMany({ data: ids.map(file_id => ({ file_id, activity_id: id })) });
    await audit(tx, user, 'SUPERVISION_DOCUMENTATION_ADDED', SUBJECT, id, { file_ids: ids }, req);
  });
  return getActivity(id, user);
}

export async function removeDocumentation(id, documentId, user, req) {
  await withActivity(id, async (tx, activity) => {
    requireMember(activity, user);
    requireStatus(activity, RUNNING, 'Dokumentasi laporan yang sudah disahkan tidak dapat dihapus.');
    const { count } = await tx.supervisionFile.deleteMany({ where: { id: documentId, activity_id: id } });
    if (!count) fail(404, 'Dokumentasi tidak ditemukan.');
    await audit(tx, user, 'SUPERVISION_DOCUMENTATION_REMOVED', SUBJECT, id, { document_id: documentId }, req);
  });
  return getActivity(id, user);
}

export async function saveReport(id, data, user, req) {
  await withActivity(id, async (tx, activity) => {
    requireMember(activity, user);
    requireStatus(activity, RUNNING, 'Laporan hanya dapat diisi saat kegiatan berlangsung atau menunggu laporan.');
    await tx.supervisionActivity.update({ where: { id }, data });
    await audit(tx, user, 'SUPERVISION_REPORT_SAVED', SUBJECT, id, data, req);
    if (activity.status === 'MENUNGGU_LAPORAN' && !reportComplete(activity) && reportComplete({ ...activity, ...data })) {
      await notify(tx, await headIds(tx), 'SUPERVISION_REPORT_READY', `Laporan menunggu pengesahan: ${activity.title}`, link(activity), activity.activity_no);
    }
  });
  return getActivity(id, user);
}

// ---------------------------------------------------------------------------
// Perpindahan status
// ---------------------------------------------------------------------------
const person = ({ name, nip }) => ({ name, nip: nip || null });

const letterSnapshot = (activity, approver) => ({
  letter_no: activity.assignment_letter_no, activity_no: activity.activity_no, title: activity.title, object_type: activity.object_type,
  location: activity.location, province: activity.province, starts_on: dayOf(activity.starts_on), ends_on: dayOf(activity.ends_on),
  members: activity.members.map(member => ({ ...person(member.user), role: member.role })),
  approver: approver && kepalaSigner(approver), approved_on: activity.approved_at && todayWib(activity.approved_at),
});

const reportSnapshot = activity => ({
  kind: activity.kind, activity_no: activity.activity_no, letter_no: activity.assignment_letter_no, title: activity.title, scale: activity.scale,
  coaching_type: activity.coaching_type, method: activity.method, object_type: activity.object_type, objective: activity.objective,
  location: activity.location, province: activity.province, starts_on: dayOf(activity.starts_on), ends_on: dayOf(activity.ends_on),
  members: activity.members.map(member => ({ ...person(member.user), role: member.role })),
  participants: activity.participants.map(item => ({ name: item.name, attendance: ATTENDANCE_LABEL[item.attendance], pre_score: item.pre_score, post_score: item.post_score })),
  materials: activity.materials.map(({ material }) => `${material.title} (versi ${material.version})`),
  inspections: activity.inspections.map(item => ({
    date: todayWib(item.inspected_at), mushaf: item.mushaf.title, publisher: item.mushaf.publisher_name, stt_number: item.mushaf.stt_number, place: item.place,
    findings: item.findings.map(({ finding_no, severity, error_type }) => ({ finding_no, severity, error_type })),
  })),
  documentation_count: activity.files.length, summary: activity.report_summary || draftReport(activity), recommendation: activity.recommendation,
  ratifier: null, ratified_on: null,
});

/** Syarat isi tiap aksi; hak pelaku dan status asal sudah diperiksa sebelumnya. */
export function assertActionReady(name, activity, today = todayWib()) {
  if (name === 'ajukan') {
    if (!activity.members.some(member => member.role === 'KETUA')) fail(422, 'Tentukan ketua tim di form Ubah Rencana sebelum mengajukan.');
    if (activity.kind === 'PEMBINAAN' && !activity.participants.length) fail(422, 'Pilih minimal satu sasaran (peserta pembinaan) di form Ubah Rencana atau tab Peserta sebelum mengajukan.');
    if (activity.kind === 'PENGAWASAN' && !(activity.location && activity.instrument_id)) fail(422, 'Isi lokasi dan instrumen pengawasan di form Ubah Rencana sebelum mengajukan.');
  }
  if (name === 'mulai' && dayOf(activity.starts_on) > today) fail(422, `Kegiatan baru dapat dimulai pada ${dayOf(activity.starts_on)}.`);
  if (name === 'akhiri') {
    const done = activity.kind === 'PEMBINAAN' ? activity.participants.some(item => item.attendance === 'HADIR') : activity.inspections.length > 0;
    if (!done) fail(422, activity.kind === 'PEMBINAAN' ? 'Catat kehadiran peserta sebelum mengakhiri kegiatan.' : 'Isi minimal satu pemeriksaan sebelum mengakhiri kegiatan.');
  }
  if (name === 'sahkan' && !reportComplete(activity)) fail(422, 'Laporan belum lengkap. Ringkasan, rekomendasi, dan dokumentasi wajib terisi sebelum disahkan.');
}

export async function runActivityAction(id, name, { note }, user, req) {
  const rule = ACTIVITY_ACTIONS[name];
  if (!rule) fail(404, 'Aksi tidak dikenal.');
  if (rule.actor === 'PIMPINAN') forbidPemaraf(user, 'memutuskan rencana atau laporan kegiatan');
  await withActivity(id, async (tx, activity) => {
    requireStatus(activity, rule.from, 'Status kegiatan sudah berubah atau aksi ini tidak tersedia. Muat ulang halaman.');
    if (!canRunAction(name, activity, user)) {
      fail(403, name === 'setujui' && activity.created_by_id === user.id
        ? 'Pembuat kegiatan tidak dapat menyetujui rencananya sendiri.' : 'Anda tidak berwenang menjalankan aksi ini pada kegiatan tersebut.');
    }
    if (rule.note && !note) fail(422, 'Catatan atau alasan wajib diisi.');
    assertActionReady(name, activity);

    const now = new Date();
    const data = { status: rule.to };
    if (rule.note) data.decision_note = note;
    if (name === 'setujui') {
      Object.assign(data, { approved_by_id: user.id, approved_at: now, decision_note: null });
      if (activity.kind === 'PENGAWASAN') {
        data.assignment_letter_no = await getNextDocumentNumber(tx, 'SURAT_TUGAS_PENGAWASAN', now);
        data.letter_snapshot = letterSnapshot({ ...activity, ...data }, user);
      }
    }
    if (name === 'sahkan') {
      Object.assign(data, { ratified_by_id: user.id, ratified_at: now });
      data.report_snapshot = { ...reportSnapshot(activity), ratifier: kepalaSigner(user), ratified_on: todayWib(now) };
    }
    await tx.supervisionActivity.update({ where: { id }, data });
    await audit(tx, user, 'STATUS_TRANSITION', SUBJECT, id, { status: rule.to, action: name, note: note || null }, req, { status: activity.status });

    const team = [activity.created_by_id, ...activity.members.map(member => member.user_id)].filter(memberId => memberId !== user.id);
    const titles = {
      setujui: 'Rencana disetujui', kembalikan: 'Rencana dikembalikan', mulai: 'Kegiatan dimulai', akhiri: 'Kegiatan menunggu laporan',
      sahkan: 'Laporan disahkan', batalkan: 'Kegiatan dibatalkan',
    };
    if (name === 'ajukan') {
      await notify(tx, await headIds(tx), 'SUPERVISION_SUBMITTED', `Rencana ${KIND_LABEL[activity.kind]} menunggu persetujuan: ${activity.title}`, link(activity), activity.activity_no);
    } else {
      await notify(tx, team, 'SUPERVISION_STATUS', `${titles[name]}: ${activity.title}`, link(activity), note || activity.activity_no);
    }
    if (name === 'setujui') await invite(tx, activity, activity.participants);
    if (name === 'akhiri' && reportComplete(activity)) {
      await notify(tx, await headIds(tx), 'SUPERVISION_REPORT_READY', `Laporan menunggu pengesahan: ${activity.title}`, link(activity), activity.activity_no);
    }
    if (name === 'batalkan' && activity.status === 'DISETUJUI') {
      await tellParticipants(tx, activity, activity.participants, 'COACHING_CANCELLED', 'Pembinaan dibatalkan', 'Kegiatan yang mengundang Anda dibatalkan.');
    }
  });
  return getActivity(id, user);
}

/** Kotak persetujuan Kepala LPMQ: rencana, laporan lengkap, dan rekomendasi sanksi. */
export async function listApprovals(user) {
  requireRole(user, ['KEPALA_LPMQ']);
  const select = { id: true, kind: true, activity_no: true, title: true, status: true, starts_on: true, ends_on: true, updated_at: true, created_by: userBrief };
  const [plans, reports, sanctions, instruments] = await Promise.all([
    prisma.supervisionActivity.findMany({ where: { status: 'DIAJUKAN' }, orderBy: { updated_at: 'asc' }, select }),
    prisma.supervisionActivity.findMany({ where: { status: 'MENUNGGU_LAPORAN', report_summary: { not: null }, recommendation: { not: null }, files: { some: {} } }, orderBy: { updated_at: 'asc' }, select }),
    prisma.sanctionRecommendation.findMany({
      where: { decision: 'MENUNGGU' }, orderBy: { created_at: 'asc' },
      include: { proposed_by: userBrief, finding: { select: { id: true, finding_no: true, severity: true, error_type: true, mushaf: { select: { title: true, publisher_name: true } } } } },
    }),
    prisma.inspectionInstrument.findMany({ where: { status: 'USULAN' }, orderBy: { created_at: 'asc' }, include: { created_by: userBrief, items: { orderBy: { position: 'asc' } } } }),
  ]);
  return { plans, reports, sanctions, instruments };
}

export const countApprovals = async user => {
  const { plans, reports, sanctions, instruments } = await listApprovals(user);
  return plans.length + reports.length + sanctions.length + instruments.length;
};

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------
const pdfName = (prefix, number) => `${prefix}-${number.replace(/[^A-Za-z0-9.-]/g, '-')}.pdf`;

/** Surat tugas dirender dari isi yang dibekukan saat disetujui. */
export async function getAssignmentLetterPdf(id) {
  const activity = await prisma.supervisionActivity.findUnique({ where: { id }, select: { letter_snapshot: true, assignment_letter_no: true } });
  if (!activity?.letter_snapshot) fail(404, 'Surat tugas belum terbit.');
  return { bytes: await renderAssignmentLetter(id, activity.letter_snapshot), filename: pdfName('surat-tugas', activity.assignment_letter_no) };
}

/** Laporan sah dari isi beku; sebelum disahkan hanya pratinjau DRAF tanpa QR untuk pihak internal. */
export async function getReportPdf(id, { draft = false } = {}) {
  const activity = await load(prisma, id);
  if (!activity.report_snapshot && !(draft && RUNNING.includes(activity.status))) fail(404, 'Laporan belum disahkan.');
  return {
    bytes: await renderActivityReport(id, activity.report_snapshot || reportSnapshot(activity), !activity.report_snapshot),
    filename: pdfName('laporan', activity.activity_no),
  };
}
