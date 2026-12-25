import { prisma } from '../config/database.js';
import { fail, requireRole, registration, requireStatus, move, audit } from './workflow-utils.js';
import { queueItems, queuePagination } from './queue-utils.js';
import { calculateDueAt } from './sla.service.js';
import { getNextDocumentNumber } from './document-number.service.js';
import { normalizeSearch } from '../utils/search.js';

/**
 * Menandai setiap serah terima dengan jenis naskah fisiknya agar Distributor tahu sidang apa yang menyusul:
 * MASTER_AWAL (belum ada Surat Pengembalian), NASKAH_PERBAIKAN, atau NASKAH_DUMI menurut Surat Pengembalian
 * terakhir yang terbit sebelum BAST dibuat. tashih_stage mengikuti aturan yang sama dengan receiveHandover.
 */
export async function attachHandoverKind(handovers, db = prisma, registrationType = null) {
  const list = (Array.isArray(handovers) ? handovers : [handovers]).filter(Boolean);
  const regIds = [...new Set(list.map(h => h.registration_id).filter(Boolean))];
  const letters = regIds.length && db.officialDocument?.findMany
    ? await db.officialDocument.findMany({
        where: { registration_id: { in: regIds }, document_type: 'REVISION_RETURN_LETTER' },
        select: { registration_id: true, version: true, created_at: true, content_snapshot: true },
        orderBy: { created_at: 'asc' },
      })
    : [];
  const giverIds = [...new Set(list.map(h => h.from_user_id).filter(Boolean))];
  const giverRoles = giverIds.length && db.userRole?.findMany
    ? await db.userRole.findMany({ where: { user_id: { in: giverIds } }, select: { user_id: true, role: { select: { code: true } } } })
    : [];
  for (const h of list) {
    // Super Admin boleh mengerjakan tahap ini; yang ditulis adalah peran akun yang menyerahkan.
    // shortcut: memakai peran akun saat ini, simpan peran di BAST bila peran petugas sering berubah.
    const roles = giverRoles.filter(r => r.user_id === h.from_user_id).map(r => r.role.code);
    const [stageRole, stageLabel] = h.stage === 'ADMIN_TO_DISTRIBUTION' ? ['ADMIN_INTERNAL', 'Helper Admin'] : ['VERIFIKATOR', 'Verifikator'];
    h.giver_role = roles.includes('SUPERADMIN') && !roles.includes(stageRole) ? 'Super Admin' : stageLabel;
    const madeAt = new Date(h.created_at || h.handed_over_at || Date.now());
    const letter = letters.filter(l => l.registration_id === h.registration_id && new Date(l.created_at) <= madeAt).at(-1);
    if (!letter) {
      const isExtension = (h.registration?.registration_type || registrationType) === 'EXTENSION';
      h.manuscript_kind = 'MASTER_AWAL';
      h.revision_round = null;
      h.tashih_stage = isExtension ? 'DUMMY' : 'INITIAL';
    } else {
      const isDummy = letter.content_snapshot?.revision_kind === 'NASKAH_DUMI';
      h.manuscript_kind = isDummy ? 'NASKAH_DUMI' : 'NASKAH_PERBAIKAN';
      h.revision_round = Number(letter.content_snapshot?.revision_round ?? letter.version) || null;
      h.tashih_stage = isDummy ? 'DUMMY' : 'REVISION';
    }
  }
  return handovers;
}

/**
 * Verifikator mencatat penyerahan master fisik kepada Distributor (Langkah 7 SOP)
 * Prasyarat: Status registrasi PAYMENT_VERIFICATION dan pembayaran PNBP berstatus VERIFIED.
 */
