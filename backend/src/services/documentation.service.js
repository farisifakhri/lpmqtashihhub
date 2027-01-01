import { randomUUID } from 'node:crypto';
import { prisma } from '../config/database.js';
import { fail, requireRole, registration, audit, move, requireCoreTeamMember, documenterRecipientIds, rejectRevokedStt } from './workflow-utils.js';

const parseMetadata = (raw) => {
  if (typeof raw === 'object' && raw !== null) return raw;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw || '{}'); } catch { return {}; }
  }
  return {};
};

const summarizePrintingState = (reg, meta) => {
  const officialDocs = Array.isArray(reg.official_documents) ? reg.official_documents : [];
  const stt = officialDocs.find((d) => d.document_type === 'SURAT_TANDA_TASHIH' && d.status === 'ISSUED')
    || officialDocs.find((d) => d.document_type === 'SURAT_TANDA_TASHIH')
    || null;
  const sttSnap = parseMetadata(stt?.content_snapshot);

  const sizesList = Array.isArray(meta.sizes) ? meta.sizes : [];
  const totalOplahAllowed = Number(sttSnap.total_oplah)
    || sizesList.reduce((acc, curr) => acc + (Number(curr.oplah) || 0), 0)
    || Number(meta.oplah)
    || 0;

  const reports = Array.isArray(meta.printing_reports) ? [...meta.printing_reports] : [];
  const totalOplahPrinted = reports.reduce((acc, curr) => acc + (Number(curr.oplah_printed) || 0), 0);
  const remainingOplah = Math.max(0, totalOplahAllowed - totalOplahPrinted);
  const isQuotaExceeded = totalOplahAllowed > 0 && totalOplahPrinted > totalOplahAllowed;

  const exemplarItem = (reg.documentation_items || []).find((item) => item.item_type === 'PHYSICAL_EXEMPLAR_RECEIVED')
    || reg.documentation_items?.[0]
    || null;
  const hasReportedExemplar = reports.some((r) => r.exemplar_sent === true);
  const isExemplarReceived = exemplarItem?.status === 'RECEIVED' || (exemplarItem?.quantity_actual || 0) >= 5;

  let exemplarDeliveryStatus = 'PENDING';
  if (isExemplarReceived) {
    exemplarDeliveryStatus = 'RECEIVED';
  } else if (hasReportedExemplar) {
    exemplarDeliveryStatus = 'SENT';
  }

  return {
    stt,
    summary: {
      total_oplah_allowed: totalOplahAllowed,
      total_oplah_printed: totalOplahPrinted,
      remaining_oplah: remainingOplah,
      percentage_printed: totalOplahAllowed > 0 ? Math.min(100, Math.round((totalOplahPrinted / totalOplahAllowed) * 100)) : 0,
      is_quota_exceeded: isQuotaExceeded,
      has_delivered_exemplars: hasReportedExemplar || isExemplarReceived,
      exemplar_delivery_status: exemplarDeliveryStatus,
      exemplar_received_by_lpmq: isExemplarReceived,
      target_exemplars: 5,
      actual_exemplars_received: exemplarItem?.quantity_actual || 0,
      exemplar_receipt: meta.exemplar_receipt || null,
    },
    reports: reports.sort((a, b) => new Date(b.created_at || b.print_date) - new Date(a.created_at || a.print_date)),
  };
};

const formatAuditEntry = (entry, docMap) => {
  const after = parseMetadata(entry.after_json);
  const doc = entry.subject_type === 'OfficialDocument' ? docMap.get(entry.subject_id) : null;
  return {
    id: entry.id,
    action: entry.action,
    subject_type: entry.subject_type,
    subject_id: entry.subject_id,
    document_no: doc?.document_no || after.document_no || null,
    document_type: doc?.document_type || after.document_type || null,
    notes: after.notes || after.reason || after.storage_location?.archive_code || null,
    actor: entry.actor ? { id: entry.actor.id, name: entry.actor.name } : null,
    created_at: entry.created_at,
  };
};

