// Data acuan & analisis: bank materi, instrumen, inventaris, saran sasaran, peringatan, ringkasan, peta.
import { prisma } from '../config/database.js';
import { forbidPemaraf } from '../utils/pemaraf.js';
import { findStt } from './supervision-finding.service.js';
import { VIEW_ROLES, dayOf, pageOf, toDate, todayWib, userBrief } from './supervision-shared.js';
import { ownedFile } from './storage.service.js';
import { LEGACY_SOURCE } from './survey.service.js';
import { audit, fail, requireRole } from './workflow-utils.js';

const DAY = 86_400_000;
const REFERENCE_MANAGERS = ['PENTASHIH', 'ADMIN_INTERNAL', 'SUPERADMIN'];
const nextVersion = async (model, where) => ((await model.aggregate({ where, _max: { version: true } }))._max.version || 0) + 1;

// ---------------------------------------------------------------------------
// Bank materi: berkas tidak pernah ditimpa; judul yang sama menjadi versi baru dan versi lama ditarik
// ---------------------------------------------------------------------------
export async function listMaterials(query, user) {
  requireRole(user, VIEW_ROLES);
  const where = { ...(query.search && { title: { contains: query.search } }), ...(query.status && { status: query.status }) };
  const [total, rows] = await Promise.all([
    prisma.coachingMaterial.count({ where }),
    prisma.coachingMaterial.findMany({
      where, orderBy: [{ title: 'asc' }, { version: 'desc' }], skip: (query.page - 1) * query.limit, take: query.limit,
      include: { created_by: userBrief, file: { select: { file_name: true, mime_type: true } }, _count: { select: { activities: true } } },
    }),
  ]);
  return pageOf(rows, total, query);
}

export async function createMaterial(data, user, req) {
  requireRole(user, REFERENCE_MANAGERS);
  return prisma.$transaction(async tx => {
    await ownedFile(tx, data.file_id, user);
    const version = await nextVersion(tx.coachingMaterial, { title: data.title });
    await tx.coachingMaterial.updateMany({ where: { title: data.title, status: 'BERLAKU' }, data: { status: 'DITARIK' } });
    const material = await tx.coachingMaterial.create({ data: {
      title: data.title, version, file_id: data.file_id, created_by_id: user.id,
      valid_from: toDate(data.valid_from), valid_until: data.valid_until ? toDate(data.valid_until) : null,
    } });
    await audit(tx, user, 'COACHING_MATERIAL_CREATED', 'CoachingMaterial', material.id, { title: data.title, version }, req);
    return material;
  });
}

export async function withdrawMaterial(id, user, req) {
  requireRole(user, REFERENCE_MANAGERS);
  return prisma.$transaction(async tx => {
    const { count } = await tx.coachingMaterial.updateMany({ where: { id, status: 'BERLAKU' }, data: { status: 'DITARIK' } });
    if (!count) fail(409, 'Materi tidak ditemukan atau sudah ditarik.');
    await audit(tx, user, 'COACHING_MATERIAL_WITHDRAWN', 'CoachingMaterial', id, { status: 'DITARIK' }, req);
    return { id };
  });
}

// ---------------------------------------------------------------------------
// Instrumen: pentashih mengusulkan, admin mengelola, Kepala LPMQ menyetujui
// ---------------------------------------------------------------------------
export async function listInstruments(user) {
  requireRole(user, VIEW_ROLES);
  return prisma.inspectionInstrument.findMany({
    orderBy: [{ name: 'asc' }, { version: 'desc' }],
    include: { created_by: userBrief, items: { orderBy: { position: 'asc' } }, _count: { select: { activities: true } } },
  });
}

export async function createInstrument({ name, items }, user, req) {
  requireRole(user, REFERENCE_MANAGERS);
  return prisma.$transaction(async tx => {
    const instrument = await tx.inspectionInstrument.create({
      data: {
        name, version: await nextVersion(tx.inspectionInstrument, { name }), created_by_id: user.id,
        items: { create: items.map((item, index) => ({ ...item, position: index + 1 })) },
      },
      include: { items: true },
    });
    await audit(tx, user, 'INSTRUMENT_PROPOSED', 'InspectionInstrument', instrument.id, { name, version: instrument.version, status: 'USULAN' }, req);
    return instrument;
  });
}