export const createHandover = (registrationId, data, user, req) =>
  prisma.$transaction(async (tx) => {
    requireRole(user, ['VERIFIKATOR', 'SUPERADMIN']);
    const reg = await registration(tx, registrationId);
    requireStatus(reg, ['PAYMENT_VERIFICATION', 'PHYSICAL_HANDOVER_CORRECTION_REQUIRED']);
    if (reg.status === 'PHYSICAL_HANDOVER_CORRECTION_REQUIRED') {
      const previousHandover = await tx.physicalManuscriptHandover.findFirst({
        where: { registration_id: reg.id }, orderBy: { created_at: 'desc' }, select: { status: true },
      });
      if (previousHandover?.status !== 'RETURNED') fail(409, 'BAST pengganti hanya dapat dibuat setelah master fisik dikembalikan distributor.');
    }
    const isSuperAdmin = user.roles.includes('SUPERADMIN') || user.role === 'SUPERADMIN';
    if (reg.core_team_number && !isSuperAdmin && user.id !== reg.core_verifier_id) fail(403, 'Hanya verifikator tim inti pengajuan ini yang dapat membuat BAST.');
    if (reg.core_team_number && !isSuperAdmin && data.to_user_id && data.to_user_id !== reg.core_distributor_id) fail(400, 'BAST harus ditujukan kepada distributor tim inti pengajuan ini.');
    const distributorId = reg.core_distributor_id || data.to_user_id;
    if (!distributorId) fail(409, 'Distributor tim inti belum ditetapkan untuk pengajuan ini. Hubungi administrator.');
    if (!reg.core_team_number && !isSuperAdmin) {
      const latestAssignment = await tx.verificationAssignment.findFirst({
        where: { registration_id: reg.id }, orderBy: { assigned_at: 'desc' }, select: { verifier_id: true },
      });
      if (latestAssignment?.verifier_id !== user.id) fail(403, 'Hanya verifikator yang ditugaskan pada pengajuan ini yang dapat menyerahkan master fisik.');
    }

    // Validasi kelunasan PNBP
    const payment = await tx.paymentRecord.findFirst({
      where: { registration_id: reg.id },
      orderBy: { created_at: 'desc' },
    });

    if (!payment || payment.status !== 'VERIFIED') {
      fail(
        409,
        'Master fisik belum dapat diserahkan kepada Distributor karena pembayaran PNBP belum diverifikasi sah (LUNAS).'
      );
    }

    // Cek apakah ada handover yang sedang PENDING
    const existingPending = await tx.physicalManuscriptHandover.findFirst({
      where: { registration_id: reg.id, status: 'PENDING' },
    });

    if (existingPending) {
      fail(
        409,
        'Pengajuan ini sudah memiliki catatan serah-terima fisik yang sedang menunggu konfirmasi penerimaan oleh Distributor.'
      );
    }

    // Validasi petugas penerima (wajib aktif dan berstatus DISTRIBUTOR)
    const receiver = await tx.user.findUnique({
      where: { id: distributorId },
      include: { roles: { include: { role: true } } },
    });

    if (!receiver || receiver.status !== 'ACTIVE') {
      fail(404, 'Petugas Distributor penerima tidak ditemukan atau akun sedang tidak aktif.');
    }

    const receiverRoles = receiver.roles.map((ur) => ur.role.code);
    if (!receiverRoles.includes('DISTRIBUTOR')) {
      fail(400, 'Pengguna penerima yang dipilih bukan petugas dengan kewenangan Distributor.');
    }

    // Nomor Berita Acara Serah Terima (BAST) Fisik
    const receiptNo = await getNextDocumentNumber(tx, 'BERITA_ACARA_SERAH_TERIMA');

    const handover = await tx.physicalManuscriptHandover.create({
      data: {
        registration_id: reg.id,
        from_user_id: user.id,
        to_user_id: distributorId,
        stage: 'VERIFICATION_TO_DISTRIBUTION',
        receipt_no: receiptNo,
        condition: data.condition || 'BAIK',
        volume_count: Number(data.volume_count) || 30,
        handed_over_at: new Date(),
        notes: data.notes?.trim() || null,
        status: 'PENDING',
      },
    });

    // Pindahkan status registrasi ke WAITING_DISTRIBUTOR_RECEIPT
    await move(
      tx,
      reg,
      'WAITING_DISTRIBUTOR_RECEIPT',
      user,
      `Master fisik print-out naskah diserahkan kepada Distributor (${receiver.name})`,
      req
    );
    if (reg.revision_source === 'PHYSICAL_HANDOVER') {
      await tx.registration.update({ where: { id: reg.id }, data: { revision_source: null } });
    }

    // Notifikasi in-app kepada Distributor penerima
    await tx.notification.create({
      data: {
        user_id: distributorId,
        registration_id: reg.id,
        type: 'HANDOVER_PENDING',
        title: 'Master Fisik Menunggu Konfirmasi Diterima',
        payload: {
          handover_id: handover.id,
          registration_no: reg.registration_no,
          message: `Master fisik mushaf untuk pengajuan ${reg.registration_no} telah diserahkan oleh Verifikator. Silakan periksa kelengkapan naskah fisik dan konfirmasi penerimaan.`,
          link: `/internal/distributions/handover?tab=PENDING&handover_id=${handover.id}`,
        },
      },
    });

    await audit(tx, user, 'CREATE_PHYSICAL_HANDOVER', 'PhysicalManuscriptHandover', handover.id, handover, req);

    return {
      handover,
      registration: await tx.registration.findUnique({ where: { id: reg.id } }),
    };
  }, { isolationLevel: 'ReadCommitted' });