export async function getDocumentationDetail(id, user) {
  // DISTRIBUTOR hanya baca: halaman /internal/documents juga dibuka role ini untuk alur STT
  requireRole(user, ['DOKUMENTATOR', 'ADMIN_INTERNAL', 'DISTRIBUTOR', 'KEPALA_LPMQ', 'SUPERADMIN']);
  
  const reg = await prisma.registration.findUnique({
    where: { id },
    include: {
      publisher: { select: { id: true, legal_name: true, user: { select: { email: true } } } },
      service_type: { select: { id: true, name: true, duration_initial: true } },
      manuscript_files: {
        select: { id: true, type: true, file_id: true, file_size: true, version: true, mime_type: true, created_at: true },
        orderBy: { created_at: 'desc' },
      },
      physical_master_intake: true,
      verification_documents: {
        select: {
          id: true,
          document_type: true,
          document_no: true,
          version: true,
          status: true,
          file_id: true,
          created_at: true,
          updated_at: true,
          sent_at: true,
          created_by: { select: { name: true } },
        },
        orderBy: [{ document_type: 'asc' }, { version: 'desc' }],
      },
      official_documents: {
        select: {
          id: true,
          document_type: true,
          document_no: true,
          version: true,
          status: true,
          qr_token: true,
          file_id: true,
          issued_at: true,
          valid_until: true,
          created_at: true,
          content_snapshot: true,
        },
        orderBy: { version: 'desc' },
      },
      documentation_items: {
        orderBy: { checked_at: 'desc' },
      },
      status_histories: {
        include: { actor: { select: { id: true, name: true } } },
        orderBy: { changed_at: 'desc' },
      },
    },
  });

  if (!reg) fail(404, 'Pengajuan tidak ditemukan.');
  requireCoreTeamMember(reg, user);

  // Berkas yang dilampirkan saat pendaftaran tidak menyalin ukuran dan jenisnya; ambil dari berkas aslinya.
  const incomplete = (reg.manuscript_files || []).filter((file) => !file.mime_type);
  if (incomplete.length) {
    const stored = await prisma.storedFile.findMany({
      where: { id: { in: incomplete.map((file) => file.file_id) } },
      select: { id: true, mime_type: true, file_size: true },
    });
    for (const file of incomplete) {
      const source = stored.find((item) => item.id === file.file_id);
      if (source) Object.assign(file, { mime_type: source.mime_type, file_size: source.file_size });
    }
  }

  const metadata = parseMetadata(reg.foreign_metadata);
  const docArchive = metadata.documentation_archive || null;
  const printing = summarizePrintingState(reg, metadata);

  const officialDocMap = new Map((reg.official_documents || []).map((doc) => [doc.id, doc]));
  const officialDocIds = [...officialDocMap.keys()];
  const rawAuditLogs = prisma.auditLog?.findMany
    ? await prisma.auditLog.findMany({
        where: {
          OR: [
            { subject_type: 'Registration', subject_id: id },
            ...(officialDocIds.length ? [{ subject_type: 'OfficialDocument', subject_id: { in: officialDocIds } }] : []),
          ],
        },
        include: { actor: { select: { id: true, name: true } } },
        orderBy: { created_at: 'desc' },
        take: 50,
      })
    : [];

  return {
    registration: {
      id: reg.id,
      registration_no: reg.registration_no,
      title: reg.title,
      status: reg.status,
      registration_type: reg.registration_type,
      stage_entered_at: reg.stage_entered_at,
      created_at: reg.created_at,
    },
    publisher: reg.publisher,
    service_type: reg.service_type,
    physical_intake: reg.physical_master_intake,
    manuscript_files: reg.manuscript_files,
    verification_documents: reg.verification_documents || [],
    official_documents: reg.official_documents,
    documentation_items: reg.documentation_items,
    documentation_archive: docArchive,
    printing_reports: printing.reports,
    printing_summary: printing.summary,
    status_histories: reg.status_histories || [],
    audit_logs: rawAuditLogs.map((entry) => formatAuditEntry(entry, officialDocMap)),
  };
}