export async function decideInstrument(id, { status }, user, req) {
  requireRole(user, ['KEPALA_LPMQ']);
  forbidPemaraf(user, 'menetapkan instrumen pengawasan');
  return prisma.$transaction(async tx => {
    const instrument = await tx.inspectionInstrument.findUnique({ where: { id } });
    if (!instrument) fail(404, 'Instrumen tidak ditemukan.');
    if (instrument.status === status || instrument.status === 'DITARIK') fail(409, 'Status instrumen sudah berubah. Muat ulang halaman.');
    if (status === 'BERLAKU') await tx.inspectionInstrument.updateMany({ where: { name: instrument.name, status: 'BERLAKU' }, data: { status: 'DITARIK' } });
    await tx.inspectionInstrument.update({ where: { id }, data: { status } });
    await audit(tx, user, 'INSTRUMENT_DECIDED', 'InspectionInstrument', id, { status }, req, { status: instrument.status });
    return { id, status };
  });
}

// ---------------------------------------------------------------------------
// Inventaris mushaf & pencocokan STT
// ---------------------------------------------------------------------------
export async function listInventory(query, user) {
  requireRole(user, VIEW_ROLES);
  const where = {
    ...(query.origin && { origin: query.origin }),
    ...(query.search && { OR: [{ title: { contains: query.search } }, { publisher_name: { contains: query.search } }, { stt_number: { contains: query.search } }] }),
  };
  const [total, rows] = await Promise.all([
    prisma.mushafInventory.count({ where }),
    prisma.mushafInventory.findMany({
      where, orderBy: [{ title: 'asc' }, { id: 'asc' }], skip: (query.page - 1) * query.limit, take: query.limit,
      include: { stt_document: { select: { valid_until: true, status: true } }, findings: { select: { id: true, finding_no: true, status: true, severity: true } }, _count: { select: { inspections: true } } },
    }),
  ]);
  return pageOf(rows, total, query);
}

export async function lookupStt(number, user) {
  requireRole(user, VIEW_ROLES);
  const stt = await findStt(number);
  if (!stt) fail(404, 'Nomor STT tidak ditemukan di data LPMQ. Mushaf tetap dapat dicatat dan diduga tanpa STT yang sah.');
  return stt;
}

// ---------------------------------------------------------------------------
// Saran sasaran pembinaan: penerbit dengan temuan terbukti atau naskah yang berulang kali diperbaiki
// ---------------------------------------------------------------------------
const REPEATED_REVISIONS = 2;

export async function suggestPublishers(user) {
  requireRole(user, VIEW_ROLES);
  const [findings, revisions] = await Promise.all([
    prisma.finding.groupBy({ by: ['publisher_id'], where: { publisher_id: { not: null }, status: { in: ['TERVERIFIKASI', 'MENUNGGU_PENERBIT', 'DIPERIKSA_ULANG'] } }, _count: { _all: true } }),
    prisma.officialDocument.groupBy({
      by: ['registration_id'], where: { document_type: 'REVISION_RETURN_LETTER', created_at: { gte: new Date(Date.now() - 365 * DAY) } },
      _count: { _all: true }, having: { registration_id: { _count: { gte: REPEATED_REVISIONS } } },
    }),
  ]);
  const registrations = await prisma.registration.findMany({ where: { id: { in: revisions.map(row => row.registration_id) } }, select: { publisher_id: true } });
  const scores = new Map();
  const add = (id, key, count) => scores.set(id, { findings: 0, revisions: 0, ...scores.get(id), [key]: (scores.get(id)?.[key] || 0) + count });
  findings.forEach(row => add(row.publisher_id, 'findings', row._count._all));
  registrations.forEach(row => add(row.publisher_id, 'revisions', 1));
  const publishers = await prisma.publisher.findMany({ where: { id: { in: [...scores.keys()] } }, select: { id: true, legal_name: true } });
  return publishers.map(({ id, legal_name }) => {
    const { findings: open, revisions: repeated } = scores.get(id);
    return {
      id, legal_name, score: open * 2 + repeated,
      reasons: [open && `${open} temuan pengawasan belum ditutup`, repeated && `${repeated} naskah dikembalikan ${REPEATED_REVISIONS} kali atau lebih dalam setahun`].filter(Boolean),
    };
  }).sort((a, b) => b.score - a.score || a.legal_name.localeCompare(b.legal_name)).slice(0, 10);
}

// ---------------------------------------------------------------------------
// Ringkasan & peringatan sistem
// ---------------------------------------------------------------------------
const myActivities = user => ({ OR: [{ created_by_id: user.id }, { members: { some: { user_id: user.id } } }] });

