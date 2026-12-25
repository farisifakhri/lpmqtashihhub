import { prisma } from '../config/database.js';
import { archiveVerificationPdf, cleanupGeneratedFiles, dispositionTeamSnapshot } from './verification-document-pdf.service.js';
import { audit, fail, move, registration, requireOwner, requireRole, requireStatus } from './workflow-utils.js';
import { queueItems } from './queue-utils.js';
import { parafProgress, pemarafGateActive } from './paraf.service.js';
import {
  buildUnassignedVerificationWhere
} from './queue-filters.js';
import { calculateDueAt, workingCalendar } from './sla.service.js';
import { VERIFICATION_SLA_TARGET_MINUTES } from './verification-sla.service.js';
import { getNextDispositionNumber, getNextDispositionNumberPreview, getNextDocumentNumber } from './document-number.service.js';
import { allocateCoreTeam, consumeRotationTurn, teamSnapshotForVerifier } from './core-team.service.js';
import { getNipSearchVariants, normalizeSearch } from '../utils/search.js';

const transactionOptions = { isolationLevel: 'ReadCommitted' };

export const declarePhysicalMaster = (id, data, user, req) => prisma.$transaction(async tx => {
  const reg = await registration(tx, id);
  requireOwner(reg, user);
  requireStatus(reg, ['DRAFT', 'READY_FOR_VERIFICATION', 'REVISION_REQUIRED']);
  const previous = await tx.physicalMasterIntake.findUnique({ where: { registration_id: id } });
  if (previous?.status === 'RECEIVED') fail(409, 'Master fisik sudah diterima LPMQ. Hubungi petugas bila data tanda terima perlu diperbaiki.');

  const values = {
    format: data.format,
    binding_method: data.binding_method,
    volume_count: data.volume_count,
    sent_at: data.sent_at ? new Date(data.sent_at) : null,
    delivery_method: data.delivery_method || null,
    notes: data.notes || null,
    status: 'PENDING',
    received_by_id: null,
    received_at: null,
    condition: null,
    receipt_no: null,
  };
  const intake = previous
    ? await tx.physicalMasterIntake.update({ where: { registration_id: id }, data: values })
    : await tx.physicalMasterIntake.create({ data: { registration_id: id, ...values } });
  await audit(tx, user, 'DECLARE_PHYSICAL_MASTER', 'PhysicalMasterIntake', intake.id, intake, req, previous);
  return intake;
}, transactionOptions);