/**
 * Distributor mengonfirmasi penerimaan master fisik di loket pentashihan (Langkah 8 SOP)
 * Menetapkan tenggat waktu pentashihan dan memindahkan status ke WAITING_DISTRIBUTION.
 */
export const receiveHandover = (handoverId, data, user, req) =>
  prisma.$transaction(async (tx) => {
    requireRole(user, ['DISTRIBUTOR', 'SUPERADMIN']);

    const handover = await tx.physicalManuscriptHandover.findUnique({
      where: { id: handoverId },
    });

    if (!handover) {
      fail(404, 'Catatan serah-terima fisik tidak ditemukan.');
    }

    if (handover.status !== 'PENDING') {
      fail(
        409,
        'Serah-terima master fisik ini sudah diproses sebelumnya. Muat ulang halaman untuk melihat status terbaru.'
      );
    }

    // Pastikan hak akses distributor penerima (Super Admin berwenang melakukan intervensi/penerimaan)
    const isSuperAdmin = user.roles?.includes('SUPERADMIN') || user.role === 'SUPERADMIN';
    if (handover.to_user_id !== user.id && !isSuperAdmin) {
      fail(403, 'Anda bukan petugas Distributor tujuan serah-terima ini.');
    }

    const reg = await registration(tx, handover.registration_id);
    requireStatus(reg, ['WAITING_DISTRIBUTOR_RECEIPT']);

    const previousAssignment = await tx.assignment.findFirst({
      where: { registration_id: reg.id }, orderBy: { iteration: 'desc' }, select: { id: true },
    });
    const lastRevLetter = await tx.officialDocument?.findFirst({
      where: { registration_id: reg.id, document_type: 'REVISION_RETURN_LETTER' },
      orderBy: { created_at: 'desc' },
    });
    const isDummyRevision = lastRevLetter?.content_snapshot?.revision_kind === 'NASKAH_DUMI';
    const stage = isDummyRevision
      ? 'DUMMY'
      : previousAssignment
      ? 'REVISION'
      : reg.registration_type === 'EXTENSION'
      ? 'DUMMY'
      : 'INITIAL';
    const receivedAt = new Date();
    const tashihDueAt = await calculateDueAt(tx, receivedAt, Number(reg.fee_sla_snapshot?.[`sla_${stage.toLowerCase()}_days`]));

    const updatedHandover = await tx.physicalManuscriptHandover.update({
      where: { id: handoverId },
      data: {
        status: 'RECEIVED',
        received_at: receivedAt,
        condition: data.condition || handover.condition,
        volume_count: Number(data.volume_count) || handover.volume_count,
        tashih_due_at: tashihDueAt,
        notes: data.notes?.trim()
          ? (handover.notes ? `${handover.notes}\n[Distributor]: ${data.notes.trim()}` : data.notes.trim())
          : handover.notes,
      },
    });

    // Pindahkan status registrasi ke WAITING_DISTRIBUTION
    await move(
      tx,
      reg,
      'WAITING_DISTRIBUTION',
      user,
      'Master fisik resmi diterima oleh Distributor; naskah siap diagendakan untuk sidang tim pentashih',
      req
    );

    // Kirim notifikasi ke Verifikator penyerah
    await tx.notification.create({
      data: {
        user_id: handover.from_user_id,
        registration_id: reg.id,
        type: 'HANDOVER_RECEIVED',
        title: 'Master Fisik Resmi Diterima Distributor',
        payload: {
          message: `Master fisik naskah ${reg.registration_no} telah resmi diterima oleh Distributor. Tahap Verifikasi selesai.`,
        },
      },
    });

    // Kirim notifikasi ke Penerbit pemilik
    const publisher = await tx.publisher.findUnique({
      where: { id: reg.publisher_id },
      include: { user: true },
    });
    if (publisher?.user_id) {
      await tx.notification.create({
        data: {
          user_id: publisher.user_id,
          registration_id: reg.id,
          type: 'HANDOVER_RECEIVED',
          title: 'Master Fisik Diterima di Meja Pentashihan',
          payload: {
            message: `Master fisik mushaf untuk pendaftaran ${reg.registration_no} telah diterima oleh tim Distributor Pentashihan. Naskah Anda kini memasuki tahapan sidang pentashihan.`,
          },
        },
      });
    }

    await audit(tx, user, 'RECEIVE_PHYSICAL_HANDOVER', 'PhysicalManuscriptHandover', handover.id, updatedHandover, req);

    return {
      handover: updatedHandover,
      registration: await tx.registration.findUnique({ where: { id: reg.id } }),
    };
  }, { isolationLevel: 'ReadCommitted' });