export async function supervisionSummary({ kind }, user) {
  requireRole(user, VIEW_ROLES);
  const today = toDate(todayWib());
  const active = { kind, status: { notIn: ['SELESAI', 'DIBATALKAN'] }, ...myActivities(user) };
  const [mine, reports, critical, dueSoon] = await Promise.all([
    prisma.supervisionActivity.count({ where: active }),
    prisma.supervisionActivity.findMany({
      where: { ...active, status: { in: ['BERLANGSUNG', 'MENUNGGU_LAPORAN'] }, ends_on: { lt: today } },
      orderBy: { ends_on: 'asc' }, take: 10, select: { id: true, title: true, activity_no: true, ends_on: true, status: true },
    }),
    kind === 'PENGAWASAN' ? prisma.finding.count({ where: { severity: 'KRITIS', status: { not: 'DITUTUP' } } }) : null,
    kind === 'PENGAWASAN' ? prisma.finding.findMany({
      where: { status: 'MENUNGGU_PENERBIT', due_on: { lte: new Date(today.getTime() + 7 * DAY) } }, orderBy: { due_on: 'asc' }, take: 10,
      select: { id: true, finding_no: true, due_on: true, mushaf: { select: { title: true } } },
    }) : null,
  ]);
  return { my_active: mine, reports_due: reports, critical_open: critical, findings_due: dueSoon };
}

export async function supervisionAlerts(user) {
  requireRole(user, VIEW_ROLES);
  const now = new Date();
  const stt = { document_type: 'SURAT_TANDA_TASHIH', status: 'ISSUED' };
  const select = { id: true, document_no: true, issued_at: true, valid_until: true, registration: { select: { title: true, publisher: { select: { legal_name: true } } } } };
  // Eksemplar STT lama diserahkan di sistem lama dan tidak tercatat di sini, jadi bukan bukti yang kurang.
  const missingProof = { ...stt, registration: { submission_source: { not: LEGACY_SOURCE }, documentation_items: { none: { item_type: 'PHYSICAL_EXEMPLAR_RECEIVED', status: { in: ['RECEIVED', 'WAIVED', 'NOT_APPLICABLE'] } } } } };
  const expiring = { ...stt, valid_until: { gte: now, lte: new Date(now.getTime() + 90 * DAY) } };
  const [expiringCount, expiringItems, proofCount, proofItems, complaints, reprints] = await Promise.all([
    prisma.officialDocument.count({ where: expiring }),
    prisma.officialDocument.findMany({ where: expiring, orderBy: { valid_until: 'asc' }, take: 10, select }),
    prisma.officialDocument.count({ where: missingProof }),
    prisma.officialDocument.findMany({ where: missingProof, orderBy: { issued_at: 'asc' }, take: 10, select }),
    prisma.complaint.groupBy({
      by: ['publisher_name', 'mushaf_name'], where: { type: 'KESALAHAN_CETAK', status: { notIn: ['DITOLAK', 'SELESAI'] } },
      _count: { _all: true }, having: { publisher_name: { _count: { gte: 2 } } },
    }),
    prisma.mushafInventory.findMany({
      where: { print_year: { not: null }, stt_document: { valid_until: { not: null } } }, orderBy: { created_at: 'desc' }, take: 200,
      select: { id: true, title: true, publisher_name: true, stt_number: true, print_year: true, stt_document: { select: { valid_until: true } } },
    }),
  ]);
  const brief = ({ registration, ...row }) => ({ ...row, title: registration.title, publisher_name: registration.publisher.legal_name });
  return {
    stt_expiring: { total: expiringCount, items: expiringItems.map(brief) },
    proof_missing: { total: proofCount, items: proofItems.map(brief) },
    repeated_complaints: complaints.map(({ _count, ...row }) => ({ ...row, total: _count._all })),
    // Tahun cetak melewati masa berlaku STT: cetak ulang tanpa perpanjangan yang dilaporkan.
    late_reprints: reprints.filter(row => row.print_year > new Date(row.stt_document.valid_until).getUTCFullYear())
      .map(({ stt_document, ...row }) => ({ ...row, valid_until: dayOf(stt_document.valid_until) })),
  };
}

// shortcut: peta memuat 500 pemeriksaan terbaru, tambahkan filter periode bila titiknya melebihi itu.
export async function supervisionMap(user) {
  requireRole(user, VIEW_ROLES);
  const [inspections, publishers] = await Promise.all([
    prisma.inspection.findMany({
      where: { latitude: { not: null }, longitude: { not: null } }, orderBy: { inspected_at: 'desc' }, take: 500,
      select: { id: true, latitude: true, longitude: true, place: true, inspected_at: true, activity_id: true, mushaf: { select: { title: true, publisher_name: true } }, findings: { select: { id: true, finding_no: true, severity: true, status: true } } },
    }),
    prisma.publisher.findMany({
      where: { latitude: { not: null }, longitude: { not: null }, verification_status: 'VERIFIED' },
      select: { id: true, legal_name: true, latitude: true, longitude: true, _count: { select: { findings: true } } },
    }),
  ]);
  return { inspections, publishers: publishers.map(({ _count, ...row }) => ({ ...row, finding_count: _count.findings })) };
}