export const receivePhysicalMaster = async (id, data, user, req) => {
  try {
    return await prisma.$transaction(async tx => {
      requireRole(user, ['ADMIN_INTERNAL', 'SUPERADMIN']);
      const reg = await registration(tx, id);
      requireStatus(reg, ['READY_FOR_VERIFICATION', 'REVISION_REQUIRED']);
      // Penerbit wajib mengonfirmasi pengiriman dulu (kurir + resi, atau LOKET_LPMQ untuk antar langsung).
      if (reg.physical_dispatch_status !== 'DISPATCHED') {
        fail(409, 'Penerbit belum mengonfirmasi pengiriman master fisik. Minta penerbit mengisi kurir dan nomor resi (atau pilih Antar ke Loket LPMQ) di portal sebelum diterima.');
      }
      let previous = await tx.physicalMasterIntake.findUnique({ where: { registration_id: id } });
      if (!previous) {
        // Data lama: dispatch tercatat tetapi baris intake belum ada.
        previous = await tx.physicalMasterIntake.create({
          data: {
            registration_id: id,
            format: 'A4',
            binding_method: 'PER_JUZ',
            volume_count: data.volume_count || 30,
            status: 'PENDING',
            sent_at: reg.dispatch_date || new Date(),
            delivery_method: reg.dispatch_courier || 'LOKET_LPMQ',
          },
        });
      }
      if (previous.status !== 'PENDING' && previous.status !== 'RETURNED') {
        fail(409, 'Penerimaan master ini sudah diputuskan. Muat ulang status sebelum mencoba lagi.');
      }
      if (data.decision === 'RECEIVED' && previous.volume_count && data.volume_count !== previous.volume_count && previous.status !== 'RETURNED') {
        fail(409, 'Jumlah jilid yang diterima berbeda dari deklarasi penerbit. Kembalikan master dengan alasan agar penerbit memperbaiki deklarasi.');
      }
      const intake = await tx.physicalMasterIntake.update({
        where: { registration_id: id },
        data: {
          status: data.decision,
          received_by_id: user.id,
          received_at: data.decision === 'RECEIVED' ? new Date() : null,
          condition: data.condition,
          // Nomor urut dinas diterbitkan server (bukan isian petugas) agar berurutan dan tidak bentrok.
          receipt_no: data.decision === 'RECEIVED' ? await getNextDocumentNumber(tx, 'TANDA_TERIMA_MASTER_FISIK') : null,
          volume_count: data.volume_count || previous.volume_count,
          notes: data.notes || null,
        },
      });

      if (data.decision === 'RETURNED') {
        if (reg.status !== 'REVISION_REQUIRED') {
          await move(tx, reg, 'REVISION_REQUIRED', user, data.notes || 'Master fisik dikembalikan di LPMQ', req);
        }
        await tx.registration.update({
          where: { id: reg.id },
          data: { revision_source: 'PHYSICAL_MASTER' },
        });
      } else if (data.decision === 'RECEIVED' && reg.status === 'REVISION_REQUIRED') {
        if (reg.revision_source === 'PHYSICAL_MASTER') {
          await move(tx, reg, 'READY_FOR_VERIFICATION', user, 'Perbaikan master fisik diterima di LPMQ', req);
          await tx.registration.update({
            where: { id: reg.id },
            data: { revision_source: null },
          });
        } else {
          // Naskah perbaikan / dumi dari pentashihan (RF-DIST-00)
          const payment = await tx.paymentRecord.findFirst({
            where: { registration_id: reg.id, status: 'VERIFIED' },
          });
          const distributorId = reg.core_distributor_id;
          if (payment && distributorId) {
            const receiptNo = await getNextDocumentNumber(tx, 'BERITA_ACARA_SERAH_TERIMA');
            const handover = await tx.physicalManuscriptHandover.create({
              data: {
                registration_id: reg.id,
                from_user_id: user.id,
                to_user_id: distributorId,
                // Naskah perbaikan/dumi diserahkan Helper Admin, bukan verifikator.
                stage: 'ADMIN_TO_DISTRIBUTION',
                receipt_no: receiptNo,
                condition: data.condition || 'BAIK',
                volume_count: Number(data.volume_count) || 30,
                handed_over_at: new Date(),
                notes: data.notes?.trim() || null,
                status: 'PENDING',
              },
            });

            await move(
              tx,
              reg,
              'WAITING_DISTRIBUTOR_RECEIPT',
              user,
              `Naskah fisik perbaikan/dumi diterima Helper Admin (${user.name}) dan diserahkan kepada Distributor`,
              req
            );

            await tx.registration.update({
              where: { id: reg.id },
              data: { revision_source: null },
            });

            await tx.notification.create({
              data: {
                user_id: distributorId,
                registration_id: reg.id,
                type: 'HANDOVER_PENDING',
                title: 'Naskah Fisik Perbaikan/Dumi Menunggu Diterima di Meja Pentashihan',
                payload: {
                  handover_id: handover.id,
                  registration_no: reg.registration_no,
                  message: `Naskah fisik perbaikan/dumi untuk pengajuan ${reg.registration_no} telah diterima Helper Admin dan diserahkan kepada Anda. Silakan konfirmasi penerimaan fisik.`,
                  link: `/internal/distributions/handover?tab=PENDING&handover_id=${handover.id}`,
                },
              },
            });
          }
        }
      }

      await audit(tx, user, data.decision === 'RECEIVED' ? 'RECEIVE_PHYSICAL_MASTER' : 'RETURN_PHYSICAL_MASTER', 'PhysicalMasterIntake', intake.id,
        { ...intake, dispatch_courier: reg.dispatch_courier, dispatch_tracking_no: reg.dispatch_tracking_no }, req, previous);
      const publisher = await tx.publisher.findUnique({ where: { id: reg.publisher_id }, select: { user_id: true } });
      if (publisher?.user_id) await tx.notification.create({ data: {
        user_id: publisher.user_id,
        registration_id: id,
        type: 'PHYSICAL_MASTER_STATUS',
        title: data.decision === 'RECEIVED' ? 'Master fisik telah diterima LPMQ' : 'Master fisik perlu diperbaiki',
        payload: { status: data.decision, receipt_no: intake.receipt_no, notes: intake.notes },
      } });

      // Notifikasi kepada Helper Admin untuk penugasan verifikator (hanya pada tahap verifikasi awal)
      if (data.decision === 'RECEIVED' && reg.status === 'READY_FOR_VERIFICATION') {
        const assignmentAdmins = await tx.user.findMany({
          where: {
            status: 'ACTIVE',
            roles: { some: { role: { code: 'ADMIN_INTERNAL' } } },
          },
          select: { id: true },
        });
        const receivedAt = intake.received_at ? new Date(intake.received_at).toISOString() : new Date().toISOString();
        for (const k of assignmentAdmins) {
          const existing = await tx.notification.findFirst({
            where: {
              user_id: k.id,
              registration_id: id,
              type: 'VERIFICATION_ASSIGNMENT_REQUIRED',
            },
          });
          if (!existing) {
            await tx.notification.create({
              data: {
                user_id: k.id,
                registration_id: id,
                type: 'VERIFICATION_ASSIGNMENT_REQUIRED',
                title: `Master fisik diterima — Siap ditugaskan verifikasi: ${reg.registration_no}`,
                payload: {
                  registration_id: id,
                  registration_no: reg.registration_no,
                  receipt_no: intake.receipt_no,
                  received_at: receivedAt,
                  title: reg.title,
                  link: '/internal/verifications?tab=NEED_ASSIGNMENT',
                },
              },
            });
          }
        }
      }

      return intake;
    }, transactionOptions);
  } catch (error) {
    if (error.code === 'P2002') fail(409, 'Nomor tanda terima sudah digunakan. Masukkan nomor resmi yang berbeda.');
    throw error;
  }
};