/**
 * Distributor mengembalikan master fisik karena cacat/rusak/juz tidak lengkap
 */
export const returnHandover = (handoverId, data, user, req) =>
  prisma.$transaction(async (tx) => {
    requireRole(user, ['DISTRIBUTOR', 'SUPERADMIN']);

    const handover = await tx.physicalManuscriptHandover.findUnique({
      where: { id: handoverId },
    });

    if (!handover) {
      fail(404, 'Catatan serah-terima fisik tidak ditemukan.');
    }

    if (handover.status !== 'PENDING') {
      fail(409, 'Serah-terima master fisik ini sudah tidak dalam status menunggu konfirmasi.');
    }

    // Pastikan hak akses distributor penerima (Super Admin berwenang melakukan intervensi/penerimaan)
    const isSuperAdmin = user.roles?.includes('SUPERADMIN') || user.role === 'SUPERADMIN';
    if (handover.to_user_id !== user.id && !isSuperAdmin) {
      fail(403, 'Anda bukan petugas Distributor tujuan serah-terima ini.');
    }

    const reg = await registration(tx, handover.registration_id);
    requireStatus(reg, ['WAITING_DISTRIBUTOR_RECEIPT']);

    const updatedHandover = await tx.physicalManuscriptHandover.update({
      where: { id: handoverId },
      data: {
        status: 'RETURNED',
        notes: handover.notes
          ? `${handover.notes}\n[DIKEMBALIKAN DISTRIBUTOR]: ${data.reason.trim()}`
          : `[DIKEMBALIKAN DISTRIBUTOR]: ${data.reason.trim()}`,
      },
    });

    // Pindahkan status registrasi kembali ke REVISION_REQUIRED
    await move(
      tx,
      reg,
      'PHYSICAL_HANDOVER_CORRECTION_REQUIRED',
      user,
      `Master fisik dikembalikan oleh Distributor: ${data.reason.trim()}`,
      req
    );

    await tx.registration.update({
      where: { id: reg.id },
      data: { revision_source: 'PHYSICAL_HANDOVER' },
    });

    const verificationAssignment = await tx.verificationAssignment.findFirst({
      where: { registration_id: reg.id },
      orderBy: { assigned_at: 'desc' },
      select: { id: true },
    });

    // Notifikasi ke verifikator
    await tx.notification.create({
      data: {
        user_id: handover.from_user_id,
        registration_id: reg.id,
        type: 'HANDOVER_RETURNED',
        title: 'Master Fisik Dikembalikan Distributor',
        payload: {
          message: `Master fisik untuk ${reg.registration_no} dikembalikan oleh Distributor dengan alasan: ${data.reason.trim()}`,
          ...(verificationAssignment ? {
            assignment_id: verificationAssignment.id,
            link: `/internal/verifications/${verificationAssignment.id}`,
          } : {}),
        },
      },
    });

    await audit(tx, user, 'RETURN_PHYSICAL_HANDOVER', 'PhysicalManuscriptHandover', handover.id, updatedHandover, req);

    return {
      handover: updatedHandover,
      registration: await tx.registration.findUnique({ where: { id: reg.id } }),
    };
  }, { isolationLevel: 'ReadCommitted' });

