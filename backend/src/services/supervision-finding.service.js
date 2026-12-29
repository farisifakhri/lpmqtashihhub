// Pemeriksaan lapangan, temuan, tanggapan penerbit, dan rekomendasi sanksi.
import { prisma } from '../config/database.js';
import { forbidPemaraf } from '../utils/pemaraf.js';
import { getComplaintAttachment } from './complaint.service.js';
import { getNextDocumentNumber } from './document-number.service.js';
import { isValidSurahAyah } from './lpmq-quran.service.js';
import { upload } from './storage.service.js';
import {
  VIEW_ROLES, fileInclude, headIds, notify, ownedFileIds, pageOf, timeline, toDate, todayWib, userBrief,
} from './supervision-shared.js';
import { audit, fail, requireRole } from './workflow-utils.js';

const SUBJECT = 'Finding';
const link = id => `/internal/temuan/${id}`;
const PUBLISHER_LINK = '/publisher/temuan';

export const FINDING_ACTIONS = {
  verifikasi: { from: ['BARU'], to: 'TERVERIFIKASI' },
  tolak: { from: ['BARU'], to: 'DITUTUP' },
  kirim: { from: ['TERVERIFIKASI'], to: 'MENUNGGU_PENERBIT' },
  tangani: { from: ['TERVERIFIKASI'], to: 'DIPERIKSA_ULANG' },
  perbaikan: { from: ['DIPERIKSA_ULANG'], to: 'MENUNGGU_PENERBIT' },
  tutup: { from: ['DIPERIKSA_ULANG'], to: 'DITUTUP' },
};

const mushafSelect = {
  id: true, title: true, publisher_id: true, publisher_name: true, stt_number: true, origin: true, format: true, print_year: true,
  stt_document: { select: { registration_id: true, valid_until: true, status: true } },
};
const detailInclude = {
  mushaf: { select: mushafSelect },
  publisher: { select: { id: true, legal_name: true, user_id: true } },
  recorded_by: userBrief,
  verifier: userBrief,
  inspection: { select: {
    id: true, place: true, province: true, inspected_at: true,
    activity: { select: { id: true, activity_no: true, title: true, members: { select: { user_id: true, role: true, user: userBrief } } } },
  } },
  complaints: { select: { complaint: { select: { id: true, complaint_code: true, status: true } } } },
  responses: { orderBy: { sent_at: 'asc' }, include: { files: fileInclude } },
  coachings: { select: { activity: { select: { id: true, activity_no: true, title: true, status: true } } } },
  sanctions: { orderBy: { created_at: 'asc' }, include: { proposed_by: userBrief, decided_by: userBrief } },
  files: fileInclude,
};

const load = async (db, id) => {
  const finding = await db.finding.findUnique({ where: { id }, include: detailInclude });
  if (!finding) fail(404, 'Temuan tidak ditemukan.');
  return finding;
};
const withFinding = (id, fn) => prisma.$transaction(async tx => {
  await tx.$queryRaw`SELECT id FROM findings WHERE id = ${id} FOR UPDATE`;
  return fn(tx, await load(tx, id));
});

/** Verifikator pengganti bila ditunjuk; selain itu ketua tim kegiatan pengawasan. */
export const verifierIds = finding => (finding.verifier_id
  ? [finding.verifier_id]
  : (finding.inspection?.activity.members || []).filter(member => member.role === 'KETUA').map(member => member.user_id));

const isVerifier = (finding, user) => user.roles.includes('PENTASHIH') && verifierIds(finding).includes(user.id);

/** Pernah ditugasi mentashih naskah yang menjadi dasar STT mushaf ini. */
const hasTashihed = async (db, finding, userId) => {
  const registrationId = finding.mushaf.stt_document?.registration_id;
  return Boolean(registrationId) && await db.assignment.count({
    where: { registration_id: registrationId, assignee_id: userId, status: { not: 'REVOKED' } },
  }) > 0;
};

async function requireVerifier(tx, finding, user) {
  requireRole(user, ['PENTASHIH']);
  if (!isVerifier(finding, user)) fail(403, 'Tindakan ini hanya untuk ketua tim atau verifikator yang ditunjuk pada temuan ini.');
  if (await hasTashihed(tx, finding, user.id)) {
    fail(403, 'Anda pernah mentashih naskah mushaf ini sehingga tidak dapat memutuskan temuannya. Kepala LPMQ perlu menunjuk verifikator pengganti.');
  }
}