export const recordDocumentationArchive = (id, data, user, req) => prisma.$transaction(async tx => {
  requireRole(user, ['DOKUMENTATOR', 'ADMIN_INTERNAL', 'SUPERADMIN']);
  const reg = await registration(tx, id);
  requireCoreTeamMember(reg, user);

  const isBothYes = Boolean(data.has_master_documentation && data.has_received_5_exemplars);

  // 1. Catat / perbarui documentation_items
  let docItem = await tx.documentationItem.findFirst({
    where: { registration_id: id, item_type: 'PHYSICAL_EXEMPLAR_RECEIVED' },
  });

  if (docItem) {
    docItem = await tx.documentationItem.update({
      where: { id: docItem.id },
      data: {
        quantity_actual: data.has_received_5_exemplars ? 5 : 0,
        status: isBothYes ? 'RECEIVED' : 'PENDING',
        checked_by: user.id,
        checked_at: new Date(),
      },
    });
  } else {
    docItem = await tx.documentationItem.create({
      data: {
        registration_id: id,
        item_type: 'PHYSICAL_EXEMPLAR_RECEIVED',
        quantity_target: 5,
        quantity_actual: data.has_received_5_exemplars ? 5 : 0,
        status: isBothYes ? 'RECEIVED' : 'PENDING',
        checked_by: user.id,
        checked_at: new Date(),
      },
    });
  }

  // 2. Simpan metadata arsip & survey
  const existingMeta = parseMetadata(reg.foreign_metadata);
  const previousArchive = existingMeta.documentation_archive || null;

  const rawStorage = data.storage_location || {};
  const normalizedStorage = isBothYes
    ? {
        cabinet: rawStorage.cabinet || '',
        shelf: rawStorage.shelf || rawStorage.rack || '',
        archive_code: rawStorage.archive_code || rawStorage.archive_box || '',
        notes: rawStorage.notes || '',
      }
    : null;

  const documentationArchive = {
    has_master_documentation: Boolean(data.has_master_documentation),
    has_received_5_exemplars: Boolean(data.has_received_5_exemplars),
    storage_location: normalizedStorage,
    survey: data.survey || {},
    recorded_by: { id: user.id, name: user.name },
    recorded_at: new Date().toISOString(),
  };

  const updatedForeignMeta = {
    ...existingMeta,
    documentation_archive: documentationArchive,
  };

  await tx.registration.update({
    where: { id },
    data: { foreign_metadata: updatedForeignMeta },
  });

  // 3. Transisi status layanan otomatis:
  // Jika 5 eksemplar fisik sudah diterima dan kode rak diisi -> COMPLETED
  // Jika status masih STT_ISSUED dan proses dokumentasi dimulai -> DOCUMENTATION_IN_PROGRESS
  if (isBothYes && normalizedStorage?.archive_code && ['STT_ISSUED', 'DOCUMENTATION_IN_PROGRESS'].includes(reg.status)) {
    await move(tx, reg, 'COMPLETED', user, 'Dokumentasi arsip dan penerimaan 5 eksemplar fisik telah tuntas diverifikasi', req);

    const publisherUser = await tx.publisher.findUnique({
      where: { id: reg.publisher_id },
      select: { user_id: true },
    });
    if (publisherUser?.user_id) {
      await tx.notification.create({
        data: {
          user_id: publisherUser.user_id,
          registration_id: reg.id,
          type: 'REGISTRATION_COMPLETED',
          title: 'Layanan Pentashihan Selesai Paripurna',
          payload: {
            link: '/publisher/documents',
            registration_no: reg.registration_no,
            message: `Seluruh rangkaian layanan tanda tashih untuk ${reg.title} telah selesai dan terarsip resmi.`,
          },
        },
      });
    }
  } else if (reg.status === 'STT_ISSUED' && !isBothYes) {
    await move(tx, reg, 'DOCUMENTATION_IN_PROGRESS', user, 'Proses pencatatan dokumentasi dan penyerahan eksemplar fisik dimulai', req);
  }

  // 4. Catat audit log dengan snapshot sebelumnya
  await audit(tx, user, 'RECORD_DOCUMENTATION_ARCHIVE', 'Registration', id, documentationArchive, req, previousArchive);

  return {
    documentation_item: docItem,
    documentation_archive: documentationArchive,
  };
}, { isolationLevel: 'ReadCommitted' });

