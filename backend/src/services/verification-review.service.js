import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { requireParaf, recordParaf, clearParaf, findParaf, parafProgress, assignedPemarafIds, pemarafGateActive, resolveDesignatedPemaraf, openParafRequest, overrideParafByAdmin, isDispensation } from './paraf.service.js';
import { audit, fail, move, registration, requireRole, requireStatus } from './workflow-utils.js';
import { documentTypeLabel, statusLabel, workStatusLabel } from '../utils/user-messages.js';
import { assertAttachmentFileOwnership } from './resource-policy.service.js';
import { computeDocumentHash, signVerificationDocument, assertDocumentFullySigned } from './verification-signing.service.js';
import { sendOutboxEmail } from './email-provider.service.js';
import { calculateDueAt, countWorkingDays, determineVerificationSlaOutcome, workingCalendar } from './sla.service.js';
import { ITEM_DASAR_MAP, ITEM_TAMBAHAN_MAP, MEDIA_GROUP, calculateItemTarifAndSla, calculateRegistrationSummary, normalizeVariants } from '../utils/item-calculator.js';
import { archiveVerificationPdf, cleanupGeneratedFiles, dispositionTeamSnapshot, jakartaDateTimeLabel, readVerifiedPdf, renderVerificationPdf } from './verification-document-pdf.service.js';
import { getNextDispositionNumber, getNextDocumentNumber } from './document-number.service.js';
import { forbidPemaraf } from '../utils/pemaraf.js';

const transactionOptions = { isolationLevel: 'ReadCommitted' };

const resolveAssignment = async (db, idOrRegId, options = {}) => {
  let assignment = await db.verificationAssignment.findUnique({
    where: { id: idOrRegId },
    ...options,
  });
  if (!assignment) {
    assignment = await db.verificationAssignment.findFirst({
      where: { registration_id: idOrRegId },
      orderBy: { assigned_at: 'desc' },
      ...options,
    });
  }
  return assignment;
};

const lockVerificationAssignment = async (tx, assignmentId) => {
  const reference = await tx.verificationAssignment.findUnique({
    where: { id: assignmentId },
    select: { registration_id: true },
  });
  if (!reference) fail(404, 'Penugasan verifikasi tidak ditemukan.');
  await tx.$queryRaw`SELECT id FROM verification_assignments WHERE id = ${assignmentId} FOR UPDATE`;
  const assignment = await tx.verificationAssignment.findUnique({
    where: { id: assignmentId },
  });
  if (!assignment) fail(404, 'Penugasan verifikasi tidak ditemukan.');
  return assignment;
};

export const startVerification = (assignmentId, user, req) => prisma.$transaction(async tx => {
  requireRole(user, ['VERIFIKATOR']);
  const assignment = await lockVerificationAssignment(tx, assignmentId);
  if (assignment.verifier_id !== user.id) {
    fail(403, 'Anda bukan verifikator yang ditugaskan untuk naskah ini.');
  }
  if (assignment.status === 'IN_PROGRESS') {
    return assignment; // Idempotent
  }
  if (assignment.status !== 'ASSIGNED') {
    fail(409, 'Pemeriksaan tidak dapat dimulai pada status saat ini.');
  }

  const reg = await registration(tx, assignment.registration_id);
  requireStatus(reg, ['VERIFICATION_ASSIGNED']);
  const physicalIntake = await tx.physicalMasterIntake.findUnique({
    where: { registration_id: reg.id },
    select: { status: true, receipt_no: true },
  });
  if (physicalIntake?.status !== 'RECEIVED' || !physicalIntake.receipt_no) {
    fail(409, 'Pemeriksaan tidak dapat dimulai sebelum master fisik diterima dan nomor tanda terima dicatat oleh Helper Admin.');
  }
  const startedAt = new Date();
  const updated = await tx.verificationAssignment.update({
    where: { id: assignment.id },
    data: {
      status: 'IN_PROGRESS',
      started_at: startedAt,
    },
  });
  await move(tx, reg, 'IN_VERIFICATION', user, `Pemeriksaan naskah dimulai oleh verifikator ${user.name}`, req);
  await audit(tx, user, 'START_VERIFICATION', 'VerificationAssignment', assignment.id, updated, req);
  return updated;
}, transactionOptions);