// ---------------------------------------------------------------------------
// Mushaf & STT
// ---------------------------------------------------------------------------
const sttSelect = {
  id: true, document_no: true, status: true, issued_at: true, valid_until: true,
  registration: { select: { title: true, publisher: { select: { id: true, legal_name: true } }, manuscripts: { select: { title: true } } } },
};

export async function findStt(number, db = prisma) {
  const stt = await db.officialDocument.findFirst({
    where: { document_no: number.trim(), document_type: 'SURAT_TANDA_TASHIH', status: { in: ['ISSUED', 'EXPIRED', 'REVOKED'] } }, select: sttSelect,
  });
  if (!stt) return null;
  const { registration, ...document } = stt;
  return {
    ...document,
    is_valid: stt.status === 'ISSUED' && (!stt.valid_until || stt.valid_until >= new Date()),
    title: registration.manuscripts.map(item => item.title).join(', ') || registration.title,
    publisher_id: registration.publisher.id,
    publisher_name: registration.publisher.legal_name,
  };
}

async function resolveMushaf(tx, data) {
  if (data.id) {
    const mushaf = await tx.mushafInventory.findUnique({ where: { id: data.id } });
    if (!mushaf) fail(404, 'Mushaf tidak ditemukan pada inventaris.');
    return mushaf;
  }
  const stt = data.stt_number ? await findStt(data.stt_number, tx) : null;
  const publisher = stt
    ? { id: stt.publisher_id, legal_name: stt.publisher_name }
    : await tx.publisher.findFirst({ where: { legal_name: data.publisher_name }, select: { id: true, legal_name: true } });
  const row = {
    title: data.title, publisher_id: publisher?.id || null, publisher_name: publisher?.legal_name || data.publisher_name,
    stt_document_id: stt?.id || null, stt_number: data.stt_number || null, origin: data.origin, format: data.format || null, print_year: data.print_year ?? null,
  };
  return await tx.mushafInventory.findFirst({ where: row }) || tx.mushafInventory.create({ data: row });
}