// Dokumentator tim inti langsung mencatat 5 eksemplar hasil cetak yang tiba di LPMQ.
export const receiveExemplars = (id, data, user, req) => prisma.$transaction(async tx => {
  requireRole(user, ['DOKUMENTATOR', 'ADMIN_INTERNAL', 'SUPERADMIN']);
  const reg = await registration(tx, id);
  requireCoreTeamMember(reg, user);
  if (!['STT_ISSUED', 'DOCUMENTATION_IN_PROGRESS', 'COMPLETED'].includes(reg.status)) {
    fail(409, 'Penerimaan 5 eksemplar baru dapat dicatat setelah Surat Tanda Tashih (STT) terbit.');
  }

  let docItem = await tx.documentationItem.findFirst({
    where: { registration_id: id, item_type: 'PHYSICAL_EXEMPLAR_RECEIVED' },
  });
  if (docItem && (docItem.status === 'RECEIVED' || docItem.quantity_actual >= 5)) {
    fail(409, '5 eksemplar untuk pengajuan ini sudah tercatat diterima.');
  }
  const itemData = { quantity_actual: 5, status: 'RECEIVED', checked_by: user.id, checked_at: new Date() };
  docItem = docItem
    ? await tx.documentationItem.update({ where: { id: docItem.id }, data: itemData })
    : await tx.documentationItem.create({ data: { registration_id: id, item_type: 'PHYSICAL_EXEMPLAR_RECEIVED', quantity_target: 5, ...itemData } });

  const existingMeta = parseMetadata(reg.foreign_metadata);
  const lastShipment = (existingMeta.printing_reports || []).filter(r => r.exemplar_sent).at(-1) || null;
  const receipt = {
    received_date: data.received_date,
    notes: data.notes || null,
    courier: lastShipment?.exemplar_courier || null,
    tracking_no: lastShipment?.exemplar_tracking_no || null,
    received_by: { id: user.id, name: user.name },
    recorded_at: new Date().toISOString(),
  };
  // Arsip yang sudah diisi ikut ditandai sudah menerima eksemplar agar formulir arsip tidak berlawanan.
  const archive = existingMeta.documentation_archive
    ? { ...existingMeta.documentation_archive, has_received_5_exemplars: true }
    : undefined;
  await tx.registration.update({
    where: { id },
    data: { foreign_metadata: { ...existingMeta, exemplar_receipt: receipt, ...(archive ? { documentation_archive: archive } : {}) } },
  });

  if (reg.status === 'STT_ISSUED') {
    await move(tx, reg, 'DOCUMENTATION_IN_PROGRESS', user, '5 eksemplar hasil cetak diterima Dokumentator LPMQ', req);
  }

  const publisherUser = await tx.publisher.findUnique({ where: { id: reg.publisher_id }, select: { user_id: true } });
  if (publisherUser?.user_id) {
    await tx.notification.create({
      data: {
        user_id: publisherUser.user_id,
        registration_id: reg.id,
        type: 'EXEMPLAR_RECEIVED',
        title: '5 Eksemplar Hasil Cetak Diterima LPMQ',
        payload: {
          link: `/publisher/registrations/${reg.id}`,
          registration_no: reg.registration_no,
          message: `5 eksemplar ${reg.title} telah diterima Dokumentator LPMQ pada ${data.received_date}.`,
        },
      },
    });
  }

  await audit(tx, user, 'RECEIVE_EXEMPLARS', 'Registration', id, receipt, req);
  return { documentation_item: docItem, exemplar_receipt: receipt };
}, { isolationLevel: 'ReadCommitted' });