/**
 * Mengambil detail satu record serah-terima fisik
 */
export const getHandoverDetail = async (handoverId, user) => {
  const handover = await prisma.physicalManuscriptHandover.findUnique({
    where: { id: handoverId },
    include: {
      from_user: { select: { id: true, name: true, nip: true } },
      to_user: { select: { id: true, name: true, nip: true } },
      registration: {
        include: {
          publisher: { select: { id: true, legal_name: true, entity_type: true } },
          service_type: { include: { category: true } },
        },
      },
    },
  });

  if (!handover) {
    fail(404, 'Catatan serah-terima fisik tidak ditemukan.');
  }

  const isInternal = user.roles.some((r) =>
    ['DISTRIBUTOR', 'VERIFIKATOR', 'KEPALA_LPMQ', 'SUPERADMIN'].includes(r)
  );
  const isOwner = user.roles.includes('PENERBIT') && user.publisherId === handover.registration.publisher_id;

  if (!isInternal && !isOwner) {
    fail(403, 'Akses ditolak.');
  }
  if (!isOwner && !user.roles.some(role => ['KEPALA_LPMQ', 'SUPERADMIN'].includes(role))
    && ![handover.from_user_id, handover.to_user_id].includes(user.id)) {
    fail(403, 'Serah-terima ini bukan tugas Anda.');
  }

  return attachHandoverKind(handover);
};

/**
 * Mengambil daftar riwayat serah-terima fisik untuk satu registrasi
 */
export const getRegistrationHandovers = async (registrationId, user) => {
  const reg = await prisma.registration.findUnique({
    where: { id: registrationId },
  });

  if (!reg) {
    fail(404, 'Pengajuan tidak ditemukan.');
  }

  const isInternal = user.roles.some((r) =>
    ['DISTRIBUTOR', 'VERIFIKATOR', 'KEPALA_LPMQ', 'SUPERADMIN'].includes(r)
  );
  const isOwner = user.roles.includes('PENERBIT') && user.publisherId === reg.publisher_id;

  if (!isInternal && !isOwner) {
    fail(403, 'Akses ditolak.');
  }
  const canSeeAll = isOwner || user.roles.some(role => ['KEPALA_LPMQ', 'SUPERADMIN'].includes(role));
  const handovers = await prisma.physicalManuscriptHandover.findMany({
    where: {
      registration_id: registrationId,
      ...(!canSeeAll ? { OR: [{ from_user_id: user.id }, { to_user_id: user.id }] } : {}),
    },
    orderBy: { created_at: 'desc' },
    include: {
      from_user: { select: { id: true, name: true, nip: true } },
      to_user: { select: { id: true, name: true, nip: true } },
    },
  });

  return attachHandoverKind(handovers, prisma, reg.registration_type);
};