export const createVerificationAssignment = async (id, data, user, req) => {
  const createdFiles = [];
  try {
    return await prisma.$transaction(async tx => {
      requireRole(user, ['ADMIN_INTERNAL', 'SUPERADMIN']);
      await tx.$queryRaw`SELECT id, status FROM registrations WHERE id = ${id} FOR UPDATE`;
      let reg = await registration(tx, id);
      requireStatus(reg, ['READY_FOR_VERIFICATION']);
      const intake = await tx.physicalMasterIntake.findUnique({ where: { registration_id: id } });
      if (intake?.status !== 'RECEIVED' || !intake.receipt_no) {
        fail(409, 'Master fisik belum diterima dan diberi nomor tanda terima. Selesaikan penerimaan sebelum menugaskan verifikator.');
      }
      const active = await tx.verificationAssignment.count({
        where: {
          registration_id: id,
          status: { in: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_APPROVAL', 'WAITING_SIGNATURE', 'READY_TO_SEND'] },
        },
      });
      if (active) fail(409, 'Pengajuan sudah ditugaskan oleh pengguna lain. Muat ulang antrean untuk melihat penugasan terbaru.');
      // Tim inti dipilih saat verifikator ditugaskan, urut giliran 1..N, agar rotasi tidak loncat
      // karena naskah yang dikirim lebih dulu belum tentu lebih dulu siap ditugaskan.
      if (!reg.core_team_number && await allocateCoreTeam(tx, id, user, req)) reg = await registration(tx, id);
      if (!reg.core_team_number && !data.verifier_id) fail(400, 'Tim inti belum tersedia; pilih verifikator.');
      // Verifikator tim inti hanya default; Helper Admin/Super Admin boleh memilih verifikator aktif lain (issue log #21).
      const targetVerifierId = data.verifier_id || reg.core_verifier_id;
      const verifier = await tx.user.findUnique({
        where: { id: targetVerifierId },
        include: { roles: { include: { role: true } } },
      });
      if (!verifier || verifier.status !== 'ACTIVE' || !verifier.roles.some(item => ['VERIFIKATOR', 'VERIFICATOR', 'ADMIN_INTERNAL', 'SUPERADMIN'].includes(item.role.code))) {
        fail(400, 'Pilih pengguna aktif dengan peran Verifikator.');
      }
      if (targetVerifierId !== reg.core_verifier_id) {
        // Memilih verifikator berarti memilih timnya: distributor dan dokumentator ikut tim yang sama,
        // agar satu pengajuan tidak dipegang anggota dari tim berbeda.
        const team = await teamSnapshotForVerifier(tx, targetVerifierId);
        if (!team && reg.core_team_number) {
          fail(400, 'Pilih verifikator yang terdaftar pada roster tim inti agar verifikator, distributor, dan dokumentator tetap satu tim.');
        }
        await tx.registration.update({
          where: { id },
          data: team || { core_verifier_id: targetVerifierId },
        });
        // Pilihan manual tidak menggeser pointer ke tim terpilih, agar urutan tim tetap 1..N.
        if (!reg.core_team_number) await consumeRotationTurn(tx);
      }
      const assignedAt = new Date();
      const notaNo = await getNextDispositionNumber(tx, assignedAt);
      const dueAt = await calculateDueAt(tx, assignedAt, 2);
      const team = await dispositionTeamSnapshot(tx, id);
      const previousNota = await tx.verificationDocument.findFirst({
        where: { registration_id: id, document_type: 'NOTA_DINAS_VERIFIKASI' },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const assignment = await tx.verificationAssignment.create({ data: {
        registration_id: id,
        verifier_id: verifier.id,
        assigned_by_id: user.id,
        assigned_at: assignedAt,
        due_at: dueAt,
        assignment_notes: data.notes || null,
        status: 'ASSIGNED',
      } });
      const document = await tx.verificationDocument.create({ data: {
        registration_id: id,
        assignment_id: assignment.id,
        document_type: 'NOTA_DINAS_VERIFIKASI',
        document_no: notaNo,
        version: (previousNota?.version || 0) + 1,
        status: 'ISSUED',
        created_by_id: user.id,
        approved_by_id: user.id,
        approved_at: assignedAt,
        content_snapshot: {
          registration_no: reg.registration_no,
          title: reg.title,
          verifier_id: verifier.id,
          verifier_name: verifier.name,
          ...team,
          assigned_by_id: user.id,
          assigned_by_name: user.name,
          physical_receipt_no: intake.receipt_no,
          volume_count: intake.volume_count,
          assigned_at: assignedAt.toISOString(),
          due_at: dueAt.toISOString(),
          notes: data.notes || null,
        },
      } });
      const fileId = await archiveVerificationPdf(tx, document, user, assignedAt, createdFiles);
      const issuedDocument = await tx.verificationDocument.update({ where: { id: document.id }, data: { file_id: fileId } });
      await move(tx, reg, 'VERIFICATION_ASSIGNED', user, `Nota Dinas ${notaNo} diterbitkan untuk ${verifier.name}`, req);
      await audit(tx, user, 'CREATE_VERIFICATION_ASSIGNMENT', 'VerificationAssignment', assignment.id, assignment, req);
      await audit(tx, user, 'APPROVE_INTERNAL_VERIFICATION_MEMO', 'VerificationDocument', document.id, { file_id: fileId, approved_at: assignedAt }, req);
      await tx.notification.create({ data: {
        user_id: verifier.id,
        registration_id: id,
        type: 'ASSIGNMENT',
        title: `Penugasan verifikasi ${reg.registration_no}`,
        payload: {
          assignment_id: assignment.id,
          link: `/internal/verifications/${assignment.id}`,
          nota_no: notaNo,
          assigned_at: assignedAt.toISOString(),
          due_at: dueAt.toISOString(),
        },
      } });
      return { assignment, nota_dinas: issuedDocument };
    }, transactionOptions);
  } catch (error) {
    await cleanupGeneratedFiles(createdFiles);
    if (error.code === 'P2002') fail(409, 'Penerbitan disposisi berbenturan dengan transaksi lain. Muat ulang data dan coba lagi.');
    throw error;
  }
};

export const getDispositionNumberPreview = async user => {
  requireRole(user, ['ADMIN_INTERNAL', 'SUPERADMIN']);
  const issuedAt = new Date();
  return {
    document_no: await getNextDispositionNumberPreview(prisma, issuedAt),
    issued_at: issuedAt.toISOString(),
    is_preview: true,
  };
};

export const getRegistrationReceipt = async (id, user) => {
  const reg = await prisma.registration.findUnique({
    where: { id },
    select: {
      id: true, registration_no: true, publisher_id: true, title: true, status: true, fee_sla_snapshot: true,
      publisher: { select: { legal_name: true } },
      service_type: { select: { name: true } },
      manuscript_files: { select: { type: true, version: true, created_at: true } },
      physical_master_intake: { select: { status: true, format: true, binding_method: true, volume_count: true, receipt_no: true, received_at: true } },
    },
  });
  if (!reg) fail(404, 'Pengajuan tidak ditemukan.');
  if (!user.roles.includes('SUPERADMIN') && !user.roles.includes('KEPALA_LPMQ') && !user.roles.includes('ADMIN_INTERNAL') && reg.publisher_id !== user.publisherId) {
    fail(403, 'Bukti pendaftaran hanya dapat dilihat oleh penerbit pemilik atau Kepala LPMQ.');
  }
  if (reg.status === 'DRAFT') fail(409, 'Bukti pendaftaran tersedia setelah pengajuan dikirim.');
  return {
    registration_no: reg.registration_no,
    publisher: reg.publisher.legal_name,
    service: reg.service_type.name,
    title: reg.title,
    submitted_at: reg.fee_sla_snapshot?.submitted_at || null,
    status: reg.status,
    digital_documents: reg.manuscript_files,
    physical_master: reg.physical_master_intake || { status: 'NOT_DECLARED' },
  };
};

export const getPhysicalMasterReceipt = async (id, user, receivedAt = null) => {
  const reg = await prisma.registration.findUnique({
    where: { id },
    select: {
      id: true, registration_no: true, publisher_id: true, title: true,
      dispatch_courier: true, dispatch_tracking_no: true,
      publisher: { select: { legal_name: true } },
      service_type: { select: { name: true } },
      physical_master_intake: {
        select: {
          id: true, status: true, receipt_no: true, received_at: true, condition: true,
          volume_count: true, format: true, binding_method: true, notes: true, delivery_method: true,
          received_by: { select: { name: true, nip: true } },
        },
      },
    },
  });
  if (!reg) fail(404, 'Pengajuan tidak ditemukan.');
  const internalRoles = ['SUPERADMIN', 'KEPALA_LPMQ', 'ADMIN_INTERNAL', 'VERIFIKATOR'];
  if (!user.roles.some(role => internalRoles.includes(role)) && reg.publisher_id !== user.publisherId) {
    fail(403, 'Tanda terima hanya dapat dilihat oleh penerbit pemilik atau petugas LPMQ.');
  }
  const intake = reg.physical_master_intake;
  if (receivedAt && intake && intake.received_at?.getTime() !== Number(receivedAt)) {
    // Baris intake ditimpa setiap naskah perbaikan/dumi masuk; tanda terima sebelumnya dibaca dari jejak audit.
    const issued = (await prisma.auditLog.findMany({
      where: { subject_type: 'PhysicalMasterIntake', subject_id: intake.id, action: 'RECEIVE_PHYSICAL_MASTER' },
      select: { after_json: true, actor: { select: { name: true, nip: true } } },
    })).find(row => Date.parse(row.after_json?.received_at) === Number(receivedAt));
    if (!issued) fail(404, 'Tanda terima tidak ditemukan.');
    const { dispatch_courier, dispatch_tracking_no, ...snapshot } = issued.after_json;
    return { ...reg, dispatch_courier, dispatch_tracking_no, physical_master_intake: { ...snapshot, received_by: issued.actor } };
  }
  if (intake?.status !== 'RECEIVED' || !intake.receipt_no) {
    fail(409, 'Tanda terima master fisik tersedia setelah master fisik diterima petugas.');
  }
  return reg;
};

// Filter antrean penugasan verifikasi; dipakai bersama oleh daftar antrean dan badge sidebar.
export const buildVerificationAssignmentWhere = (query, user) => {
  const where = {};
  const isHead = user.roles.includes('KEPALA_LPMQ');
  const isAdmin = user.roles.includes('SUPERADMIN') || user.roles.includes('ADMIN_INTERNAL');
  if (!isHead && !isAdmin) where.verifier_id = user.id;
  if (query.my_tasks === 'true' && isHead) where.assigned_by_id = user.id;
  if (query.status) where.status = query.status;
  if (query.history === 'true') where.status = { in: ['READY_TO_SEND', 'COMPLETED'] };
  if (query.registration_status) {
    where.registration = { ...(where.registration || {}), status: query.registration_status };
  }
  if (query.handover_ready === 'true') {
    where.status = 'COMPLETED';
    where.registration = {
      ...(where.registration || {}),
      core_distributor_id: { not: null },
      payment_records: { some: { status: 'VERIFIED' } },
      OR: [
        { status: 'PAYMENT_VERIFICATION', physical_handovers: { none: { status: 'PENDING' } } },
        { status: 'PHYSICAL_HANDOVER_CORRECTION_REQUIRED', physical_handovers: { some: { status: 'RETURNED' } } },
      ],
    };
  }
  const cleanSearch = normalizeSearch(query.search);
  if (cleanSearch) {
    where.registration = {
      ...(where.registration || {}),
      AND: [{ OR: [
        { registration_no: { contains: cleanSearch } },
        { title: { contains: cleanSearch } },
        { publisher: { legal_name: { contains: cleanSearch } } },
        { publisher: { user: { is: { name: { contains: cleanSearch } } } } },
        { service_type: { name: { contains: cleanSearch } } },
        { physical_master_intake: { is: { receipt_no: { contains: cleanSearch } } } },
        { physical_handovers: { some: { receipt_no: { contains: cleanSearch } } } },
        { official_documents: { some: { document_no: { contains: cleanSearch } } } },
        { verification_documents: { some: { document_no: { contains: cleanSearch } } } },
        { verification_assignments: { some: { verifier: { name: { contains: cleanSearch } } } } },
      ] }],
    };
  }
  return where;
};

export const listVerificationAssignments = async (query, user) => {
  requireRole(user, ['KEPALA_LPMQ', 'VERIFIKATOR', 'ADMIN_INTERNAL', 'SUPERADMIN']);
  const where = buildVerificationAssignmentWhere(query, user);
  const skip = (query.page - 1) * query.limit;
  const isHistory = query.history === 'true';
  const byStage = !isHistory && (Boolean(query.registration_status || query.handover_ready) || query.status === 'IN_PROGRESS');
  const [total, items] = await Promise.all([
    prisma.verificationAssignment.count({ where }),
    prisma.verificationAssignment.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: byStage
        ? [{ registration: { stage_entered_at: 'asc' } }, { id: 'asc' }]
        : [{ assigned_at: query.status === 'COMPLETED' || isHistory ? 'desc' : 'asc' }, { id: 'asc' }],
      include: {
        verifier: { select: { id: true, name: true } },
        assigned_by: { select: { id: true, name: true } },
        registration: { select: {
          id: true, registration_no: true, title: true, status: true, core_team_number: true, stage_entered_at: true, created_at: true, fee_sla_snapshot: true, physical_master_intake: { select: { status: true, receipt_no: true } }, publisher: { select: { legal_name: true } }, service_type: { select: { name: true, category: { select: { name: true } } } },
          // Riwayat: jejak pembayaran PNBP & serah terima (BAST) ke distributor agar progres tidak hilang setelah diserahkan
          ...(isHistory && {
            payment_records: { orderBy: { created_at: 'desc' }, take: 1, select: { status: true, paid_at: true, verified_at: true } },
            physical_handovers: { orderBy: { created_at: 'desc' }, take: 1, select: { receipt_no: true, status: true, handed_over_at: true, received_at: true, to_user: { select: { name: true } } } },
          }),
        } },
        documents: {
          orderBy: { version: 'desc' },
          select: {
            id: true,
            document_no: true,
            document_type: true,
            version: true,
            status: true,
            signature_status: true,
            created_at: true,
            // Jejak waktu untuk lacak berkas di Riwayat (disahkan, dikirim)
            approved_at: true,
            sent_at: true,
            approved_by: { select: { id: true, name: true } },
            signatories: {
              orderBy: { sign_order: 'asc' },
              include: {
                signer: { select: { id: true, name: true, nip: true } },
              },
            },
          },
        },
      },
    }),
  ]);
  // Progres paraf surat hasil untuk kartu antrean (Menunggu Pemaraf / Menunggu Kepala).
  // Riwayat ikut membawa paraf (siapa & kapan) agar jejak berkas lengkap.
  const withParafStatus = (item) => item.status === 'WAITING_APPROVAL' || (isHistory && ['READY_TO_SEND', 'COMPLETED'].includes(item.status));
  const waitingIds = items.filter(withParafStatus).map(item => item.id);
  const parafRows = waitingIds.length && prisma.approvalParaf?.findMany
    ? await prisma.approvalParaf.findMany({ where: { subject_type: 'VERIFICATION_RESULT', subject_id: { in: waitingIds } } })
    : [];
  const parafBy = new Map(parafRows.map(row => [row.subject_id, row]));
  const gateActive = items.some(item => item.status === 'WAITING_APPROVAL') && await pemarafGateActive(prisma);
  // Nama Pemaraf yang ditunjuk agar tabel menampilkan siapa yang berhak memaraf (bukan sekadar ID).
  const assignedIds = [...new Set(parafRows.flatMap(row => (Array.isArray(row.assigned_ids) ? row.assigned_ids : [])))];
  const assignedUsers = assignedIds.length && prisma.user?.findMany
    ? await prisma.user.findMany({ where: { id: { in: assignedIds } }, select: { id: true, name: true } })
    : [];
  const withParaf = items.map(item => {
    if (!withParafStatus(item)) return item;
    const row = parafBy.get(item.id);
    const { signers, assigned, complete, required } = parafProgress(row);
    const pemaraf = (assigned || []).map(id => ({
      id, name: assignedUsers.find(u => u.id === id)?.name || 'Pemaraf', signed: signers.some(s => s.id === id),
    }));
    // Draf yang diajukan sebelum ada akun Pemaraf belum punya baris paraf, tetapi tetap wajib diparaf.
    return { ...item, paraf: row || (gateActive && item.status === 'WAITING_APPROVAL') ? { signers, assigned, pemaraf, complete, required } : null };
  });
  // Kalender libur untuk kartu SLA (satu query untuk seluruh halaman); tanpa ini sisa waktu di frontend menghitung hari libur.
  const now = Date.now();
  const starts = withParaf.map(item => item.assigned_at).filter(Boolean).map(d => new Date(d).getTime());
  const calendar = starts.length
    ? await workingCalendar(prisma, new Date(Math.min(...starts)), new Date(Math.max(now, ...withParaf.map(item => (item.due_at ? new Date(item.due_at).getTime() : 0)))))
    : { holidays: [], workdays: [] };
  const withSla = withParaf.map(item => ({
    ...item,
    sla: item.assigned_at && item.due_at ? {
      started_at: item.assigned_at,
      due_at: item.due_at,
      completed_at: item.completed_at || null,
      target_minutes: VERIFICATION_SLA_TARGET_MINUTES,
      holidays: calendar.holidays,
      workdays: calendar.workdays,
    } : null,
  }));
  return { items: queueItems(withSla, item => byStage ? item.registration.stage_entered_at : item.assigned_at, skip, !isHistory && (query.status !== 'COMPLETED' || Boolean(query.registration_status))), pagination: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) } };
};