export async function getPrintingReports(id, user) {
  requireRole(user, ['PENERBIT', 'DOKUMENTATOR', 'ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN']);
  const reg = await prisma.registration.findUnique({
    where: { id },
    include: {
      publisher: { select: { id: true, legal_name: true, phone: true, user: { select: { email: true } } } },
      service_type: { select: { id: true, name: true, service_kind: true } },
      official_documents: {
        where: { document_type: 'SURAT_TANDA_TASHIH' },
        orderBy: { version: 'desc' },
      },
      documentation_items: {
        where: { item_type: 'PHYSICAL_EXEMPLAR_RECEIVED' },
      },
    },
  });

  if (!reg) fail(404, 'Pengajuan tidak ditemukan.');

  if (user.roles.includes('PENERBIT') && !user.roles.some(r => ['ADMIN_INTERNAL', 'SUPERADMIN', 'DOKUMENTATOR'].includes(r))) {
    if (!user.publisherId || reg.publisher_id !== user.publisherId) {
      fail(403, 'Anda tidak memiliki hak akses untuk melihat data pencetakan permohonan ini.');
    }
  } else {
    requireCoreTeamMember(reg, user);
  }

  const meta = parseMetadata(reg.foreign_metadata);
  const { stt, summary, reports } = summarizePrintingState(reg, meta);

  return {
    registration_id: reg.id,
    registration_no: reg.registration_no,
    title: reg.title,
    publisher: reg.publisher,
    status: reg.status,
    stt: stt ? {
      id: stt.id,
      document_no: stt.document_no,
      status: stt.status,
      issued_at: stt.issued_at,
      valid_until: stt.valid_until,
      qr_token: stt.qr_token,
      is_valid: stt.status === 'ISSUED' && (!stt.valid_until || new Date(stt.valid_until) >= new Date()),
    } : null,
    summary,
    reports,
  };
}