/**
 * Antrean serah-terima fisik untuk Distributor dan Verifikator
 */
// Filter antrean serah-terima fisik; dipakai bersama oleh daftar antrean dan badge sidebar.
export const buildHandoverWhere = (query, user) => {
  const where = {};
  if (!user.roles.some(role => ['KEPALA_LPMQ', 'SUPERADMIN'].includes(role))) {
    if (user.roles.includes('DISTRIBUTOR')) where.to_user_id = user.id;
    else if (user.roles.includes('VERIFIKATOR')) where.from_user_id = user.id;
  }

  if (query.status) {
    where.status = query.status;
  }

  if (query.stage) {
    where.stage = query.stage;
  }
  if (query.registration_id) {
    where.registration_id = query.registration_id;
  }

  // Jika my_tasks aktif atau role utama Distributor
  if (query.my_tasks === true || query.my_tasks === 'true') {
    if (user.roles.includes('DISTRIBUTOR')) {
      where.to_user_id = user.id;
    } else if (user.roles.includes('VERIFIKATOR')) {
      where.from_user_id = user.id;
    }
  }

  const cleanSearch = normalizeSearch(query.search);
  if (cleanSearch) {
    const searchOr = [
      { receipt_no: { contains: cleanSearch } },
      { registration: { registration_no: { contains: cleanSearch } } },
      { registration: { title: { contains: cleanSearch } } },
      { registration: { publisher: { legal_name: { contains: cleanSearch } } } },
      { registration: { service_type: { name: { contains: cleanSearch } } } },
      { registration: { manuscripts: { some: { title: { contains: cleanSearch } } } } },
      { registration: { official_documents: { some: { document_no: { contains: cleanSearch } } } } },
      { from_user: { name: { contains: cleanSearch } } },
      { to_user: { is: { name: { contains: cleanSearch } } } },
    ];
    where.AND = [...(Array.isArray(where.AND) ? where.AND : []), { OR: searchOr }];
  }
  return where;
};

export const listHandovers = async (query, user) => {
  requireRole(user, ['DISTRIBUTOR', 'VERIFIKATOR', 'KEPALA_LPMQ', 'SUPERADMIN', 'ADMIN_INTERNAL']);

  const { page, limit, skip } = queuePagination(query);
  const where = buildHandoverWhere(query, user);

  const [total, items] = await Promise.all([
    prisma.physicalManuscriptHandover.count({ where }),
    prisma.physicalManuscriptHandover.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ created_at: query.status === 'RECEIVED' || query.status === 'RETURNED' ? 'desc' : 'asc' }, { id: 'asc' }],
      include: {
        from_user: { select: { id: true, name: true, nip: true } },
        to_user: { select: { id: true, name: true, nip: true } },
        registration: {
          select: {
            id: true,
            registration_no: true,
            title: true,
            status: true,
            // Jenis pendaftaran menentukan tahap penugasan (Perpanjangan langsung ke Dumi).
            registration_type: true,
            fee_sla_snapshot: true,
            publisher: { select: { id: true, legal_name: true } },
            service_type: { select: { id: true, name: true } },
          },
        },
      },
    }),
  ]);
  await attachHandoverKind(items);

  return {
    items: queueItems(items, item => item.created_at, skip, !['RECEIVED', 'RETURNED'].includes(query.status)),
    pagination: {
      page,
      limit,
      total,
      total_pages: Math.ceil(total / limit),
      totalPages: Math.ceil(total / limit),
    },
  };
};

/**
 * Mengambil daftar petugas Distributor aktif (untuk pilihan dropdown Verifikator)
 */
export const listDistributors = async () => {
  const distributors = await prisma.user.findMany({
    where: {
      status: 'ACTIVE',
      roles: {
        some: {
          role: { code: 'DISTRIBUTOR' },
        },
      },
    },
    select: {
      id: true,
      name: true,
      nip: true,
      email: true,
    },
    orderBy: { name: 'asc' },
  });

  return distributors;
};