export const listVerifiers = async (queryOrUser, maybeUser) => {
  const user = maybeUser || queryOrUser;
  const query = maybeUser ? (queryOrUser || {}) : {};
  requireRole(user, ['ADMIN_INTERNAL', 'SUPERADMIN']);

  // Ambil verifikator dari roster tim inti aktif.
  const rotation = await prisma.coreTeamRotation.findFirst();
  const activeVersion = rotation?.active_version || 1;
  const coreRosters = await prisma.coreTeamRoster.findMany({
    where: { version: activeVersion },
    select: { team_number: true, verifier_id: true },
  });
  const coreVerifierIds = coreRosters.map(r => r.verifier_id).filter(Boolean);
  const coreTeamMap = new Map(coreRosters.map(r => [r.verifier_id, r.team_number]));

  // Prioritaskan verifikator yang sah: tercatat di Roster Tim Inti atau memiliki peran murni VERIFIKATOR.
  // Kecualikan akun dummy test (@example.test) dan admin yang bukan verifikator.
  const where = {
    status: query.status || 'ACTIVE',
    NOT: {
      email: { endsWith: '@example.test' },
    },
    OR: [
      { id: { in: coreVerifierIds } },
      {
        roles: {
          some: {
            role: { code: 'VERIFIKATOR' },
          },
        },
      },
    ],
  };

  const cleanVerifierSearch = normalizeSearch(query.search);
  if (cleanVerifierSearch) {
    where.AND = [
      {
        OR: [
          { name: { contains: cleanVerifierSearch } },
          { email: { contains: cleanVerifierSearch } },
          ...getNipSearchVariants(cleanVerifierSearch).map((variant) => ({ nip: { contains: variant } })),
        ],
      },
    ];
  }

  const verifiers = await prisma.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      nip: true,
      status: true,
      verification_assignments: {
        where: {
          status: { in: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_APPROVAL', 'WAITING_SIGNATURE', 'READY_TO_SEND'] },
        },
        select: { id: true, due_at: true },
        orderBy: { due_at: 'asc' },
      },
    },
    orderBy: { name: 'asc' },
  });

  const formatted = verifiers.map(v => {
    const activeAssignments = v.verification_assignments || [];
    const count = activeAssignments.length;
    const oldestDueAt = activeAssignments.length > 0 ? activeAssignments[0].due_at : null;
    const teamNum = coreTeamMap.get(v.id);

    return {
      id: v.id,
      name: v.name,
      nip: v.nip,
      status: v.status,
      core_team_number: teamNum || null,
      active_assignment_count: count,
      active_assignments_count: count,
      oldest_active_due_at: oldestDueAt,
    };
  });

  // Urutkan verifikator Roster Tim Inti di paling atas (Tim 1 s.d. 9), lalu berdasarkan beban aktif
  formatted.sort((a, b) => {
    const aIsCore = a.core_team_number != null;
    const bIsCore = b.core_team_number != null;
    if (aIsCore && !bIsCore) return -1;
    if (!aIsCore && bIsCore) return 1;
    if (aIsCore && bIsCore) {
      return a.core_team_number - b.core_team_number;
    }

    if (a.active_assignment_count !== b.active_assignment_count) {
      return a.active_assignment_count - b.active_assignment_count;
    }
    return a.name.localeCompare(b.name);
  });

  return formatted;
};