export const createPrintingReport = (id, data, user, req) => prisma.$transaction(async tx => {
  requireRole(user, ['PENERBIT', 'ADMIN_INTERNAL', 'SUPERADMIN']);
  const reg = await registration(tx, id);

  if (user.roles.includes('PENERBIT') && !user.roles.some(r => ['ADMIN_INTERNAL', 'SUPERADMIN'].includes(r))) {
    if (!user.publisherId || reg.publisher_id !== user.publisherId) {
      fail(403, 'Anda tidak berhak melaporkan pencetakan untuk permohonan ini.');
    }
  }

  const hasStt = await tx.officialDocument.findFirst({
    where: { registration_id: id, document_type: 'SURAT_TANDA_TASHIH', status: 'ISSUED' },
  });
  if (!hasStt) await rejectRevokedStt(tx, id, 'Laporan pencetakan tidak dapat dikirim karena STT pengajuan ini sudah dicabut oleh Kepala LPMQ.');
  if (!hasStt && !['STT_ISSUED', 'DOCUMENTATION_IN_PROGRESS', 'COMPLETED'].includes(reg.status)) {
    fail(409, 'Laporan pencetakan baru dapat disampaikan setelah Surat Tanda Tashih (STT) resmi diterbitkan.');
  }

  const existingMeta = (typeof reg.foreign_metadata === 'object' && reg.foreign_metadata !== null)
    ? reg.foreign_metadata
    : (typeof reg.foreign_metadata === 'string' ? JSON.parse(reg.foreign_metadata || '{}') : {});

  const currentReports = Array.isArray(existingMeta.printing_reports) ? existingMeta.printing_reports : [];

  // Izin oplah di STT adalah batas keras: total laporan cetak tidak boleh melebihinya (izin 0 = belum tercatat, tidak dibatasi).
  const { summary: quota } = summarizePrintingState({ official_documents: hasStt ? [hasStt] : [] }, existingMeta);
  const requested = Number(data.oplah_printed);
  if (quota.total_oplah_allowed > 0 && quota.total_oplah_printed + requested > quota.total_oplah_allowed) {
    fail(422, `Jumlah oplah melebihi sisa kuota izin STT. Sisa kuota: ${quota.remaining_oplah.toLocaleString('id-ID')} eksemplar dari izin ${quota.total_oplah_allowed.toLocaleString('id-ID')} eksemplar.`);
  }

  const newReport = {
    id: randomUUID(),
    batch_no: Number(data.batch_no || currentReports.length + 1),
    print_date: data.print_date,
    oplah_printed: Number(data.oplah_printed),
    printer_name: data.printer_name,
    printer_location: data.printer_location,
    exemplar_sent: Boolean(data.exemplar_sent),
    exemplar_courier: data.exemplar_sent ? (data.exemplar_courier || null) : null,
    exemplar_dispatch_date: data.exemplar_sent ? (data.exemplar_dispatch_date || null) : null,
    exemplar_tracking_no: data.exemplar_sent ? (data.exemplar_tracking_no || null) : null,
    notes: data.notes || '',
    created_at: new Date().toISOString(),
    created_by: { id: user.id, name: user.name, role: user.roles[0] },
  };

  const updatedReports = [...currentReports, newReport];
  const updatedMeta = {
    ...existingMeta,
    printing_reports: updatedReports,
  };

  await tx.registration.update({
    where: { id },
    data: { foreign_metadata: updatedMeta },
  });

  let docItem = await tx.documentationItem.findFirst({
    where: { registration_id: id, item_type: 'PHYSICAL_EXEMPLAR_RECEIVED' },
  });

  // documentation_items tidak punya kolom notes; nomor resi sudah tersimpan di printing_reports.
  if (data.exemplar_sent && docItem && docItem.status !== 'RECEIVED') {
    docItem = await tx.documentationItem.update({ where: { id: docItem.id }, data: { status: 'PENDING' } });
  } else if (data.exemplar_sent && !docItem) {
    docItem = await tx.documentationItem.create({
      data: {
        registration_id: id,
        item_type: 'PHYSICAL_EXEMPLAR_RECEIVED',
        quantity_target: 5,
        quantity_actual: 0,
        status: 'PENDING',
      },
    });
  }

  // Laporan cetak diteruskan ke dokumentator tim inti (yang menerima eksemplar) dan Admin yang memantau.
  const admins = await tx.userRole.findMany({
    where: { role: { code: 'ADMIN_INTERNAL' } },
    select: { user_id: true },
  });
  const recipientIds = [...new Set([...(await documenterRecipientIds(tx, reg)), ...admins.map(a => a.user_id)])];
  for (const recipientId of recipientIds) {
    await tx.notification.create({
      data: {
        user_id: recipientId,
        registration_id: id,
        type: 'PRINTING_REPORT_SUBMITTED',
        title: 'Laporan Pencetakan Al-Qur\'an Diterima',
        payload: {
          link: `/internal/documents?id=${id}`,
          registration_no: reg.registration_no,
          batch_no: newReport.batch_no,
          oplah_printed: newReport.oplah_printed,
          printer_name: newReport.printer_name,
          exemplar_sent: newReport.exemplar_sent,
        },
      },
    });
  }

  await audit(tx, user, 'CREATE_PRINTING_REPORT', 'Registration', id, newReport, req);

  return {
    success: true,
    message: 'Laporan pencetakan berhasil dicatat.',
    report: newReport,
  };
}, { isolationLevel: 'ReadCommitted' });