// ---------------------------------------------------------------------------
// Profil kepatuhan penerbit & riwayat binaan
// ---------------------------------------------------------------------------
// Hanya temuan yang lolos verifikasi yang dihitung; dugaan yang tidak terbukti bukan pelanggaran.
const proven = { verified_at: { not: null } };
const complianceSelect = {
  id: true, legal_name: true, entity_type: true, address: true, verification_status: true,
  registrations: { where: { official_documents: { some: { document_type: 'SURAT_TANDA_TASHIH' } } }, select: {
    title: true, official_documents: { where: { document_type: 'SURAT_TANDA_TASHIH', status: { in: ['ISSUED', 'EXPIRED', 'REVOKED'] } }, select: { id: true, document_no: true, status: true, valid_until: true } },
  } },
  findings: { where: proven, orderBy: { created_at: 'desc' }, select: {
    id: true, finding_no: true, error_type: true, severity: true, status: true, no_response: true, due_on: true, created_at: true,
    mushaf: { select: { title: true } }, sanctions: { where: { decision: 'DISETUJUI' }, select: { id: true, form: true, decided_at: true } },
  } },
  supervision_participations: { where: { attendance: 'HADIR', activity: { status: { not: 'DIBATALKAN' } } }, select: { id: true } },
};

export function complianceOf({ registrations, findings, supervision_participations: attended, ...publisher }, now = new Date()) {
  const stt = registrations.flatMap(({ title, official_documents: documents }) => documents.map(document => ({
    ...document, title, is_valid: document.status === 'ISSUED' && (!document.valid_until || document.valid_until >= now),
  })));
  return {
    publisher, stt, findings,
    summary: {
      stt_active: stt.filter(item => item.is_valid).length,
      stt_inactive: stt.filter(item => !item.is_valid).length,
      findings: findings.length,
      findings_open: findings.filter(item => item.status !== 'DITUTUP').length,
      critical: findings.filter(item => item.severity === 'KRITIS').length,
      no_response: findings.filter(item => item.no_response).length,
      sanctions: findings.reduce((total, item) => total + item.sanctions.length, 0),
      coachings: attended.length,
    },
  };
}

export async function listCompliance(query, user) {
  requireRole(user, VIEW_ROLES);
  const where = {
    OR: [{ verification_status: 'VERIFIED' }, { findings: { some: proven } }],
    ...(query.search && { legal_name: { contains: query.search } }),
  };
  const [total, rows] = await Promise.all([
    prisma.publisher.count({ where }),
    prisma.publisher.findMany({
      where, orderBy: [{ findings: { _count: 'desc' } }, { legal_name: 'asc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.limit, take: query.limit, select: complianceSelect,
    }),
  ]);
  return pageOf(rows.map(row => {
    const { publisher, summary } = complianceOf(row);
    return { id: publisher.id, legal_name: publisher.legal_name, ...summary };
  }), total, query);
}

export async function getCompliance(id, user) {
  requireRole(user, VIEW_ROLES);
  const row = await prisma.publisher.findUnique({ where: { id }, select: complianceSelect });
  if (!row) fail(404, 'Penerbit tidak ditemukan.');
  // Aduan hanya memuat nama penerbit yang ditulis pengadu, jadi dicocokkan lewat nama.
  const complaints = await prisma.complaint.count({ where: { type: 'KESALAHAN_CETAK', status: { not: 'DITOLAK' }, publisher_name: row.legal_name } });
  const profile = complianceOf(row);
  return { ...profile, summary: { ...profile.summary, complaints } };
}

export async function listCoachingHistory({ search, participant, publisher_id: publisherId, ...query }, user) {
  requireRole(user, VIEW_ROLES);
  const where = {
    activity: { kind: 'PEMBINAAN', status: { in: ['DISETUJUI', 'BERLANGSUNG', 'MENUNGGU_LAPORAN', 'SELESAI'] } },
    ...(publisherId && { publisher_id: publisherId }),
    ...(participant === 'PENERBIT' && { publisher_id: { not: null } }),
    ...(participant === 'PENTASHIH' && { user_id: { not: null } }),
    ...(search && { name: { contains: search } }),
  };
  const [total, rows] = await Promise.all([
    prisma.supervisionParticipant.count({ where }),
    prisma.supervisionParticipant.findMany({
      where, orderBy: [{ activity: { starts_on: 'desc' } }, { id: 'asc' }], skip: (query.page - 1) * query.limit, take: query.limit,
      select: {
        id: true, name: true, publisher_id: true, attendance: true,
        activity: { select: { id: true, activity_no: true, title: true, coaching_type: true, starts_on: true, ends_on: true, status: true } },
      },
    }),
  ]);
  return pageOf(rows, total, query);
}