// Permohonan siap verifikasi yang master fisiknya sudah diterima namun belum memiliki verifikator aktif.

export const listUnassignedRegistrations = async (query = {}, user) => {
  requireRole(user, ['ADMIN_INTERNAL', 'SUPERADMIN']);
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;
  const where = buildUnassignedVerificationWhere(query);

  const [total, items] = await Promise.all([
    prisma.registration.count({ where }),
    prisma.registration.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ stage_entered_at: 'asc' }, { id: 'asc' }],
      include: {
        publisher: { select: { legal_name: true } },
        service_type: { select: { name: true } },
        physical_master_intake: { select: { status: true, receipt_no: true, received_at: true, volume_count: true, condition: true } },
        manuscript_files: { select: { id: true, file_id: true, type: true, version: true, created_at: true } },
      },
    }),
  ]);

  const formattedItems = items.map(item => {
    const physicalMaster = item.physical_master_intake ? {
      status: item.physical_master_intake.status,
      receipt_no: item.physical_master_intake.receipt_no,
      volume_count: item.physical_master_intake.volume_count,
      received_at: item.physical_master_intake.received_at,
      condition: item.physical_master_intake.condition,
    } : null;

    return {
      ...item,
      submitted_at: item.fee_sla_snapshot?.submitted_at || item.created_at,
      operational_state: 'READY_FOR_ASSIGNMENT',
      physical_master: physicalMaster,
      next_action: {
        owner_role: 'ADMIN_INTERNAL',
        label: 'Tugaskan Verifikator',
      },
    };
  });

  return {
    items: queueItems(formattedItems, item => item.stage_entered_at, skip, true),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  };
};