// ---------------------------------------------------------------------------
// Pemeriksaan lapangan
// ---------------------------------------------------------------------------
export async function createInspection(activityId, data, user, req) {
  requireRole(user, ['PENTASHIH']);
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM supervision_activities WHERE id = ${activityId} FOR UPDATE`;
    const activity = await tx.supervisionActivity.findUnique({
      where: { id: activityId }, include: { members: true, instrument: { include: { items: true } } },
    });
    if (activity?.kind !== 'PENGAWASAN') fail(404, 'Kegiatan pengawasan tidak ditemukan.');
    if (!activity.members.some(member => member.user_id === user.id)) fail(403, 'Pemeriksaan hanya dapat diisi oleh tim yang ditugaskan.');

    // Kiriman luring yang diulang mengembalikan data pertama, walau kegiatan sudah diakhiri.
    const existing = await tx.inspection.findUnique({ where: { client_key: data.client_key }, select: { id: true, activity_id: true, inspector_id: true } });
    if (existing) {
      if (existing.inspector_id !== user.id || existing.activity_id !== activityId) fail(409, 'Kunci pemeriksaan sudah dipakai.');
      return { id: existing.id, duplicate: true };
    }
    if (activity.status !== 'BERLANGSUNG') fail(409, 'Pemeriksaan hanya dapat dikirim saat kegiatan berlangsung.');

    const items = new Map((activity.instrument?.items || []).map(item => [item.id, item]));
    if (data.answers.some(answer => !items.has(answer.item_id))) fail(422, 'Jawaban tidak sesuai dengan instrumen kegiatan.');
    if (data.answers.some(answer => items.get(answer.item_id).answer_type === 'YA_TIDAK' && !['YA', 'TIDAK'].includes(answer.answer))) fail(422, 'Butir Ya/Tidak harus dijawab YA atau TIDAK.');
    const answered = new Set(data.answers.map(answer => answer.item_id));
    if ([...items.values()].some(item => item.required && !answered.has(item.id))) fail(422, 'Lengkapi semua butir wajib pada daftar periksa.');

    const { file_ids: fileIds, mushaf, answers, ...fields } = data;
    const ids = await ownedFileIds(tx, fileIds, user);
    const inspection = await tx.inspection.create({ data: {
      ...fields, activity_id: activityId, inspector_id: user.id, mushaf_id: (await resolveMushaf(tx, mushaf)).id,
      answers: { create: answers }, files: { create: ids.map(file_id => ({ file_id })) },
    } });
    await audit(tx, user, 'INSPECTION_RECORDED', 'SupervisionActivity', activityId, { inspection_id: inspection.id, place: inspection.place }, req);
    return { id: inspection.id, duplicate: false };
  });
}

// ---------------------------------------------------------------------------
// Pencatatan temuan
// ---------------------------------------------------------------------------
async function recordFinding(tx, data, extra, user, req) {
  if (data.ayah && !isValidSurahAyah(data.surah, data.ayah)) fail(422, 'Surah atau ayat tidak sesuai daftar acuan.');
  const { file_ids: fileIds, ...fields } = data;
  const finding = await tx.finding.create({ data: {
    ...fields, ...extra, finding_no: await getNextDocumentNumber(tx, 'TEMUAN_PENGAWASAN'), recorded_by_id: user.id,
    files: { create: fileIds.map(file_id => ({ file_id })) },
  }, include: detailInclude });
  await audit(tx, user, 'FINDING_RECORDED', SUBJECT, finding.id, { status: 'BARU', severity: finding.severity, error_type: finding.error_type }, req);
  const leads = verifierIds(finding);
  await notify(tx, leads.filter(id => id !== user.id), 'FINDING_RECORDED', `Temuan baru perlu diverifikasi: ${finding.finding_no}`, link(finding.id), finding.error_type);
  // Temuan kritis diteruskan ke pimpinan saat itu juga.
  if (finding.severity === 'KRITIS') await notifyCritical(tx, finding);
  for (const id of leads) {
    if (await hasTashihed(tx, finding, id)) {
      await notify(tx, await headIds(tx), 'FINDING_VERIFIER_NEEDED', `Tunjuk verifikator pengganti: ${finding.finding_no}`, link(finding.id), 'Verifikator bawaan pernah mentashih naskah mushaf ini.');
    }
  }
  return finding;
}

const notifyCritical = async (tx, finding) => notify(tx, await headIds(tx), 'FINDING_CRITICAL',
  `Temuan KRITIS: ${finding.finding_no}`, link(finding.id), `${finding.mushaf.title}: ${finding.error_type}`);

export async function createFinding({ inspection_id: inspectionId, ...data }, user, req) {
  requireRole(user, ['PENTASHIH']);
  const id = await prisma.$transaction(async tx => {
    const inspection = await tx.inspection.findUnique({ where: { id: inspectionId }, include: { mushaf: true, activity: { include: { members: true } } } });
    if (!inspection) fail(404, 'Pemeriksaan tidak ditemukan.');
    if (!inspection.activity.members.some(member => member.user_id === user.id)) fail(403, 'Temuan hanya dapat dicatat oleh tim yang ditugaskan.');
    if (!['BERLANGSUNG', 'MENUNGGU_LAPORAN'].includes(inspection.activity.status)) fail(409, 'Temuan hanya dapat dicatat sebelum laporan kegiatan disahkan.');
    const fileIds = await ownedFileIds(tx, data.file_ids, user);
    return (await recordFinding(tx, { ...data, file_ids: fileIds }, { inspection_id: inspectionId, mushaf_id: inspection.mushaf_id, publisher_id: inspection.mushaf.publisher_id }, user, req)).id;
  });
  return getFinding(id, user);
}

export async function addEvidence(id, { file_ids: fileIds }, user, req) {
  await withFinding(id, async (tx, finding) => {
    const inTeam = finding.inspection?.activity.members.some(member => member.user_id === user.id);
    if (!user.roles.includes('PENTASHIH') || !(inTeam || isVerifier(finding, user) || finding.recorded_by_id === user.id)) fail(403, 'Bukti hanya dapat ditambah oleh tim temuan ini.');
    if (finding.status !== 'BARU') fail(409, 'Bukti temuan terkunci setelah diverifikasi.');
    const ids = await ownedFileIds(tx, fileIds, user);
    await tx.supervisionFile.createMany({ data: ids.map(file_id => ({ file_id, finding_id: id })) });
    await audit(tx, user, 'FINDING_EVIDENCE_ADDED', SUBJECT, id, { file_ids: ids }, req);
  });
  return getFinding(id, user);
}

// ---------------------------------------------------------------------------
// Aduan -> temuan
// ---------------------------------------------------------------------------
const OPEN_COMPLAINT = ['MENUNGGU_TINDAK_LANJUT', 'DALAM_PROSES'];

async function assignedComplaint(db, id, user) {
  requireRole(user, ['PENTASHIH']);
  const complaint = await db.complaint.findFirst({
    where: { id, type: 'KESALAHAN_CETAK', assignees: { some: { user_id: user.id } } },
    include: { finding_link: { include: { finding: { select: { id: true, finding_no: true, status: true } } } }, attachments: { where: { attachment_type: { in: ['HALAMAN_SALAH', 'BUKTI_TAMBAHAN'] } } } },
  });
  if (!complaint) fail(404, 'Pengaduan tidak ditemukan atau tidak ditugaskan kepada Anda.');
  return complaint;
}

/** Temuan terbuka dan aduan lain dengan STT, penerbit, atau judul yang sama, sebagai saran penggabungan. */
export async function complaintFindingContext(complaintId, user) {
  const complaint = await assignedComplaint(prisma, complaintId, user);
  const stt = complaint.tashih_number ? await findStt(complaint.tashih_number) : null;
  const similar = [
    ...(complaint.tashih_number ? [{ stt_number: complaint.tashih_number }] : []),
    ...(complaint.mushaf_name ? [{ title: complaint.mushaf_name }] : []),
    ...(complaint.publisher_name ? [{ publisher_name: complaint.publisher_name }] : []),
    ...(stt ? [{ stt_document_id: stt.id }] : []),
  ];
  const [findings, complaintCount] = await Promise.all([
    similar.length ? prisma.finding.findMany({
      where: { status: { not: 'DITUTUP' }, mushaf: { OR: similar } }, orderBy: { created_at: 'desc' }, take: 10,
      select: { id: true, finding_no: true, status: true, error_type: true, surah: true, ayah: true, mushaf: { select: { title: true, publisher_name: true } } },
    }) : [],
    prisma.complaint.count({ where: { id: { not: complaintId }, type: 'KESALAHAN_CETAK', status: { not: 'DITOLAK' }, publisher_name: complaint.publisher_name, mushaf_name: complaint.mushaf_name } }),
  ]);
  return { linked: complaint.finding_link?.finding || null, stt, similar_findings: findings, similar_complaints: complaintCount };
}

/** Buang segmen APP1 (EXIF/XMP) agar lokasi atau nama pemilik ponsel pelapor tidak ikut terbaca penerbit. */
export function stripJpegMetadata(bytes) {
  const parts = [bytes.subarray(0, 2)];
  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff && bytes[offset + 1] !== 0xda) {
    const end = offset + 2 + bytes.readUInt16BE(offset + 2);
    const isMetadata = [0xe1, 0xed, 0xfe].includes(bytes[offset + 1]); // EXIF/XMP, IPTC, komentar
    if (!isMetadata) parts.push(bytes.subarray(offset, end));
    offset = end;
  }
  return Buffer.concat([...parts, bytes.subarray(offset)]);
}

// Salin foto halaman aduan sebagai bukti dengan nama netral.
// shortcut: hanya JPEG yang disalin karena metadatanya bisa dibersihkan; PNG/PDF diunggah manual oleh pentashih, salin juga bila ada pembersih PNG/PDF.
async function copyComplaintEvidence(complaint, user, req) {
  const ids = [];
  for (const attachment of complaint.attachments.filter(item => item.mime_type === 'image/jpeg')) {
    const file = await getComplaintAttachment(complaint.id, attachment.id, user, req, user);
    ids.push((await upload(stripJpegMetadata(file.content), 'image/jpeg', user, `bukti-halaman-${ids.length + 1}.jpg`)).id);
  }
  return ids;
}

/** `findingId` terisi: gabungkan aduan ke temuan itu; selain itu buat temuan baru. */
export async function convertComplaint(complaintId, findingId, { mushaf, ...data }, user, req) {
  const complaint = await assignedComplaint(prisma, complaintId, user);
  if (complaint.finding_link) fail(409, `Aduan ini sudah menjadi temuan ${complaint.finding_link.finding.finding_no}.`);
  if (!OPEN_COMPLAINT.includes(complaint.status)) fail(409, 'Aduan ini tidak sedang dalam tahap tindak lanjut.');
  const evidence = findingId ? [] : await copyComplaintEvidence(complaint, user, req);

  const id = await prisma.$transaction(async tx => {
    let finding;
    if (findingId) {
      await tx.$queryRaw`SELECT id FROM findings WHERE id = ${findingId} FOR UPDATE`;
      finding = await load(tx, findingId);
      if (finding.status === 'DITUTUP') fail(409, 'Temuan tujuan sudah ditutup.');
    } else {
      const item = await resolveMushaf(tx, mushaf);
      const own = await ownedFileIds(tx, data.file_ids, user);
      finding = await recordFinding(tx, { ...data, file_ids: [...own, ...evidence] }, { mushaf_id: item.id, publisher_id: item.publisher_id, verifier_id: user.id }, user, req);
    }
    await tx.findingComplaint.create({ data: { complaint_id: complaintId, finding_id: finding.id } });
    await tx.complaintFollowUp.create({ data: {
      complaint_id: complaintId, user_id: user.id,
      note: `Aduan ${findingId ? 'digabungkan ke' : 'diteruskan menjadi'} temuan pengawasan ${finding.finding_no}.`,
    } });
    await audit(tx, user, 'COMPLAINT_LINKED_TO_FINDING', SUBJECT, finding.id, { complaint_code: complaint.complaint_code }, req);
    return finding.id;
  });
  return getFinding(id, user);
}

// ---------------------------------------------------------------------------
// Daftar & detail (internal)
// ---------------------------------------------------------------------------
export async function listFindings(query, user) {
  requireRole(user, VIEW_ROLES);
  const { status, severity, search, province, mine } = query;
  const and = [];
  if (search) {
    and.push({ OR: [
      { finding_no: { contains: search } }, { error_type: { contains: search } },
      { mushaf: { title: { contains: search } } }, { mushaf: { publisher_name: { contains: search } } },
      { publisher: { legal_name: { contains: search } } },
    ] });
  }
  if (mine) {
    and.push({ OR: [
      { recorded_by_id: user.id }, { verifier_id: user.id }, { inspection: { activity: { members: { some: { user_id: user.id } } } } },
    ] });
  }
  // Temuan dari aduan tidak punya lokasi pemeriksaan; provinsinya memakai domisili pelapor.
  if (province) and.push({ OR: [{ inspection: { province } }, { inspection_id: null, complaints: { some: { complaint: { province_name: province } } } }] });
  const where = { ...(status && { status }), ...(severity && { severity }), AND: and };
  const [total, rows] = await Promise.all([
    prisma.finding.count({ where }),
    prisma.finding.findMany({
      where, orderBy: [{ created_at: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.limit, take: query.limit,
      select: {
        id: true, finding_no: true, error_type: true, severity: true, status: true, surah: true, ayah: true, due_on: true, no_response: true, created_at: true,
        mushaf: { select: { title: true, publisher_name: true } },
        publisher: { select: { id: true, legal_name: true } },
        inspection: { select: { province: true } },
        complaints: { select: { complaint: { select: { province_name: true } } } },
      },
    }),
  ]);
  return pageOf(rows, total, query);
}

export async function getFinding(id, user) {
  requireRole(user, VIEW_ROLES);
  const finding = await load(prisma, id);
  const verifier = isVerifier(finding, user);
  const conflicted = verifier && await hasTashihed(prisma, finding, user.id);
  const canDecide = verifier && !conflicted;
  const hasAccount = Boolean(finding.publisher?.user_id);
  const available = name => FINDING_ACTIONS[name].from.includes(finding.status)
    && (['kirim', 'perbaikan'].includes(name) ? hasAccount : name === 'tangani' ? !hasAccount : true);
  const open = finding.status !== 'DITUTUP';
  const isHead = user.roles.includes('KEPALA_LPMQ') && !user.isPemaraf;
  return {
    ...finding,
    complaints: finding.complaints.map(({ complaint }) => complaint),
    coachings: finding.coachings.map(({ activity }) => activity),
    verifiers: finding.verifier ? [finding.verifier] : (finding.inspection?.activity.members || []).filter(member => member.role === 'KETUA').map(member => member.user),
    verifier_conflict: conflicted,
    timeline: await timeline(prisma, SUBJECT, id),
    allowed_actions: canDecide ? Object.keys(FINDING_ACTIONS).filter(available) : [],
    permissions: {
      add_evidence: finding.status === 'BARU' && user.roles.includes('PENTASHIH')
        && (verifier || finding.recorded_by_id === user.id || Boolean(finding.inspection?.activity.members.some(member => member.user_id === user.id))),
      propose_sanction: canDecide && open && finding.status !== 'BARU' && !finding.sanctions.some(item => item.decision === 'MENUNGGU'),
      link_coaching: canDecide && open && finding.status !== 'BARU',
      decide_sanction: isHead,
      appoint_verifier: isHead && open,
    },
  };
}

// ---------------------------------------------------------------------------
// Aksi verifikator
// ---------------------------------------------------------------------------
const requireFutureDue = dueOn => {
  if (!dueOn) fail(422, 'Tenggat penerbit wajib diisi.');
  if (dueOn < todayWib()) fail(422, 'Tenggat tidak boleh sebelum hari ini.');
};

export async function runFindingAction(id, name, { note, due_on: dueOn, severity }, user, req) {
  const rule = FINDING_ACTIONS[name];
  if (!rule) fail(404, 'Aksi tidak dikenal.');
  await withFinding(id, async (tx, finding) => {
    await requireVerifier(tx, finding, user);
    if (!rule.from.includes(finding.status)) fail(409, 'Status temuan sudah berubah atau aksi ini tidak tersedia. Muat ulang halaman.');
    const hasAccount = Boolean(finding.publisher?.user_id);
    const data = { status: rule.to };
    if (name === 'verifikasi') {
      if (!finding.files.length) fail(422, 'Lampirkan bukti sebelum memverifikasi temuan.');
      data.verified_at = new Date();
      if (severity) data.severity = severity;
    }
    if (['tolak', 'perbaikan', 'tutup'].includes(name) && !note) fail(422, 'Catatan atau alasan wajib diisi.');
    if (['kirim', 'perbaikan'].includes(name)) {
      if (!hasAccount) fail(422, 'Penerbit belum memiliki akun. Gunakan aksi tangani langsung.');
      requireFutureDue(dueOn);
      Object.assign(data, { due_on: toDate(dueOn), no_response: false, reminded_on: null, sent_at: finding.sent_at || new Date() });
    }
    if (name === 'tangani' && hasAccount) fail(422, 'Penerbit memiliki akun. Kirim temuan kepada penerbit.');
    if (name === 'tutup') {
      if (finding.coachings.some(({ activity }) => !['SELESAI', 'DIBATALKAN'].includes(activity.status))) fail(422, 'Temuan belum dapat ditutup karena pembinaan terkait belum selesai.');
      if (finding.sanctions.some(item => item.decision === 'MENUNGGU')) fail(422, 'Temuan belum dapat ditutup karena rekomendasi sanksi belum diputus.');
    }
    if (rule.to === 'DITUTUP') Object.assign(data, { closing_note: note, closed_at: new Date() });
    const last = finding.responses.at(-1);
    if (['perbaikan', 'tutup'].includes(name) && last && !last.recheck_result) {
      await tx.findingResponse.update({ where: { id: last.id }, data: { recheck_result: note } });
    }
    await tx.finding.update({ where: { id }, data });
    await audit(tx, user, 'STATUS_TRANSITION', SUBJECT, id, { status: rule.to, action: name, note: note || null, severity: data.severity || finding.severity, due_on: dueOn || null }, req, { status: finding.status, severity: finding.severity });

    if (name === 'verifikasi' && data.severity === 'KRITIS' && finding.severity !== 'KRITIS') await notifyCritical(tx, finding);
    const publisherUser = finding.publisher?.user_id;
    if (['kirim', 'perbaikan'].includes(name)) {
      await notify(tx, [publisherUser], 'FINDING_SENT', `Temuan ${finding.finding_no} menunggu tanggapan Anda`, PUBLISHER_LINK, `${finding.mushaf.title}. Tenggat ${dueOn}.`);
    }
    if (name === 'tutup' && finding.sent_at) await notify(tx, [publisherUser], 'FINDING_CLOSED', `Temuan ${finding.finding_no} ditutup`, PUBLISHER_LINK, finding.mushaf.title);
  });
  return getFinding(id, user);
}

export async function appointVerifier(id, { user_id: verifierId }, user, req) {
  requireRole(user, ['KEPALA_LPMQ']);
  forbidPemaraf(user, 'menunjuk verifikator temuan');
  await withFinding(id, async (tx, finding) => {
    if (finding.status === 'DITUTUP') fail(409, 'Temuan sudah ditutup.');
    const verifier = await tx.user.findFirst({ where: { id: verifierId, status: 'ACTIVE', roles: { some: { role: { code: 'PENTASHIH' } } } }, select: { id: true, name: true } });
    if (!verifier) fail(422, 'Verifikator harus akun pentashih yang masih aktif.');
    if (await hasTashihed(tx, finding, verifierId)) fail(422, 'Pentashih ini pernah mentashih naskah mushaf tersebut. Pilih pentashih lain.');
    await tx.finding.update({ where: { id }, data: { verifier_id: verifierId } });
    await audit(tx, user, 'FINDING_VERIFIER_APPOINTED', SUBJECT, id, { verifier_id: verifierId, note: verifier.name }, req);
    await notify(tx, [verifierId], 'FINDING_VERIFIER_APPOINTED', `Anda ditunjuk sebagai verifikator temuan ${finding.finding_no}`, link(id), finding.mushaf.title);
  });
  return getFinding(id, user);
}

/** Menautkan kegiatan pembinaan ke temuan di dalam transaksi pemanggil. */
export async function linkCoaching(tx, findingId, activity, user, req) {
  await tx.$queryRaw`SELECT id FROM findings WHERE id = ${findingId} FOR UPDATE`;
  const finding = await load(tx, findingId);
  await requireVerifier(tx, finding, user);
  if (['BARU', 'DITUTUP'].includes(finding.status)) fail(409, 'Pembinaan hanya dapat ditautkan ke temuan yang sudah diverifikasi dan belum ditutup.');
  if (activity?.kind !== 'PEMBINAAN' || activity.status === 'DIBATALKAN') fail(422, 'Pilih kegiatan pembinaan yang masih aktif.');
  await tx.findingCoaching.createMany({ data: [{ finding_id: findingId, activity_id: activity.id }], skipDuplicates: true });
  await audit(tx, user, 'FINDING_COACHING_LINKED', SUBJECT, findingId, { activity_id: activity.id, note: activity.activity_no }, req);
}

export async function attachCoaching(id, { activity_id: activityId }, user, req) {
  await prisma.$transaction(async tx => linkCoaching(tx, id, await tx.supervisionActivity.findUnique({ where: { id: activityId } }), user, req));
  return getFinding(id, user);
}

// ---------------------------------------------------------------------------
// Rekomendasi sanksi
// ---------------------------------------------------------------------------
export async function proposeSanction(id, { form, reason }, user, req) {
  await withFinding(id, async (tx, finding) => {
    await requireVerifier(tx, finding, user);
    if (['BARU', 'DITUTUP'].includes(finding.status)) fail(409, 'Sanksi hanya dapat diusulkan untuk temuan yang sudah diverifikasi dan belum ditutup.');
    if (finding.sanctions.some(item => item.decision === 'MENUNGGU')) fail(409, 'Masih ada rekomendasi sanksi yang menunggu keputusan.');
    await tx.sanctionRecommendation.create({ data: { finding_id: id, form, reason, proposed_by_id: user.id } });
    await audit(tx, user, 'SANCTION_PROPOSED', SUBJECT, id, { form, note: reason }, req);
    await notify(tx, await headIds(tx), 'SANCTION_PROPOSED', `Rekomendasi sanksi menunggu keputusan: ${finding.finding_no}`, link(id), finding.mushaf.title);
  });
  return getFinding(id, user);
}

export async function decideSanction(id, sanctionId, { decision, note }, user, req) {
  requireRole(user, ['KEPALA_LPMQ']);
  forbidPemaraf(user, 'memutuskan rekomendasi sanksi');
  if (decision === 'DITOLAK' && !note) fail(422, 'Alasan penolakan wajib diisi.');
  await withFinding(id, async (tx, finding) => {
    const sanction = finding.sanctions.find(item => item.id === sanctionId);
    if (!sanction) fail(404, 'Rekomendasi sanksi tidak ditemukan.');
    if (sanction.decision !== 'MENUNGGU') fail(409, 'Rekomendasi sanksi sudah diputus.');
    await tx.sanctionRecommendation.update({ where: { id: sanctionId }, data: { decision, decision_note: note || null, decided_by_id: user.id, decided_at: new Date() } });
    await audit(tx, user, 'SANCTION_DECIDED', SUBJECT, id, { form: sanction.form, decision, note: note || null }, req);
    await notify(tx, [sanction.proposed_by_id], 'SANCTION_DECIDED', `Rekomendasi sanksi ${decision === 'DISETUJUI' ? 'disetujui' : 'ditolak'}: ${finding.finding_no}`, link(id), note);
  });
  return getFinding(id, user);
}

// ---------------------------------------------------------------------------
// Sisi penerbit: hanya temuan miliknya yang sudah dikirim, tanpa jejak aduan/pelapor maupun nama petugas
// ---------------------------------------------------------------------------
const publicFile = { orderBy: { created_at: 'asc' }, select: { id: true, file_id: true, file: { select: { file_name: true, mime_type: true } } } };
const publisherSelect = {
  id: true, finding_no: true, error_type: true, severity: true, surah: true, ayah: true, page: true, description: true, status: true,
  due_on: true, no_response: true, sent_at: true, closing_note: true, closed_at: true,
  mushaf: { select: { title: true, stt_number: true, print_year: true } },
  files: publicFile,
  responses: { orderBy: { sent_at: 'asc' }, select: { id: true, content: true, sent_at: true, recheck_result: true, files: publicFile } },
};
const ownFindings = user => {
  if (!user.publisherId) fail(403, 'Akun Anda belum terhubung ke penerbit.');
  return { publisher_id: user.publisherId, sent_at: { not: null } };
};

export async function listPublisherFindings(query, user) {
  const where = { ...ownFindings(user), ...(query.status && { status: query.status }) };
  const [total, rows] = await Promise.all([
    prisma.finding.count({ where }),
    prisma.finding.findMany({ where, orderBy: [{ sent_at: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.limit, take: query.limit, select: publisherSelect }),
  ]);
  return pageOf(rows, total, query);
}

export async function getPublisherFinding(id, user) {
  const finding = await prisma.finding.findFirst({ where: { id, ...ownFindings(user) }, select: publisherSelect });
  if (!finding) fail(404, 'Temuan tidak ditemukan.');
  return finding;
}

export async function respondFinding(id, { content, file_ids: fileIds }, user, req) {
  await getPublisherFinding(id, user);
  await withFinding(id, async (tx, finding) => {
    if (finding.status !== 'MENUNGGU_PENERBIT') fail(409, 'Temuan ini tidak sedang menunggu tanggapan Anda.');
    const ids = await ownedFileIds(tx, fileIds, user);
    await tx.findingResponse.create({ data: { finding_id: id, content, sent_by_id: user.id, files: { create: ids.map(file_id => ({ file_id })) } } });
    await tx.finding.update({ where: { id }, data: { status: 'DIPERIKSA_ULANG' } });
    await audit(tx, user, 'STATUS_TRANSITION', SUBJECT, id, { status: 'DIPERIKSA_ULANG', action: 'tanggapan' }, req, { status: finding.status });
    await notify(tx, verifierIds(finding), 'FINDING_RESPONDED', `Penerbit menanggapi temuan ${finding.finding_no}`, link(id), finding.mushaf.title);
  });
  return getPublisherFinding(id, user);
}

// ---------------------------------------------------------------------------
// Akses berkas & badge
// ---------------------------------------------------------------------------
export async function canReadSupervisionFile(fileId, user) {
  const [attachments, materials] = await Promise.all([
    prisma.supervisionFile.findMany({ where: { file_id: fileId }, include: { finding: true, response: { include: { finding: true } } } }),
    prisma.coachingMaterial.findMany({ where: { file_id: fileId }, select: { id: true } }),
  ]);
  if (!attachments.length && !materials.length) return false;
  if (user.roles.some(role => VIEW_ROLES.includes(role))) return true;
  if (user.publisherId && attachments.some(({ finding, response }) => [finding, response?.finding].some(item => item?.sent_at && item.publisher_id === user.publisherId))) return true;
  return materials.length > 0 && await prisma.supervisionParticipant.count({ where: {
    OR: [{ user_id: user.id }, ...(user.publisherId ? [{ publisher_id: user.publisherId }] : [])],
    activity: { status: { in: ['DISETUJUI', 'BERLANGSUNG', 'MENUNGGU_LAPORAN', 'SELESAI'] }, materials: { some: { material_id: { in: materials.map(item => item.id) } } } },
  } }) > 0;
}

/** Temuan yang menunggu tindakan pengguna sebagai verifikator. */
export const countFindingTasks = async user => prisma.finding.count({ where: {
  status: { in: ['BARU', 'TERVERIFIKASI', 'DIPERIKSA_ULANG'] },
  OR: [{ verifier_id: user.id }, { verifier_id: null, inspection: { activity: { members: { some: { user_id: user.id, role: 'KETUA' } } } } }],
} });