export const saveVerificationDraft = (assignmentId, data, user, req) => prisma.$transaction(async tx => {
  requireRole(user, ['VERIFIKATOR', 'SUPERADMIN']);
  const assignment = await tx.verificationAssignment.findUnique({
    where: { id: assignmentId },
  });
  if (!assignment) fail(404, 'Penugasan verifikasi tidak ditemukan.');
  if (assignment.verifier_id !== user.id) {
    fail(403, 'Anda bukan verifikator yang ditugaskan untuk naskah ini.');
  }
  if (assignment.status !== 'IN_PROGRESS') {
    fail(409, 'Pemeriksaan belum dimulai. Mulai pemeriksaan terlebih dahulu.');
  }

  const actualAssignmentId = assignment.id;
  const reg = await registration(tx, assignment.registration_id);
  requireStatus(reg, ['IN_VERIFICATION']);
  const publisher = await tx.publisher.findUnique({ where: { id: reg.publisher_id }, select: { legal_name: true, address: true } });

  const draftAttachments = [...new Set([...(data.attachment_file_ids || []), ...(data.billing_file_id ? [data.billing_file_id] : [])])];
  if (draftAttachments.length) await assertAttachmentFileOwnership(tx, draftAttachments, user, reg.id);
  if (data.billing_file_id) {
    const billingFile = await tx.storedFile.findUnique({ where: { id: data.billing_file_id }, select: { mime_type: true } });
    if (billingFile?.mime_type !== 'application/pdf') fail(422, 'Lampiran billing PNBP harus berupa PDF.');
  }

  const existingDraft = await tx.verificationDocument.findFirst({
    where: {
      assignment_id: actualAssignmentId,
      document_type: { in: ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'] },
      status: 'DRAFT',
    },
    orderBy: { version: 'desc' },
  });

  const content = {
    registration_no: reg.registration_no,
    title: reg.title,
    publisher_id: reg.publisher_id,
    publisher_name: publisher?.legal_name || null,
    publisher_address: publisher?.address || null,
    verifier_id: user.id,
    verifier_name: user.name,
    checklist: data.checklist || [],
    mushaf_content_review: data.mushaf_content_review || null,
    decision: data.decision || null,
    notes: data.notes || null,
    letter_text: data.letter_text || '',
    billing_no: data.decision === 'PASSED' ? data.billing_no || null : null,
    billing_file_id: data.decision === 'PASSED' ? data.billing_file_id || null : null,
    attachment_file_ids: draftAttachments,
    saved_at: new Date().toISOString(),
  };

  if (existingDraft) {
    const updated = await tx.verificationDocument.update({
      where: { id: existingDraft.id },
      data: { content_snapshot: content },
    });
    await audit(tx, user, 'SAVE_VERIFICATION_DRAFT', 'VerificationDocument', updated.id, updated, req);
    return updated;
  }

  const lastDoc = await tx.verificationDocument.findFirst({
    where: { registration_id: reg.id, document_type: { in: ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'] } },
    orderBy: { version: 'desc' },
    select: { version: true },
  });

  const version = (lastDoc?.version || 0) + 1;
  const created = await tx.verificationDocument.create({
    data: {
      registration_id: reg.id,
      assignment_id: actualAssignmentId,
      document_type: 'SURAT_HASIL_VERIFIKASI',
      version,
      status: 'DRAFT',
      created_by_id: user.id,
      content_snapshot: content,
    },
  });
  await audit(tx, user, 'CREATE_VERIFICATION_DRAFT', 'VerificationDocument', created.id, created, req);
  return created;
}, transactionOptions);

// B-22: Simpan kalkulasi tarif PNBP & SLA dari kalkulator verifikator ke fee_sla_snapshot
export const saveFeeCalculation = (assignmentId, data, user, req) => prisma.$transaction(async tx => {
  requireRole(user, ['VERIFIKATOR', 'SUPERADMIN']);
  const assignment = await tx.verificationAssignment.findUnique({
    where: { id: assignmentId },
  });
  if (!assignment) fail(404, 'Penugasan verifikasi tidak ditemukan.');
  const isPrivileged = user.roles?.includes('SUPERADMIN') || user.role === 'SUPERADMIN';
  if (assignment.verifier_id !== user.id && !isPrivileged) {
    fail(403, 'Anda bukan verifikator yang ditugaskan untuk naskah ini.');
  }
  if (assignment.status !== 'IN_PROGRESS') {
    fail(409, 'Kalkulasi tarif hanya dapat disimpan saat pemeriksaan sedang berjalan.');
  }

  const reg = await registration(tx, assignment.registration_id);

  // Snapshot terkunci begitu tagihan terbit ke penerbit (atau sudah dibayar/diverifikasi).
  // Bila registrasi masih IN_VERIFICATION dan tagihan belum diterbitkan/dibayar (masih UNPAID dari draf dikembalikan),
  // nominal tagihan ikut disinkronkan saat kalkulasi diterapkan ulang.
  const existingPayment = await tx.paymentRecord.findFirst({
    where: {
      registration_id: reg.id,
      status: { notIn: ['CANCELLED', 'EXPIRED'] },
    },
    orderBy: { created_at: 'desc' },
  });
  if (existingPayment && (existingPayment.status !== 'UNPAID' || reg.status !== 'IN_VERIFICATION')) {
    fail(409, 'Kalkulasi tarif telah terkunci karena tagihan PNBP sudah diterbitkan atau diproses.');
  }

  const regManuscripts = tx.manuscript?.findMany
    ? await tx.manuscript.findMany({
        where: { registration_id: reg.id },
        include: { variants: { orderBy: { id: 'asc' } } },
        orderBy: { seq_number: 'asc' },
      })
    : [];

  // Hitung ulang di server independen dari master Data Induk (termasuk item nonaktif, agar pengajuan
  // lama tetap konsisten) dan pengali varian ukuran/oplah.
  const allCodes = [...new Set(data.manuscripts.flatMap(m => [m.dasar, m.media, ...(m.tambahan || [])]).filter(Boolean))];
  const masterItems = tx.jenisNaskahItem?.findMany
    ? await tx.jenisNaskahItem.findMany({ where: { code: { in: allCodes } } })
    : [];
  const masterByCode = new Map(masterItems.map(item => [item.code, item]));
  const groupOf = code => masterByCode.get(code)?.group_number
    ?? ITEM_DASAR_MAP[code]?.group_number
    ?? (ITEM_TAMBAHAN_MAP[code] ? 3 : null);
  const itemName = code => masterByCode.get(code)?.name || ITEM_DASAR_MAP[code]?.name || code;
  // Setiap kode harus dikenal Data Induk dan berada di kelompoknya, supaya pilihan selalu sama dengan tarif yang keluar:
  // jenis naskah (kelompok 1) menentukan tarif, fitur (kelompok 3) menambah, media (kelompok 2) tidak bertarif.
  data.manuscripts.forEach((m, idx) => {
    const label = m.title || `Naskah ${idx + 1}`;
    if (groupOf(m.dasar) === MEDIA_GROUP) {
      fail(400, `Item dasar "${label}" harus jenis naskah (kelompok 1); media dipilih terpisah.`);
    }
    if (groupOf(m.dasar) !== 1) {
      fail(400, `Jenis naskah "${m.dasar}" pada "${label}" tidak dikenal di Data Induk.`);
    }
    if (m.media && groupOf(m.media) !== MEDIA_GROUP) {
      fail(400, `Media "${label}" harus item Media Penerbitan.`);
    }
    const unknownTambahan = (m.tambahan || []).filter(code => groupOf(code) !== 3);
    if (unknownTambahan.length > 0) {
      fail(400, `Fitur tambahan "${unknownTambahan.join(', ')}" pada "${label}" tidak dikenal di Data Induk.`);
    }
  });
  const manuscriptResults = data.manuscripts.map((m, idx) => {
    const codes = [m.dasar, m.media, ...(m.tambahan || [])].filter(Boolean);
    const dbMs = regManuscripts.find(rm => m.id && rm.id === m.id) || regManuscripts[idx];
    const payloadVariants = normalizeVariants(m.variants);
    const dbVariants = normalizeVariants(
      dbMs?.variants?.length
        ? dbMs.variants
        : idx === 0
          ? (reg.foreign_metadata?.sizes || reg.mushaf_details?.sizes || [])
          : []
    );
    const effectiveVariants = payloadVariants.length > 0 ? payloadVariants : dbVariants;
    const explicitCount = Number(m.variant_count);
    const variantCount = Number.isInteger(explicitCount) && explicitCount >= 1
      ? explicitCount
      : Math.max(1, effectiveVariants.length);

    const calc = calculateItemTarifAndSla(codes, {
      isExtensionOrTambahOplah: Boolean(data.is_extension),
      variantCount,
      masterItems,
    });
    return {
      manuscript_id: dbMs?.id || m.id || null,
      seq_number: idx + 1,
      title: m.title || `Naskah ${idx + 1}`,
      dasar: m.dasar,
      media: m.media || null,
      tambahan: m.tambahan || [],
      variants: effectiveVariants,
      calc,
    };
  });

  const summary = calculateRegistrationSummary(manuscriptResults.map(r => r.calc));
  const currentSnapshot = reg.fee_sla_snapshot || {};
  const layananDisplay = manuscriptResults.length === 1
    ? (manuscriptResults[0].calc.layanan_display || currentSnapshot.layanan_display || "Mushaf Al-Qur'an")
    : `${manuscriptResults.length} Naskah: ${manuscriptResults.map(m => m.title).join(', ')}`;

  const newSnapshot = {
    ...currentSnapshot,
    service_name: layananDisplay,
    service_kind: manuscriptResults[0].calc.service_kind || currentSnapshot.service_kind || reg.service_type?.service_kind || 'CETAK',
    layanan_display: layananDisplay,
    base_service_code: manuscriptResults[0].dasar,
    base_fee: summary.totalFee,
    unit_fee_total: summary.unitFeeTotal,
    total_variant_count: summary.totalVariantCount,
    addons_fee: 0,
    total_fee: summary.totalFee,
    is_extension: Boolean(data.is_extension),
    sla_initial_days: summary.slaInitialDays,
    sla_initial_pure: summary.pureSlaInitialDays,
    working_days: summary.slaInitialDays,
    sla_revision_days: summary.slaRevisionDays,
    sla_dummy_days: summary.slaDummyDays,
    is_extension: Boolean(data.is_extension),
    items: manuscriptResults[0].calc.items || [],
    manuscripts: manuscriptResults.map(m => ({
      ...(m.manuscript_id ? { manuscript_id: m.manuscript_id } : {}),
      seq_number: m.seq_number,
      title: m.title,
      dasar: m.dasar,
      media: m.media,
      media_name: m.media ? itemName(m.media) : null,
      tambahan: m.tambahan,
      unit_fee: m.calc.unitFee,
      variant_count: m.calc.variantCount,
      fee: m.calc.fee,
      sla_initial: m.calc.slaInitial,
      sla_initial_pure: m.calc.pureSlaInitial,
      sla_revision: m.calc.slaRevision,
      sla_dummy: m.calc.slaDummy,
      items: m.calc.items,
      variants: m.variants,
    })),
    calculated_by_id: user.id,
    calculated_at: new Date().toISOString(),
    version: (currentSnapshot.version || 1) + 1,
    source: 'VERIFIKATOR_CALCULATION',
  };

  await tx.registration.update({
    where: { id: reg.id },
    data: { fee_sla_snapshot: newSnapshot },
  });

  let syncedPayment = null;
  if (existingPayment && existingPayment.status === 'UNPAID' && reg.status === 'IN_VERIFICATION') {
    syncedPayment = await tx.paymentRecord.update({
      where: { id: existingPayment.id },
      data: { amount: new Prisma.Decimal(summary.totalFee) },
    });
  }

  if (tx.verificationDocument?.findMany) {
    const editableDocs = await tx.verificationDocument.findMany({
      where: {
        assignment_id: assignment.id,
        document_type: { in: ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'] },
        status: { in: ['DRAFT', 'RETURNED'] },
      },
    });
    for (const doc of editableDocs) {
      if (doc.content_snapshot && typeof doc.content_snapshot === 'object') {
        await tx.verificationDocument.update({
          where: { id: doc.id },
          data: {
            content_snapshot: {
              ...doc.content_snapshot,
              ...(doc.content_snapshot.billing_amount !== undefined ? { billing_amount: String(summary.totalFee) } : {}),
            },
          },
        });
      }
    }
  }

  await audit(tx, user, 'UPDATE_FEE_CALCULATION', 'Registration', reg.id, {
    before: currentSnapshot,
    after: newSnapshot,
  }, req);

  return {
    fee_sla_snapshot: newSnapshot,
    snapshot: newSnapshot,
    payment: syncedPayment,
    summary,
  };
}, transactionOptions);

export const submitVerificationDraft = (assignmentId, data, user, req) => prisma.$transaction(async tx => {
  requireRole(user, ['VERIFIKATOR', 'SUPERADMIN']);
  const assignment = await tx.verificationAssignment.findUnique({
    where: { id: assignmentId },
  });
  if (!assignment) fail(404, 'Penugasan verifikasi tidak ditemukan.');
  if (assignment.verifier_id !== user.id) {
    fail(403, 'Anda bukan verifikator yang ditugaskan untuk naskah ini.');
  }
  if (assignment.status !== 'IN_PROGRESS') {
    fail(409, 'Pemeriksaan belum dimulai.');
  }

  const actualAssignmentId = assignment.id;
  const reg = await registration(tx, assignment.registration_id);
  requireStatus(reg, ['IN_VERIFICATION']);
  const publisher = await tx.publisher.findUnique({ where: { id: reg.publisher_id }, select: { legal_name: true, address: true } });

  let payment = null;
  if (data.decision === 'PASSED') {
    const billingNo = data.billing_no?.trim();
    if (!billingNo) fail(422, 'Kode billing PNBP wajib diisi untuk surat hasil yang lolos.');
    const total = reg.fee_sla_snapshot?.total_fee;
    if (total === undefined || total === null || !Number.isFinite(Number(total)) || Number(total) < 0) {
      fail(409, 'Tarif PNBP pada pendaftaran belum lengkap.');
    }
    const duplicate = await tx.paymentRecord.findUnique({ where: { billing_no: billingNo } });
    if (duplicate && duplicate.registration_id !== reg.id) fail(409, 'Kode billing PNBP sudah digunakan pada pengajuan lain.');
    const existingPayment = await tx.paymentRecord.findFirst({ where: { registration_id: reg.id }, orderBy: { created_at: 'desc' } });
    if (existingPayment && !['UNPAID', 'EXPIRED', 'CANCELLED'].includes(existingPayment.status)) {
      fail(409, 'Kode billing tidak dapat diganti karena pembayaran sudah diproses.');
    }
    payment = existingPayment
      ? await tx.paymentRecord.update({ where: { id: existingPayment.id }, data: { billing_no: billingNo, amount: new Prisma.Decimal(total), status: 'UNPAID', provider: 'SIMPONI' } })
      : await tx.paymentRecord.create({ data: { registration_id: reg.id, billing_no: billingNo, amount: new Prisma.Decimal(total), provider: 'SIMPONI', status: 'UNPAID' } });
    await audit(tx, user, 'RECORD_BILLING', 'PaymentRecord', payment.id, payment, req);
  }

  const attachments = [...new Set([...(data.attachment_file_ids || []), ...(data.billing_file_id ? [data.billing_file_id] : [])])];
  if (attachments.length) await assertAttachmentFileOwnership(tx, attachments, user, reg.id);
  if (data.billing_file_id) {
    const billingFile = await tx.storedFile.findUnique({ where: { id: data.billing_file_id }, select: { mime_type: true } });
    if (billingFile?.mime_type !== 'application/pdf') fail(422, 'Lampiran billing PNBP harus berupa PDF.');
  }

  const existingDraft = await tx.verificationDocument.findFirst({
    where: {
      assignment_id: actualAssignmentId,
      document_type: { in: ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'] },
      status: { in: ['DRAFT', 'RETURNED'] },
    },
    orderBy: { version: 'desc' },
  });

  const lastDoc = await tx.verificationDocument.findFirst({
    where: { registration_id: reg.id, document_type: { in: ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'] } },
    orderBy: { version: 'desc' },
    select: { version: true },
  });

  const version = existingDraft ? existingDraft.version : (lastDoc?.version || 0) + 1;
  const docType = existingDraft ? existingDraft.document_type : 'SURAT_HASIL_VERIFIKASI';

  // Validasi pemaraf_id bila disertakan verifikator
  let targetPemarafId = null;
  if (data.pemaraf_id) {
    const pemarafUser = await tx.user.findFirst({
      where: {
        id: data.pemaraf_id,
        status: 'ACTIVE',
        roles: { some: { role: { code: 'PEMARAF' } } },
      },
      select: { id: true },
    });
    if (!pemarafUser) {
      fail(400, 'Akun Pemaraf yang ditunjuk tidak ditemukan atau tidak aktif dengan peran Pemaraf.');
    }
    targetPemarafId = pemarafUser.id;
  }

  const content = {
    registration_no: reg.registration_no,
    title: reg.title,
    publisher_id: reg.publisher_id,
    publisher_name: publisher?.legal_name || null,
    publisher_address: publisher?.address || null,
    verifier_id: user.id,
    verifier_name: user.name,
    checklist: data.checklist,
    mushaf_content_review: data.mushaf_content_review || null,
    decision: data.decision,
    notes: data.notes || null,
    letter_text: data.letter_text,
    billing_no: payment?.billing_no || null,
    billing_amount: payment ? String(payment.amount) : null,
    billing_file_id: payment ? data.billing_file_id || null : null,
    attachment_file_ids: attachments,
    pemaraf_id: targetPemarafId,
    submitted_at: new Date().toISOString(),
  };

  const document = existingDraft
    ? await tx.verificationDocument.update({
        where: { id: existingDraft.id },
        data: {
          status: 'SUBMITTED',
          content_snapshot: content,
        },
      })
    : await tx.verificationDocument.create({
        data: {
          registration_id: reg.id,
          assignment_id: actualAssignmentId,
          document_type: docType,
          version,
          status: 'SUBMITTED',
          created_by_id: user.id,
          content_snapshot: content,
        },
      });

  await tx.verificationDocumentSignatory.deleteMany({ where: { document_id: document.id } });
  await tx.verificationDocumentSignatory.create({ data: {
    document_id: document.id, signer_user_id: user.id,
    name_position_snapshot: `${user.name} (Verifikator Naskah)`, sign_order: 1,
    method: 'INTERNAL_APPROVAL', status: 'SIGNED', signed_at: new Date(),
    document_hash: computeDocumentHash(document),
  } });

  // Buat atau perbarui Berita Acara Verifikasi (KB-03 & §4.1)
  const existingBADraft = await tx.verificationDocument.findFirst({
    where: {
      assignment_id: actualAssignmentId,
      document_type: 'BERITA_ACARA_VERIFIKASI',
      status: { in: ['DRAFT', 'RETURNED'] },
    },
    orderBy: { version: 'desc' },
  });

  const baContent = {
    registration_no: reg.registration_no,
    title: reg.title,
    publisher_id: reg.publisher_id,
    verifier_id: user.id,
    verifier_name: user.name,
    checklist: data.checklist,
    decision: data.decision,
    notes: data.notes || null,
    letter_text: data.letter_text,
    billing_no: payment?.billing_no || null,
    billing_amount: payment ? String(payment.amount) : null,
    submitted_at: new Date().toISOString(),
  };

  let baDocument;
  if (existingBADraft) {
    baDocument = await tx.verificationDocument.update({
      where: { id: existingBADraft.id },
      data: {
        status: 'SUBMITTED',
        content_snapshot: baContent,
      },
    });
  } else {
    baDocument = await tx.verificationDocument.create({
      data: {
        registration_id: reg.id,
        assignment_id: actualAssignmentId,
        document_type: 'BERITA_ACARA_VERIFIKASI',
        version,
        status: 'SUBMITTED',
        created_by_id: user.id,
        content_snapshot: baContent,
      },
    });
  }
  await tx.verificationDocumentSignatory.deleteMany({ where: { document_id: baDocument.id } });
  await tx.verificationDocumentSignatory.create({ data: {
    document_id: baDocument.id, signer_user_id: user.id,
    name_position_snapshot: `${user.name} (Verifikator Naskah)`, sign_order: 1,
    method: 'INTERNAL_APPROVAL', status: 'SIGNED', signed_at: new Date(),
    document_hash: computeDocumentHash(baDocument),
  } });

  const submittedAt = new Date();
  await tx.verificationAssignment.update({
    where: { id: actualAssignmentId },
    data: {
      decision: data.decision,
      notes: data.notes || null,
      status: 'WAITING_APPROVAL',  // Pemilik tindakan berganti ke Kepala LPMQ
      return_reason: null,        // Reset catatan pengembalian setelah perbaikan diajukan
      review_submitted_at: submittedAt,
    },
  });

  const decisionLabel = data.decision === 'PASSED' ? 'Lolos Pemeriksaan' : 'Naskah Ditolak';
  await move(
    tx,
    reg,
    'WAITING_VERIFICATION_APPROVAL',
    user,
    `Draf surat hasil verifikasi versi ${version} diajukan oleh ${user.name} (${decisionLabel})`,
    req
  );

  await audit(tx, user, 'SUBMIT_VERIFICATION_DRAFT', 'VerificationDocument', document.id, document, req);

  // Verifikator menunjuk minimal 1 Pemaraf; hanya mereka yang memaraf sebelum Kepala LPMQ mengesahkan.
  const designated = await resolveDesignatedPemaraf(tx, data.pemaraf_ids, { excludeUserId: user.id });
  if (designated) {
    await openParafRequest(tx, 'VERIFICATION_RESULT', actualAssignmentId, designated, {
      requested_by_id: user.id,
      notify: {
        registration_id: reg.id,
        title: `Surat hasil verifikasi menunggu paraf Anda: ${reg.registration_no}`,
        payload: { assignment_id: actualAssignmentId, link: `/internal/verifications/${actualAssignmentId}` },
      },
    });
  }

  // Kirim notifikasi permohonan persetujuan kepada Kepala LPMQ
  const kepalaUsers = await tx.user.findMany({
    where: {
      status: 'ACTIVE',
      roles: { some: { role: { code: 'KEPALA_LPMQ' } } },
    },
    select: { id: true },
  });

  for (const k of kepalaUsers) {
    await tx.notification.create({
      data: {
        user_id: k.id,
        registration_id: reg.id,
        type: 'APPROVAL_REQUEST',
        title: `Permohonan persetujuan draf verifikasi: ${reg.registration_no}`,
        payload: {
          assignment_id: actualAssignmentId,
          document_id: document.id,
          version: document.version,
          decision: data.decision,
          verifier_name: user.name,
          link: `/internal/verifications/${actualAssignmentId}`,
        },
      },
    });
  }

  return document;
}, transactionOptions);

export const getVerificationAssignmentDetail = async (assignmentId, user) => {
  requireRole(user, ['VERIFIKATOR', 'KEPALA_LPMQ', 'ADMIN_INTERNAL', 'SUPERADMIN']);

  const assignment = await resolveAssignment(prisma, assignmentId, {
    include: {
      verifier: { select: { id: true, name: true, email: true, nip: true } },
      assigned_by: { select: { id: true, name: true } },
      revoked_by: { select: { id: true, name: true } },
      registration: {
        include: {
          publisher: { select: { id: true, legal_name: true, entity_type: true, address: true, phone: true } },
          service_type: { include: { category: true } },
          manuscripts: {
            include: {
              items: { include: { item: true } },
              variants: { orderBy: { id: 'asc' } },
            },
            orderBy: { seq_number: 'asc' },
          },
          manuscript_files: { orderBy: { version: 'desc' } },
          physical_master_intake: true,
          payment_records: { orderBy: { created_at: 'desc' } },
          physical_handovers: {
            orderBy: { created_at: 'desc' },
            include: {
              from_user: { select: { id: true, name: true, nip: true } },
              to_user: { select: { id: true, name: true, nip: true } },
            },
          },
          status_histories: {
            orderBy: { changed_at: 'desc' },
            include: { actor: { select: { id: true, name: true } } },
          },
        },
      },
      documents: {
        orderBy: { version: 'desc' },
        include: {
          signatories: {
            orderBy: { sign_order: 'asc' },
            include: { signer: { select: { id: true, name: true, nip: true } } },
          },
        },
      },
    },
  });

  if (!assignment) fail(404, 'Penugasan verifikasi tidak ditemukan.');

  const isHead = user.roles.includes('KEPALA_LPMQ');
  const isAdmin = user.roles.includes('SUPERADMIN') || user.roles.includes('ADMIN_INTERNAL');
  if (!isHead && !isAdmin && assignment.verifier_id !== user.id) {
    fail(403, 'Anda tidak memiliki hak akses untuk memeriksa penugasan verifikator lain.');
  }

  const now = new Date();
  const dueAt = assignment.due_at ? new Date(assignment.due_at) : null;
  const rawOverdue = dueAt && now.getTime() > dueAt.getTime();
  const isOverdue = !assignment.completed_at && ['ASSIGNED', 'IN_PROGRESS', 'WAITING_APPROVAL', 'WAITING_SIGNATURE'].includes(assignment.status) && rawOverdue;
  const remainingMs = dueAt ? Math.max(0, dueAt.getTime() - now.getTime()) : null;
  // Satu acuan SLA dengan portal penerbit: mulai assigned_at (acuan due_at), selesai saat TTD Kepala (completed_at).
  const slaStartedAt = assignment.assigned_at || assignment.started_at;
  const slaCalendar = slaStartedAt ? await workingCalendar(prisma, slaStartedAt, new Date(Math.max(now.getTime(), dueAt ? dueAt.getTime() : 0))) : null;

  let currentStageOwner = 'NONE';
  let verifierPerformance = 'ON_TRACK';
  // Sebelum TTD: berjalan (OVERDUE bila lewat due_at). Sesudah TTD: hasil terkunci.
  const lockedPerformance = () => {
    if (!assignment.completed_at || !dueAt) return rawOverdue ? 'OVERDUE' : 'ON_TRACK';
    const outcome = assignment.sla_outcome || determineVerificationSlaOutcome(dueAt, assignment.completed_at);
    return outcome === 'LATE' ? 'LATE' : 'ON_TIME';
  };

  if (['ASSIGNED', 'IN_PROGRESS'].includes(assignment.status)) {
    currentStageOwner = 'VERIFIKATOR';
    verifierPerformance = lockedPerformance();
  } else if (assignment.status === 'WAITING_APPROVAL') {
    currentStageOwner = 'KEPALA_LPMQ';
    verifierPerformance = lockedPerformance();
  } else if (assignment.status === 'WAITING_SIGNATURE') {
    currentStageOwner = 'SIGNATORIES';
    verifierPerformance = lockedPerformance();
  } else if (assignment.status === 'READY_TO_SEND') {
    currentStageOwner = 'VERIFIKATOR';
    verifierPerformance = lockedPerformance();
  } else if (assignment.status === 'COMPLETED') {
    currentStageOwner = 'NONE';
    verifierPerformance = lockedPerformance();
  } else if (assignment.status === 'REVOKED') {
    currentStageOwner = 'NONE';
    verifierPerformance = 'REVOKED';
  }

  const assignmentHistory = await prisma.verificationAssignment.findMany({
    where: { registration_id: assignment.registration_id },
    orderBy: { assigned_at: 'desc' },
    include: {
      verifier: { select: { id: true, name: true, nip: true, email: true } },
      assigned_by: { select: { id: true, name: true } },
      revoked_by: { select: { id: true, name: true } },
      documents: {
        where: { document_type: 'NOTA_DINAS_VERIFIKASI' },
        select: { id: true, document_no: true, version: true, status: true, created_at: true },
      },
    },
  });

  const notaDinas = assignment.documents.find(d => d.document_type === 'NOTA_DINAS_VERIFIKASI') || null;
  const resultDocuments = assignment.documents.filter(d => ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI', 'BERITA_ACARA_VERIFIKASI'].includes(d.document_type));
  const latestDraft = resultDocuments.find(d => ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'].includes(d.document_type)) || resultDocuments[0] || null;
  const beritaAcara = assignment.documents.find(d => d.document_type === 'BERITA_ACARA_VERIFIKASI') || null;
  const coreDistributor = assignment.registration.core_distributor_id
    ? await prisma.user.findUnique({ where: { id: assignment.registration.core_distributor_id }, select: { id: true, name: true, nip: true } })
    : null;
  // Progres paraf surat hasil: Pemaraf melihat apakah ia sudah memaraf, Kepala melihat kapan boleh mengesahkan.
  const gateActive = await pemarafGateActive(prisma);
  const parafRow = gateActive ? await findParaf(prisma, 'VERIFICATION_RESULT', assignment.id) : null;
  const parafInfo = gateActive ? {
    gate_active: true,
    ...parafProgress(parafRow),
    required: parafRow?.required_count ?? assignedPemarafIds(parafRow)?.length ?? 1,
  } : { gate_active: false, complete: true, signers: [], required: 0, assigned: null };
  // Pemaraf yang ditunjuk verifikator (nama + waktu paraf) untuk progres tanda tangan; tanpa penunjukan = yang sudah memaraf.
  if (gateActive) {
    const signedById = new Map(parafInfo.signers.filter(entry => !isDispensation(entry)).map(entry => [entry.id, entry]));
    const ids = parafInfo.assigned?.length ? parafInfo.assigned : [...signedById.keys()];
    const names = new Map((ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [])
      .map(account => [account.id, account.name]));
    parafInfo.pemaraf = ids.map(id => ({ id, name: names.get(id) || signedById.get(id)?.name || null, signed_at: signedById.get(id)?.signed_at || null }));
  }

  // Nama berkas asli kiriman penerbit (stored_files.file_name) untuk Studio Berkas, bukan nama generik.
  const metaFileIds = Object.entries(assignment.registration.foreign_metadata || {})
    .filter(([key, value]) => key.endsWith('_file_id') && typeof value === 'string' && value)
    .map(([, value]) => value);
  const linkedFileIds = [...new Set([...(assignment.registration.manuscript_files || []).map(file => file.file_id), ...metaFileIds].filter(Boolean))];
  const storedNames = new Map((linkedFileIds.length
    ? await prisma.storedFile.findMany({ where: { id: { in: linkedFileIds } }, select: { id: true, file_name: true } })
    : []).map(file => [file.id, file.file_name]));
  const registrationFiles = {
    manuscript_files: (assignment.registration.manuscript_files || []).map(file => ({ ...file, file_name: storedNames.get(file.file_id) || null })),
    uploaded_files: Object.fromEntries([...storedNames].map(([id, file_name]) => [id, { id, file_name }])),
  };

  return {
    assignment: {
      id: assignment.id,
      status: assignment.status,
      assigned_at: assignment.assigned_at,
      started_at: assignment.started_at,
      due_at: assignment.due_at,
      completed_at: assignment.completed_at,
      sla_outcome: assignment.sla_outcome,
      sla_working_days_used: assignment.sla_working_days_used,
      review_submitted_at: assignment.review_submitted_at,
      revoked_at: assignment.revoked_at,
      revoked_by: assignment.revoked_by,
      revocation_reason: assignment.revocation_reason,
      decision: assignment.decision,
      notes: assignment.notes,
      return_reason: assignment.return_reason,
      assignment_notes: assignment.assignment_notes,
      verifier: assignment.verifier,
      assigned_by: assignment.assigned_by,
      current_stage_owner: currentStageOwner,
      verifier_performance: verifierPerformance,
      sla: {
        due_at: assignment.due_at,
        is_overdue: Boolean(isOverdue),
        remaining_ms: remainingMs,
        duration_target: '2 hari kerja',
        started_at: slaStartedAt,
        completed_at: assignment.completed_at,
        target_minutes: 900,
        holidays: slaCalendar?.holidays || [],
        workdays: slaCalendar?.workdays || [],
        review_submitted_at: assignment.review_submitted_at,
        current_stage_owner: currentStageOwner,
        verifier_performance: verifierPerformance,
      },
    },
    registration: { ...assignment.registration, ...registrationFiles, core_distributor: coreDistributor },
    assignment_history: assignmentHistory,
    nota_dinas: notaDinas,
    latest_result_document: latestDraft,
    berita_acara: beritaAcara,
    result_documents: resultDocuments,
    paraf: parafInfo,
  };
};

export const getLatestVerificationAssignment = async (registrationId, user) => {
  requireRole(user, ['VERIFIKATOR', 'KEPALA_LPMQ', 'ADMIN_INTERNAL', 'SUPERADMIN']);
  const assignment = await prisma.verificationAssignment.findFirst({
    where: { registration_id: registrationId },
    orderBy: { assigned_at: 'desc' },
    include: {
      verifier: { select: { id: true, name: true, email: true, nip: true } },
    },
  });

  if (!assignment) {
    fail(404, 'Penugasan verifikasi untuk pengajuan ini tidak ditemukan.');
  }

  const isHead = user.roles.includes('KEPALA_LPMQ');
  const isAdmin = user.roles.includes('SUPERADMIN') || user.roles.includes('ADMIN_INTERNAL');
  if (!isHead && !isAdmin && assignment.verifier_id !== user.id) {
    fail(403, 'Anda tidak memiliki hak akses untuk memeriksa penugasan verifikator lain.');
  }

  return assignment;
};

export const revokeVerificationAssignment = (assignmentId, data, user, req) => prisma.$transaction(async tx => {
  requireRole(user, ['ADMIN_INTERNAL', 'SUPERADMIN']);
  const assignment = await lockVerificationAssignment(tx, assignmentId);

  if (assignment.status === 'COMPLETED') {
    fail(409, 'Penugasan verifikasi sudah selesai dan tidak dapat dicabut.');
  }
  if (assignment.status === 'REVOKED') {
    fail(409, 'Penugasan verifikasi sudah dicabut sebelumnya.');
  }
  if (['WAITING_APPROVAL', 'WAITING_SIGNATURE', 'READY_TO_SEND'].includes(assignment.status)) {
    fail(409, 'Penugasan verifikasi tidak dapat dicabut karena draf pemeriksaan sedang dalam proses telaah atau tanda tangan. Kembalikan draf ke verifikator terlebih dahulu.');
  }
  if (!['ASSIGNED', 'IN_PROGRESS'].includes(assignment.status)) {
    fail(409, `Penugasan tidak dapat dicabut pada status "${workStatusLabel(assignment.status)}".`);
  }

  const reg = await registration(tx, assignment.registration_id);
  if (reg.core_team_number) fail(409, 'Anggota tim inti pengajuan tidak dapat dicabut melalui alur ini.');
  const now = new Date();

  const updatedAssignment = await tx.verificationAssignment.update({
    where: { id: assignment.id },
    data: {
      status: 'REVOKED',
      revoked_at: now,
      revoked_by_id: user.id,
      revocation_reason: data.reason,
    },
  });
  await tx.verificationDocument.updateMany({
    where: { assignment_id: assignment.id, document_type: 'NOTA_DINAS_VERIFIKASI', status: 'ISSUED' },
    data: { status: 'REVOKED' },
  });

  await move(tx, reg, 'READY_FOR_VERIFICATION', user, `Penugasan verifikasi dicabut oleh ${user.name}: ${data.reason}`, req);
  await audit(tx, user, 'REVOKE_VERIFICATION_ASSIGNMENT', 'VerificationAssignment', assignment.id, updatedAssignment, req);

  await tx.notification.create({
    data: {
      user_id: assignment.verifier_id,
      registration_id: reg.id,
      type: 'ASSIGNMENT_REVOKED',
      title: `Penugasan verifikasi dicabut: ${reg.registration_no}`,
      payload: {
        assignment_id: assignment.id,
        registration_no: reg.registration_no,
        reason: data.reason,
        revoked_by: user.name,
        link: `/internal/verifications/${assignment.id}`,
      },
    },
  });

  return updatedAssignment;
}, transactionOptions);

export const reassignVerificationAssignment = async (assignmentId, data, user, req) => {
const createdFiles = [];
try { return await prisma.$transaction(async tx => {
  requireRole(user, ['ADMIN_INTERNAL', 'SUPERADMIN']);
  const assignment = await lockVerificationAssignment(tx, assignmentId);
  const coreTeamRegistration = await registration(tx, assignment.registration_id);
  if (coreTeamRegistration.core_team_number) fail(409, 'Anggota tim inti pengajuan tidak dapat diganti melalui alur ini.');

  if (assignment.status === 'COMPLETED') {
    fail(409, 'Penugasan verifikasi sudah selesai dan tidak dapat dialihkan.');
  }
  if (assignment.status === 'REVOKED') {
    fail(409, 'Penugasan verifikasi sudah dicabut sebelumnya.');
  }
  if (['WAITING_APPROVAL', 'WAITING_SIGNATURE', 'READY_TO_SEND'].includes(assignment.status)) {
    fail(409, 'Penugasan verifikasi tidak dapat dialihkan karena draf pemeriksaan sedang dalam proses telaah atau tanda tangan. Kembalikan draf ke verifikator terlebih dahulu.');
  }
  if (!['ASSIGNED', 'IN_PROGRESS'].includes(assignment.status)) {
    fail(409, `Penugasan tidak dapat dialihkan pada status "${workStatusLabel(assignment.status)}".`);
  }

  if (data.verifier_id === assignment.verifier_id) {
    fail(400, 'Verifikator pengganti harus berbeda dengan verifikator yang ditugaskan saat ini.');
  }

  const newVerifier = await tx.user.findUnique({
    where: { id: data.verifier_id },
    include: { roles: { include: { role: true } } },
  });
  if (!newVerifier || newVerifier.status !== 'ACTIVE' || !newVerifier.roles.some(item => item.role.code === 'VERIFIKATOR')) {
    fail(400, 'Pilih pengguna aktif dengan peran Verifikator.');
  }

  const reg = await registration(tx, assignment.registration_id);
  const intake = await tx.physicalMasterIntake.findUnique({ where: { registration_id: reg.id } });
  const assignedAt = new Date();
  const notaNo = await getNextDispositionNumber(tx, assignedAt);
  const now = assignedAt;

  const revokedAssignment = await tx.verificationAssignment.update({
    where: { id: assignment.id },
    data: {
      status: 'REVOKED',
      revoked_at: now,
      revoked_by_id: user.id,
      revocation_reason: data.reason,
    },
  });
  await tx.verificationDocument.updateMany({
    where: { assignment_id: assignment.id, document_type: 'NOTA_DINAS_VERIFIKASI', status: 'ISSUED' },
    data: { status: 'REVOKED' },
  });
  await audit(tx, user, 'REVOKE_FOR_REASSIGNMENT', 'VerificationAssignment', assignment.id, revokedAssignment, req);

  const dueAt = await calculateDueAt(tx, assignedAt, 2);
  const team = await dispositionTeamSnapshot(tx, reg.id);

  const previousNota = await tx.verificationDocument.findFirst({
    where: { registration_id: reg.id, document_type: 'NOTA_DINAS_VERIFIKASI' },
    orderBy: { version: 'desc' },
    select: { version: true },
  });

  const newAssignment = await tx.verificationAssignment.create({
    data: {
      registration_id: reg.id,
      verifier_id: newVerifier.id,
      assigned_by_id: user.id,
      assigned_at: assignedAt,
      due_at: dueAt,
      assignment_notes: data.notes || assignment.assignment_notes,
      status: 'ASSIGNED',
    },
  });

  const newNota = await tx.verificationDocument.create({
    data: {
      registration_id: reg.id,
      assignment_id: newAssignment.id,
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
        verifier_id: newVerifier.id,
        verifier_name: newVerifier.name,
        ...team,
        assigned_by_id: user.id,
        assigned_by_name: user.name,
        physical_receipt_no: intake?.receipt_no || null,
        volume_count: intake?.volume_count || null,
        assigned_at: assignedAt.toISOString(),
        due_at: dueAt.toISOString(),
        notes: data.notes || null,
        reassigned_from_assignment_id: assignment.id,
        reassignment_reason: data.reason,
      },
    },
  });
  const fileId = await archiveVerificationPdf(tx, newNota, user, assignedAt, createdFiles);
  const issuedNota = await tx.verificationDocument.update({ where: { id: newNota.id }, data: { file_id: fileId } });

  if (reg.status !== 'VERIFICATION_ASSIGNED') {
    await move(tx, reg, 'VERIFICATION_ASSIGNED', user, `Penugasan dialihkan kepada ${newVerifier.name} via Nota Dinas ${notaNo}: ${data.reason}`, req);
  } else {
    await audit(tx, user, 'REASSIGN_VERIFICATION', 'Registration', reg.id, { nota_no: notaNo, new_verifier_id: newVerifier.id, reason: data.reason }, req);
  }

  await audit(tx, user, 'CREATE_VERIFICATION_ASSIGNMENT', 'VerificationAssignment', newAssignment.id, newAssignment, req);
  await audit(tx, user, 'APPROVE_INTERNAL_VERIFICATION_MEMO', 'VerificationDocument', newNota.id, { file_id: fileId, approved_at: assignedAt }, req);

  await tx.notification.create({
    data: {
      user_id: assignment.verifier_id,
      registration_id: reg.id,
      type: 'ASSIGNMENT_REVOKED',
      title: `Penugasan verifikasi dialihkan: ${reg.registration_no}`,
      payload: {
        assignment_id: assignment.id,
        registration_no: reg.registration_no,
        reason: data.reason,
        revoked_by: user.name,
        link: `/internal/verifications/${assignment.id}`,
      },
    },
  });

  await tx.notification.create({
    data: {
      user_id: newVerifier.id,
      registration_id: reg.id,
      type: 'ASSIGNMENT',
      title: `Penugasan verifikasi ${reg.registration_no}`,
      payload: {
        assignment_id: newAssignment.id,
        link: `/internal/verifications/${newAssignment.id}`,
        nota_no: notaNo,
        assigned_at: assignedAt.toISOString(),
        due_at: dueAt.toISOString(),
      },
    },
  });

  return { assignment: newAssignment, nota_dinas: issuedNota, old_assignment: revokedAssignment };
}, transactionOptions); }
catch (error) {
  await cleanupGeneratedFiles(createdFiles);
  if (error.code === 'P2002') fail(409, 'Penerbitan disposisi berbenturan dengan transaksi lain. Muat ulang data dan coba lagi.');
  throw error;
}
};

export const getVerificationAttachment = async (documentId, fileId, user) => {
  const doc = await prisma.verificationDocument.findUnique({
    where: { id: documentId },
    include: { registration: true, assignment: true },
  });
  if (!doc) fail(404, 'Dokumen verifikasi tidak ditemukan.');

  const isHead = user.roles.includes('KEPALA_LPMQ');
  const isAdmin = user.roles.includes('SUPERADMIN') || user.roles.includes('ADMIN_INTERNAL');
  const isOwnerPublisher = user.roles.includes('PENERBIT') && user.publisherId === doc.registration.publisher_id;
  const isAssignedVerifier = user.roles.includes('VERIFIKATOR') && (user.id === doc.created_by_id || user.id === doc.assignment?.verifier_id);

  if (isOwnerPublisher) {
    if (doc.status !== 'SENT') {
      fail(403, 'Lampiran surat hasil verifikasi belum dapat diakses penerbit.');
    }
  } else if (!isHead && !isAdmin && !isAssignedVerifier) {
    fail(403, 'Anda tidak memiliki wewenang untuk mengakses lampiran dokumen ini.');
  }

  const attachments = doc.content_snapshot?.attachment_file_ids || [];
  if (!attachments.includes(fileId)) {
    fail(404, 'Berkas lampiran tidak terdaftar pada dokumen ini.');
  }

  const file = await prisma.storedFile.findUnique({ where: { id: fileId } });
  if (!file) fail(404, 'Berkas lampiran tidak ditemukan di penyimpanan.');

  return file;
};

// PR-VER-04: Persetujuan Kepala LPMQ (Epic E)
export const approveVerificationDocument = async (documentId, user, req) => {
const createdFiles = [];
let approvedResult;
try { approvedResult = await prisma.$transaction(async tx => {
  if (!user.roles.includes('KEPALA_LPMQ')) {
    fail(403, 'Persetujuan surat hasil verifikasi hanya dapat dilakukan oleh Kepala LPMQ.');
  }

  const doc = await tx.verificationDocument.findUnique({
    where: { id: documentId },
    include: { registration: true, assignment: true },
  });
  if (!doc) fail(404, 'Dokumen verifikasi tidak ditemukan.');
  if (!['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI', 'BERITA_ACARA_VERIFIKASI'].includes(doc.document_type)) {
    fail(400, 'Hanya dokumen hasil verifikasi yang memerlukan persetujuan.');
  }
  if (doc.status !== 'SUBMITTED') {
    fail(409, `Dokumen saat ini berstatus "${workStatusLabel(doc.status)}". Hanya dokumen yang berstatus Diajukan yang dapat disetujui.`);
  }

  const reg = await registration(tx, doc.registration_id);
  requireStatus(reg, ['WAITING_VERIFICATION_APPROVAL']);

  // Pemaraf yang ditunjuk memaraf lebih dulu (urutan bebas): aksinya dicatat sebagai paraf, pengesahan tetap oleh Kepala LPMQ.
  const parafSubject = doc.assignment_id || documentId;
  if (user.isPemaraf) {
    const paraf = await recordParaf(tx, 'VERIFICATION_RESULT', parafSubject, user, req);
    return { ...doc, paraf_only: true, paraf_complete: Boolean(paraf.signed_at) };
  }
  await requireParaf(tx, 'VERIFICATION_RESULT', parafSubject, user);

  const now = new Date();

  // Cari seluruh dokumen hasil verifikasi pada assignment ini yang SUBMITTED
  const relatedDocs = await tx.verificationDocument.findMany({
    where: {
      assignment_id: doc.assignment_id,
      document_type: { in: ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI', 'BERITA_ACARA_VERIFIKASI'] },
      status: 'SUBMITTED',
    },
  });

  const verifierUser = doc.assignment?.verifier_id
    ? await tx.user.findUnique({ where: { id: doc.assignment.verifier_id } })
    : (doc.created_by_id ? await tx.user.findUnique({ where: { id: doc.created_by_id } }) : null);

  const passedResult = relatedDocs.find(item =>
    ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'].includes(item.document_type)
    && item.content_snapshot?.decision === 'PASSED'
  );
  let payment = null;
  if (passedResult) {
    payment = await tx.paymentRecord.findFirst({ where: { registration_id: reg.id }, orderBy: { created_at: 'desc' } });
    if (!payment || !passedResult.content_snapshot?.billing_no || payment.billing_no !== passedResult.content_snapshot.billing_no) {
      fail(409, 'Surat lolos belum dapat disahkan: kode billing PNBP harus dicatat dan ditandatangani Verifikator terlebih dahulu.');
    }
  }
  const updatedDocs = [];
  for (const rDoc of relatedDocs) {
    const verifierSignature = await tx.verificationDocumentSignatory.findFirst({
      where: { document_id: rDoc.id, signer_user_id: verifierUser?.id, status: 'SIGNED' },
    });
    if (!verifierSignature || verifierSignature.document_hash !== computeDocumentHash(rDoc)) {
      fail(409, 'Kepala LPMQ hanya dapat mengesahkan dokumen yang telah ditandatangani Verifikator dan belum berubah isinya.');
    }
    const suppliedNumber = req?.body?.document_numbers?.[rDoc.document_type];
    let documentNo = rDoc.document_no || (typeof suppliedNumber === 'string' ? suppliedNumber.trim() : '');
    // B-03 / U-04: Nomor surat resmi dibuat otomatis jika diminta via auto_number atau tidak diisi manual
    if (!documentNo || documentNo.length < 3) {
      if (req?.body?.auto_number === true || req?.body?.auto_generate === true) {
        documentNo = await getNextDocumentNumber(tx, rDoc.document_type, now);
      }
    }
    if (documentNo.length < 3 || documentNo.length > 191) {
      fail(400, `Nomor resmi ${documentTypeLabel(rDoc.document_type)} wajib diisi (3–191 karakter) sebelum persetujuan.`);
    }
    if (await tx.verificationDocument.findFirst({ where: { document_no: documentNo, id: { not: rDoc.id } }, select: { id: true } })) {
      fail(409, `Nomor dokumen ${documentNo} sudah digunakan.`);
    }
    const contentSnapshot = rDoc.content_snapshot;
    const numberedDoc = { ...rDoc, document_no: documentNo, content_snapshot: contentSnapshot };
    const fileId = await archiveVerificationPdf(tx, numberedDoc, user, now, createdFiles);
    const updated = await tx.verificationDocument.update({
      where: { id: rDoc.id },
      data: {
        status: 'SIGNED',
        approved_by_id: user.id,
        approved_at: now,
        file_id: fileId,
        document_no: documentNo,
        content_snapshot: contentSnapshot,
        signature_status: 'SIGNED',
        signed_at: now,
      },
    });
    const archivedFile = await tx.storedFile.findUnique({ where: { id: fileId }, select: { checksum: true } });
    await tx.verificationDocumentSignatory.create({ data: {
      document_id: updated.id,
      signer_user_id: user.id,
      name_position_snapshot: `${user.name} (Kepala LPMQ)`,
      sign_order: 2,
      method: 'INTERNAL_APPROVAL',
      status: 'SIGNED',
      signed_at: now,
      document_hash: archivedFile.checksum,
    } });
    updatedDocs.push(updated);
  }

  const primaryUpdated = updatedDocs.find(d => d.id === documentId) || updatedDocs[0];

  // SLA telaah berakhir saat Kepala mengesahkan; pengiriman hasil dicatat terpisah.
  if (doc.assignment_id) {
    const startPoint = doc.assignment?.assigned_at || doc.assignment?.started_at || now;
    const workingDaysUsed = await countWorkingDays(tx, startPoint, now, { applyCutoff: true });
    const slaOutcome = determineVerificationSlaOutcome(doc.assignment?.due_at, now);
    const resultDocument = relatedDocs.find(item =>
      ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'].includes(item.document_type)
    );
    const decision = doc.assignment?.decision || resultDocument?.content_snapshot?.decision || 'PASSED';

    await tx.verificationAssignment.update({
      where: { id: doc.assignment_id },
      data: {
        status: 'READY_TO_SEND',
        completed_at: now,
        decision,
        sla_outcome: slaOutcome,
        sla_working_days_used: workingDaysUsed,
      },
    });
  }

  await move(tx, reg, 'VERIFICATION_APPROVED', user, `Draf hasil verifikasi disetujui secara internal oleh Kepala LPMQ (${user.name}).`, req);
  await audit(tx, user, 'APPROVE_VERIFICATION_RESULT', 'VerificationDocument', documentId, primaryUpdated, req);

  // Notifikasi ke Verifikator: dokumen telah disahkan dan siap dikirim.
  if (doc.created_by_id) {
    await tx.notification.create({
      data: {
        user_id: doc.created_by_id,
        registration_id: reg.id,
        type: 'DOCUMENT_APPROVED',
        title: `Surat hasil siap dikirim: ${reg.registration_no}`,
        payload: {
          document_id: documentId,
          registration_no: reg.registration_no,
          approver_name: user.name,
          link: `/internal/verifications/${doc.assignment_id}`,
        },
      },
    });
  }

  return primaryUpdated;
}, transactionOptions); }
catch (error) { await cleanupGeneratedFiles(createdFiles); throw error; }

  // PR-VER-04 & B-22: Pengiriman otomatis setelah pengesahan Kepala LPMQ (bila bukan Pemaraf)
  if (!approvedResult.paraf_only && !user.isPemaraf) {
    try {
      const dispatchRes = await dispatchVerificationResult(approvedResult.id, user, req);
      return dispatchRes.document || approvedResult;
    } catch (dispatchError) {
      console.error(`[Approve Verification Document] Pengiriman otomatis tertunda/gagal: ${dispatchError.message}`);
      await prisma.verificationDocument.update({
        where: { id: approvedResult.id },
        data: { dispatch_error: dispatchError.message },
      }).catch(err => console.warn('[Approve] Gagal mencatat dispatch_error:', err.message));

      const latestDoc = await prisma.verificationDocument.findUnique({
        where: { id: approvedResult.id },
        include: { assignment: true, registration: true },
      });
      return latestDoc || approvedResult;
    }
  }

  return approvedResult;
};

export const returnVerificationDocument = (documentId, data, user, req) => prisma.$transaction(async tx => {
  forbidPemaraf(user, 'mengembalikan draf surat hasil verifikasi');

  if (!user.roles.includes('KEPALA_LPMQ')) {
    fail(403, 'Pengembalian draf surat hasil verifikasi hanya dapat dilakukan oleh Kepala LPMQ.');
  }

  const doc = await tx.verificationDocument.findUnique({
    where: { id: documentId },
    include: { registration: true, assignment: true },
  });
  if (!doc) fail(404, 'Dokumen verifikasi tidak ditemukan.');
  if (!['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI', 'BERITA_ACARA_VERIFIKASI'].includes(doc.document_type)) {
    fail(400, 'Hanya dokumen hasil verifikasi yang dapat dikembalikan.');
  }
  if (doc.status !== 'SUBMITTED') {
    fail(409, `Dokumen saat ini berstatus "${workStatusLabel(doc.status)}". Hanya dokumen yang berstatus Diajukan yang dapat dikembalikan.`);
  }

  const reg = await registration(tx, doc.registration_id);
  requireStatus(reg, ['WAITING_VERIFICATION_APPROVAL']);

  const updated = await tx.verificationDocument.update({
    where: { id: documentId },
    data: {
      status: 'RETURNED',
    },
  });
  await clearParaf(tx, 'VERIFICATION_RESULT', doc.assignment_id || documentId);

  if (doc.assignment_id) {
    // Kembalikan seluruh dokumen hasil verifikasi terkait dalam penugasan ini secara atomik
    await tx.verificationDocument.updateMany({
      where: {
        assignment_id: doc.assignment_id,
        document_type: { in: ['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI', 'BERITA_ACARA_VERIFIKASI'] },
        status: 'SUBMITTED',
      },
      data: { status: 'RETURNED' },
    });

    // Transisi assignment kembali ke IN_PROGRESS dengan return_reason terstruktur
    await tx.verificationAssignment.update({
      where: { id: doc.assignment_id },
      data: {
        status: 'IN_PROGRESS',
        return_reason: data.reason,
      },
    });
  }

  await move(tx, reg, 'IN_VERIFICATION', user, `Draf surat hasil verifikasi dikembalikan oleh Kepala LPMQ: ${data.reason}`, req);
  await audit(tx, user, 'RETURN_VERIFICATION_RESULT', 'VerificationDocument', documentId, { ...updated, reason: data.reason }, req);

  if (doc.created_by_id) {
    await tx.notification.create({
      data: {
        user_id: doc.created_by_id,
        registration_id: reg.id,
        type: 'DRAFT_RETURNED',
        title: `Draf hasil verifikasi dikembalikan: ${reg.registration_no}`,
        payload: {
          assignment_id: doc.assignment_id,
          document_id: documentId,
          registration_no: reg.registration_no,
          reason: data.reason,
          returned_by: user.name,
          link: doc.assignment_id ? `/internal/verifications/${doc.assignment_id}` : '/internal/verifications',
        },
      },
    });
  }

  return updated;
}, transactionOptions);

// Endpoint Penandatanganan Dokumen Verifikasi (P0-02 & B-22)
export const signVerificationDocumentHandler = async (documentId, user, req) => {
  const result = await signVerificationDocument(documentId, user, req);
  if (result.paraf_only || user.isPemaraf) {
    return result;
  }

  // PR-VER-04 & B-22: Pengiriman otomatis setelah pengesahan Kepala LPMQ
  try {
    const dispatchRes = await dispatchVerificationResult(result.id, user, req);
    return dispatchRes.document || result;
  } catch (dispatchError) {
    console.error(`[Dispatch Verification Result] Pengiriman otomatis gagal: ${dispatchError.message}`);
    const latestDoc = await prisma.verificationDocument.findUnique({
      where: { id: result.id },
      include: { assignment: true, registration: true },
    });
    return latestDoc || result;
  }
};

// PR-VER-04 & B-22: Dispatcher Pengiriman Hasil Verifikasi & Penerbitan Tagihan PNBP
export const dispatchVerificationResult = async (documentId, user, req) => {
  const doc = await prisma.verificationDocument.findUnique({
    where: { id: documentId },
    include: {
      registration: {
        include: { publisher: { include: { user: true } } },
      },
      assignment: true,
      signatories: true,
    },
  });

  if (!doc) fail(404, 'Dokumen verifikasi tidak ditemukan.');
  if (!['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'].includes(doc.document_type)) {
    fail(400, 'Hanya dokumen Surat Hasil Verifikasi yang dapat dikirimkan kepada penerbit.');
  }
  if (doc.status === 'SENT') {
    fail(409, 'Surat hasil verifikasi sudah dikirimkan kepada penerbit sebelumnya.');
  }
  if (!['SIGNED', 'EMAIL_FAILED', 'EMAIL_QUEUED'].includes(doc.status)) {
    fail(409, `Surat hasil verifikasi belum ditandatangani secara lengkap (status dokumen: ${workStatusLabel(doc.status)}).`);
  }

  // Validasi seluruh penandatangan selesai
  await assertDocumentFullySigned(prisma, doc.id);

  const failDispatch = async (statusCode, message) => {
    await prisma.verificationDocument.update({
      where: { id: doc.id },
      data: { dispatch_error: message },
    }).catch(() => {});
    fail(statusCode, message);
  };

  // Periksa Berita Acara terkait (bila ada)
  const relatedBA = await prisma.verificationDocument.findFirst({
    where: {
      assignment_id: doc.assignment_id,
      document_type: 'BERITA_ACARA_VERIFIKASI',
    },
    include: { signatories: true },
  });

  if (relatedBA && !['SIGNED', 'SENT'].includes(relatedBA.status)) {
    await failDispatch(409, `Berita Acara Verifikasi belum selesai ditandatangani (status: ${workStatusLabel(relatedBA.status)}). Selesaikan penandatanganan Berita Acara terlebih dahulu.`);
  }

  const reg = doc.registration;
  if (!['VERIFICATION_APPROVED', 'AWAITING_PAYMENT', 'REVISION_REQUIRED', 'REJECTED'].includes(reg.status)) {
    await failDispatch(409, `Surat hasil verifikasi belum dapat dikirimkan pada status pengajuan "${statusLabel(reg.status)}".`);
  }

  // Email penerbit tidak lagi menahan penyampaian di portal; masalah email dicatat sesudahnya.
  const recipientName = reg.publisher?.legal_name || 'Penerbit';
  const decision = doc.content_snapshot?.decision || doc.assignment?.decision || 'PASSED';
  if (!['PASSED', 'REJECTED', 'REVISION_REQUIRED'].includes(decision)) {
    await failDispatch(409, 'Keputusan surat hasil verifikasi tidak dikenali. Muat ulang halaman lalu periksa kembali keputusan verifikasi.');
  }
  let approvedPayment = null;
  if (decision === 'PASSED') {
    approvedPayment = await prisma.paymentRecord.findFirst({ where: { registration_id: reg.id }, orderBy: { created_at: 'desc' } });
    if (!approvedPayment || approvedPayment.billing_no !== doc.content_snapshot?.billing_no) {
      await failDispatch(409, 'Surat belum dapat dikirim karena kode billing pada surat tidak cocok dengan tagihan PNBP.');
    }
  }

  // Klaim kepemilikan atomik: hanya 1 proses pengiriman yang berhak memproses dokumen
  // Transisikan status dari SIGNED / EMAIL_FAILED ke EMAIL_QUEUED untuk mencegah race condition.
  // Dokumen yang macet di EMAIL_QUEUED lebih dari 5 menit dapat diklaim ulang (stale reclaim).
  const staleThreshold = new Date(Date.now() - 5 * 60 * 1000);
  const isStaleClaim = doc.status === 'EMAIL_QUEUED';
  const whereClause = isStaleClaim
    ? { id: doc.id, status: 'EMAIL_QUEUED', updated_at: { lt: staleThreshold } }
    : { id: doc.id, status: { in: ['SIGNED', 'EMAIL_FAILED'] } };
  const claim = await prisma.verificationDocument.updateMany({
    where: whereClause,
    data: {
      status: 'EMAIL_QUEUED',
      dispatch_error: null,
    },
  });

  if (claim.count === 0) {
    const fresh = await prisma.verificationDocument.findUnique({ where: { id: doc.id } });
    if (fresh?.status === 'SENT') {
      return { success: true, document: fresh, message: 'Surat hasil verifikasi sudah dikirimkan sebelumnya.' };
    }
    fail(409, `Surat hasil verifikasi sedang dalam proses pengiriman atau belum siap dikirim (status: ${workStatusLabel(fresh?.status)}).`);
  }

  // 1. Penyampaian di portal penerbit (status, tagihan, notifikasi) dalam satu transaksi, tanpa menunggu email.
  let delivered;
  try {
    delivered = await prisma.$transaction(async tx => {
    const now = new Date();
    const updatedDoc = await tx.verificationDocument.update({
      where: { id: doc.id },
      data: {
        status: 'SENT',
        sent_at: now,
        sent_channel: 'PORTAL',
        sent_to: recipientName,
        dispatch_error: null,
      },
    });

    if (relatedBA) {
      await tx.verificationDocument.update({
        where: { id: relatedBA.id },
        data: {
          status: 'SENT',
          sent_at: now,
          sent_channel: 'INTERNAL',
          sent_to: 'Arsip Internal LPMQ',
        },
      });
    }

    // Completing dispatch must not move the review SLA endpoint from the Head's signature time.
    if (doc.assignment_id) {
      await tx.verificationAssignment.update({
        where: { id: doc.assignment_id },
        data: {
          status: 'COMPLETED',
          result_sent_at: now,
        },
      });
    }

    let payment = null;

    if (decision === 'PASSED') {
      await move(tx, reg, 'AWAITING_PAYMENT', user, `Surat hasil verifikasi disahkan dan dikirimkan otomatis kepada penerbit (${recipientName})`, req);

      if (approvedPayment && reg.fee_sla_snapshot?.total_fee !== undefined) {
        const updateData = {
          amount: new Prisma.Decimal(reg.fee_sla_snapshot.total_fee),
        };
        // Jangan timpa status bila pembayaran telah dilunasi atau diverifikasi
        if (!['PAID', 'VERIFIED'].includes(approvedPayment.status)) {
          updateData.status = 'UNPAID';
        }
        payment = await tx.paymentRecord.update({
          where: { id: approvedPayment.id },
          data: updateData,
        });
      } else {
        payment = approvedPayment;
      }

      if (reg.publisher?.user_id) {
        await tx.notification.create({
          data: {
            user_id: reg.publisher.user_id,
            registration_id: reg.id,
            type: 'VERIFICATION_RESULT_SENT',
            title: `Hasil Verifikasi: Naskah Lolos & Tagihan PNBP Diterbitkan (${reg.registration_no})`,
            payload: {
              document_id: doc.id,
              billing_id: payment?.id,
              billing_no: payment?.billing_no,
              amount: payment?.amount,
              expires_at: payment?.expires_at,
            },
          },
        });
      }
    } else if (decision === 'REVISION_REQUIRED') {
      await move(tx, reg, 'REVISION_REQUIRED', user, `Surat hasil verifikasi (Perlu Perbaikan) dikirimkan otomatis kepada penerbit (${recipientName})`, req);
      await tx.registration.update({
        where: { id: reg.id },
        data: { revision_source: 'VERIFICATION' },
      });

      if (reg.publisher?.user_id) {
        await tx.notification.create({
          data: {
            user_id: reg.publisher.user_id,
            registration_id: reg.id,
            type: 'VERIFICATION_RESULT_REVISION',
            title: `Hasil Verifikasi: Perbaikan Naskah Diperlukan (${reg.registration_no})`,
            payload: {
              document_id: doc.id,
              notes: doc.content_snapshot?.notes,
            },
          },
        });
      }
    } else {
      await move(tx, reg, 'REJECTED', user, `Surat penolakan hasil verifikasi dikirimkan otomatis kepada penerbit (${recipientName})`, req);

      if (reg.publisher?.user_id) {
        await tx.notification.create({
          data: {
            user_id: reg.publisher.user_id,
            registration_id: reg.id,
            type: 'VERIFICATION_RESULT_REJECTED',
            title: `Hasil Verifikasi: Naskah Ditolak (${reg.registration_no})`,
            payload: {
              document_id: doc.id,
              notes: doc.content_snapshot?.notes,
              link: `/publisher/registrations/${reg.id}`,
              new_application_path: '/publisher/new-registration',
            },
          },
        });
      }
    }

    await audit(tx, user, 'SEND_VERIFICATION_RESULT', 'VerificationDocument', doc.id, updatedDoc, req);
    return { document: updatedDoc, payment };
    }, transactionOptions);
  } catch (txError) {
    // Belum sampai ke portal: kembalikan ke Ditandatangani agar bisa dikirim ulang.
    await prisma.verificationDocument.update({
      where: { id: doc.id },
      data: {
        status: 'SIGNED',
        dispatch_error: `Gagal menyampaikan hasil ke portal penerbit: ${txError.message}`,
      },
    }).catch(() => {});
    fail(500, `Gagal menyampaikan hasil verifikasi ke portal penerbit: ${txError.message}. Silakan coba kirim ulang.`);
  }

  // 2. Email pemberitahuan terpisah: gagal email tidak membatalkan penyampaian di portal.
  const emailError = await deliverResultEmail({ ...doc, ...delivered.document, registration: reg }, decision, approvedPayment, user, req);
  return { ...delivered, document: { ...delivered.document, dispatch_error: emailError }, email_error: emailError };
};

const RESULT_EMAIL_TEMPLATE = { PASSED: 'VERIFICATION_PASSED', REJECTED: 'VERIFICATION_REJECTED', REVISION_REQUIRED: 'VERIFICATION_REVISION' };
const RESULT_EMAIL_SUBJECT = {
  PASSED: 'Hasil Verifikasi Mushaf: Naskah Memenuhi Syarat',
  REJECTED: 'Hasil Verifikasi Mushaf: Permohonan Naskah Ditolak',
  REVISION_REQUIRED: 'Hasil Verifikasi Mushaf: Perbaikan Diperlukan',
};
// Isi email hasil verifikasi untuk penerbit: kalimat siap baca, bukan kode keputusan atau tanggal mentah.
export function resultEmailMessage({ registration_no, title, decision, notes, letter_text, billing_no, billing_amount, billing_expires_at }) {
  return [
    RESULT_EMAIL_SUBJECT[decision],
    '',
    `Nomor registrasi: ${registration_no}`,
    `Judul naskah: ${title}`,
    ...(notes ? [`Catatan verifikator: ${notes}`] : []),
    ...(billing_no ? [`Kode billing SIMPONI: ${billing_no}`, `Jumlah tagihan: Rp ${Number(billing_amount || 0).toLocaleString('id-ID')}`] : []),
    ...(billing_no && billing_expires_at ? [`Batas waktu bayar: ${jakartaDateTimeLabel(billing_expires_at)}`] : []),
    ...(letter_text ? ['', letter_text] : []),
    '',
    'Surat resmi dan langkah berikutnya tersedia di portal Layanan Tashih LPMQ.',
  ].join('\n');
}
export const EMAIL_FAILED_PREFIX = 'Hasil sudah tampil di portal penerbit, tetapi email pemberitahuan gagal: ';

// Kirim email hasil verifikasi; null bila berhasil, pesan galat bila gagal (dicatat di dispatch_error).
async function deliverResultEmail(doc, decision, approvedPayment, user = null, req = null) {
  const reg = doc.registration;
  const recipientEmail = reg.publisher?.user?.email || reg.publisher?.email;
  let emailError = null;
  try {
    if (!recipientEmail || typeof recipientEmail !== 'string' || !recipientEmail.includes('@')) {
      throw new Error('alamat email penerbit tidak ditemukan atau tidak valid. Perbarui kontak akun penerbit lalu kirim ulang email.');
    }
    const payload = {
      registration_no: reg.registration_no,
      title: reg.title,
      decision,
      notes: doc.content_snapshot?.notes || '',
      letter_text: doc.content_snapshot?.letter_text || '',
      billing_no: approvedPayment?.billing_no || null,
      billing_amount: approvedPayment ? String(reg.fee_sla_snapshot?.total_fee ?? approvedPayment.amount) : null,
      billing_expires_at: approvedPayment?.expires_at || null,
    };
    await sendOutboxEmail(prisma, {
      registrationId: reg.id,
      documentId: doc.id,
      idempotencyKey: `send_verification_${doc.id}_v${doc.version}`,
      recipientEmail,
      recipientName: reg.publisher?.legal_name || 'Penerbit',
      subject: `${RESULT_EMAIL_SUBJECT[decision]} (${reg.registration_no})`,
      template: RESULT_EMAIL_TEMPLATE[decision],
      payload: { ...payload, message: resultEmailMessage(payload) },
    });
  } catch (error) {
    emailError = `${EMAIL_FAILED_PREFIX}${error.message}`;
  }
  await prisma.verificationDocument.update({ where: { id: doc.id }, data: { dispatch_error: emailError } }).catch(() => {});
  if (emailError && user) {
    await audit(prisma, user, 'SEND_VERIFICATION_EMAIL_FAILED', 'VerificationDocument', doc.id, { error: emailError }, req).catch(() => {});
  }
  return emailError;
}

const loadSentResultDoc = documentId => prisma.verificationDocument.findUnique({
  where: { id: documentId },
  include: { registration: { include: { publisher: { include: { user: true } } } }, assignment: true },
});

// Kirim ulang email untuk hasil yang sudah tampil di portal (tidak mengubah status permohonan).
async function resendResultEmail(doc, user = null, req = null) {
  const decision = doc.content_snapshot?.decision || doc.assignment?.decision || 'PASSED';
  const approvedPayment = decision === 'PASSED'
    ? await prisma.paymentRecord.findFirst({ where: { registration_id: doc.registration_id }, orderBy: { created_at: 'desc' } })
    : null;
  return deliverResultEmail(doc, decision, approvedPayment, user, req);
}

// Latar belakang: coba ulang email hasil verifikasi yang gagal, maksimal 10 kali per surat.
export async function retryFailedVerificationEmails({ limit = 20 } = {}) {
  const docs = await prisma.verificationDocument.findMany({
    where: { status: 'SENT', dispatch_error: { startsWith: EMAIL_FAILED_PREFIX } },
    orderBy: { sent_at: 'asc' },
    take: limit,
    select: { id: true, version: true },
  });
  let sent = 0;
  for (const { id, version } of docs) {
    const outbox = await prisma.emailOutbox.findUnique({ where: { idempotency_key: `send_verification_${id}_v${version}` } });
    if (outbox?.retry_count >= 10) continue;
    const doc = await loadSentResultDoc(id);
    if (doc && !(await resendResultEmail(doc))) sent++;
  }
  return { checked: docs.length, sent };
}

// Endpoint kirim ulang hasil verifikasi (idempoten)
export const sendVerificationResult = async (documentId, data, user, req) => {
  requireRole(user, ['VERIFIKATOR', 'SUPERADMIN', 'ADMIN_INTERNAL']);

  const doc = await prisma.verificationDocument.findUnique({
    where: { id: documentId },
    include: { assignment: true },
  });

  if (!doc) fail(404, 'Dokumen verifikasi tidak ditemukan.');
  if (doc.status === 'SENT') {
    fail(409, 'Surat hasil verifikasi sudah dikirimkan kepada penerbit sebelumnya.');
  }
  const isPrivileged = user.roles?.includes('SUPERADMIN') || user.role === 'SUPERADMIN' || user.roles?.includes('ADMIN_INTERNAL');
  if (doc.assignment && doc.assignment.verifier_id !== user.id && !isPrivileged) {
    fail(403, 'Anda bukan verifikator yang ditugaskan untuk mengirimkan surat hasil pengajuan ini.');
  }

  return dispatchVerificationResult(documentId, user, req);
};

// Retry pengiriman email hasil verifikasi yang sempat gagal
export const retryVerificationEmail = async (documentId, user, req) => {
  requireRole(user, ['VERIFIKATOR', 'SUPERADMIN', 'ADMIN_INTERNAL']);

  const doc = await prisma.verificationDocument.findUnique({
    where: { id: documentId },
    include: { assignment: true },
  });

  if (!doc) fail(404, 'Dokumen verifikasi tidak ditemukan.');
  const emailFailedAfterPortal = doc.status === 'SENT' && doc.dispatch_error?.startsWith(EMAIL_FAILED_PREFIX);
  if (!emailFailedAfterPortal && !['EMAIL_FAILED', 'EMAIL_QUEUED'].includes(doc.status)) {
    fail(409, `Hanya dokumen yang emailnya gagal terkirim yang dapat dicoba kirim ulang (status saat ini: ${workStatusLabel(doc.status)}).`);
  }
  const isPrivileged = user.roles?.includes('SUPERADMIN') || user.role === 'SUPERADMIN' || user.roles?.includes('ADMIN_INTERNAL');
  if (doc.assignment && doc.assignment.verifier_id !== user.id && !isPrivileged) {
    fail(403, 'Anda bukan verifikator yang ditugaskan untuk naskah ini.');
  }

  if (emailFailedAfterPortal) {
    const emailError = await resendResultEmail(await loadSentResultDoc(documentId), user, req);
    if (emailError) fail(502, emailError);
    return { success: true, document: await prisma.verificationDocument.findUnique({ where: { id: documentId } }) };
  }
  return dispatchVerificationResult(documentId, user, req);
};

// Penimpaan (override) darurat paraf hasil verifikasi oleh Super Admin
export const overrideVerificationParaf = async (documentId, data, user, req) => {
  return prisma.$transaction(async tx => {
    const doc = await tx.verificationDocument.findUnique({ where: { id: documentId } });
    if (!doc) fail(404, 'Dokumen verifikasi tidak ditemukan.');
    const parafSubject = doc.assignment_id || documentId;
    return overrideParafByAdmin(tx, 'VERIFICATION_RESULT', parafSubject, user, data?.reason, req);
  }, transactionOptions);
};

export const getVerificationDocument = async (documentId, user) => {
  const doc = await prisma.verificationDocument.findUnique({
    where: { id: documentId },
    include: {
      registration: {
        include: {
          publisher: { select: { id: true, legal_name: true, entity_type: true } },
          service_type: true,
          payment_records: { orderBy: { created_at: 'desc' } },
        },
      },
      assignment: {
        select: { id: true, verifier_id: true },
      },
      created_by: { select: { id: true, name: true, nip: true } },
      approved_by: { select: { id: true, name: true, nip: true } },
      signatories: {
        orderBy: { sign_order: 'asc' },
        include: { signer: { select: { id: true, name: true, nip: true } } },
      },
    },
  });
  if (!doc) fail(404, 'Dokumen verifikasi tidak ditemukan.');

  const isHead = user.roles.includes('KEPALA_LPMQ');
  const isAdmin = user.roles.includes('SUPERADMIN') || user.roles.includes('ADMIN_INTERNAL');
  const isVerifier = user.roles.includes('VERIFIKATOR');
  const isStaffReader = user.roles.some(r => ['DOKUMENTATOR', 'DISTRIBUTOR', 'PENTASHIH'].includes(r));
  const isOwnerPublisher = user.roles.includes('PENERBIT') && user.publisherId === doc.registration.publisher_id;

  if (isOwnerPublisher) {
    // SENT = surat hasil/BA sudah dikirim; ISSUED = status final Disposisi/Nota Dinas (tidak pernah melalui SENT)
    if (!['SENT', 'ISSUED'].includes(doc.status)) {
      fail(403, 'Surat hasil verifikasi belum dikirimkan kepada Anda.');
    }
    delete doc.dispatch_error; // pesan teknis server email, hanya untuk petugas
  } else if (isVerifier && !isHead && !isAdmin && !isStaffReader) {
    const isAssigned = doc.assignment?.verifier_id === user.id || doc.created_by_id === user.id;
    if (!isAssigned) {
      fail(403, 'Anda tidak memiliki hak akses untuk memeriksa dokumen penugasan verifikator lain.');
    }
  } else if (!isHead && !isAdmin && !isStaffReader) {
    fail(403, 'Anda tidak memiliki hak akses untuk membaca dokumen ini.');
  }

  return doc;
};
