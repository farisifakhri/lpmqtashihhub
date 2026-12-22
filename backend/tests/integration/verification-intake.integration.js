import assert from 'node:assert/strict';
import { getNextDispositionNumber, getNextDispositionNumberPreview } from '../../src/services/document-number.service.js';

export async function runVerificationIntakeTests({ test, prisma, base, loginAs, publisherToken, publisherBToken, verifikatorToken, adminToken, serviceId }) {
  const kepalaToken = (await loginAs('kepala@lpmq.kemenag.go.id')).token;
  const verifier = await prisma.user.findUnique({ where: { email: 'verifikator@lpmq.kemenag.go.id' } });
  const otherRole = await prisma.user.findUnique({ where: { email: 'dokumentator@lpmq.kemenag.go.id' } });
  const call = async (path, token, method = 'GET', body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'pr-ver-02-test' },
      ...(method !== 'GET' ? { body: JSON.stringify(body || {}) } : {}),
    });
    return { status: response.status, json: await response.json() };
  };
  const expect = async (path, token, method, body, expectedStatus = 200) => {
    const result = await call(path, token, method, body);
    assert.equal(result.status, expectedStatus, JSON.stringify(result.json));
    return result.json.data;
  };
  const declaration = { format: 'A4', binding_method: 'PER_JUZ', volume_count: 30, delivery_method: 'KURIR', notes: 'Master dijilid per juz' };
  let reg;
  let notaNo;

  await test('nomor disposisi yang dibuat dalam transaksi gagal tidak menghabiskan counter', async () => {
    const issuedAt = new Date();
    const before = await getNextDispositionNumberPreview(prisma, issuedAt);
    const apiPreview = await expect('/verification-disposition-number-preview', adminToken);
    assert.equal(apiPreview.is_preview, true);
    assert.match(apiPreview.document_no, /^ND\.\d{3,}\/LPMQ\.01\/TP\.\d{2}\/\d{2}\/\d{4}$/);
    await assert.rejects(prisma.$transaction(async tx => {
      await getNextDispositionNumber(tx, issuedAt);
      throw new Error('rollback disposition counter');
    }, { isolationLevel: 'ReadCommitted' }), /rollback disposition counter/);
    const after = await getNextDispositionNumberPreview(prisma, issuedAt);
    assert.equal(after, before);
  });

  await test('PR-VER-02: deklarasi fisik dibatasi pemilik dan bukti pendaftaran aman', async () => {
    reg = await expect('/registrations', publisherToken, 'POST', {
      service_type_id: serviceId,
      title: 'Naskah Intake SOP Verifikasi',
      mushaf_details: {
        penanggung_jawab_produk: 'Penanggung Jawab Uji',
        jenis_mushaf: 'Mushaf Standar Usmani',
        sizes: [{ ukuran: 'Standar A4 (21,0 x 29,7 cm)', oplah: 1000 }],
        surat_permohonan_file_id: 'mock-file-permohonan',
        cover_file_id: 'mock-file-cover',
        contoh_halaman_file_id: 'mock-file-contoh',
      },
    }, 201);
    await expect(`/registrations/${reg.id}/physical-master`, publisherBToken, 'PUT', declaration, 403);
    await expect(`/registrations/${reg.id}/physical-master`, publisherToken, 'PUT', { ...declaration, format: 'A5' }, 400);
    const intake = await expect(`/registrations/${reg.id}/physical-master`, publisherToken, 'PUT', declaration);
    assert.equal(intake.status, 'PENDING');
    assert.equal((await expect(`/registrations/${reg.id}`, publisherToken)).physical_master_intake.status, 'PENDING');
    await expect(`/registrations/${reg.id}/receipt`, publisherToken, 'GET', undefined, 409);
    assert.equal(reg.registration_no, null, 'draf belum bernomor');
    reg = await expect(`/registrations/${reg.id}/submit`, publisherToken, 'POST');
    assert.match(reg.registration_no, /^REG-\d{6}-\d{4}$/, 'nomor registrasi terbit saat dikirim');
    await expect(`/registrations/${reg.id}/receipt`, publisherBToken, 'GET', undefined, 403);
    const receipt = await expect(`/registrations/${reg.id}/receipt`, publisherToken);
    assert.equal(receipt.registration_no, reg.registration_no);
    assert.equal(receipt.physical_master.status, 'PENDING');
    assert.equal(JSON.stringify(receipt).includes('file_id'), false);
  });

  await test('Jumlah jilid dari form penerbit tersimpan saat konfirmasi pengiriman (bukan angka tetap 30)', async () => {
    const draft = await expect('/registrations', publisherToken, 'POST', {
      service_type_id: serviceId,
      title: 'Naskah Jilid Dikirim Tanpa Deklarasi',
      mushaf_details: {
        penanggung_jawab_produk: 'Penanggung Jawab Uji',
        jenis_mushaf: 'Mushaf Standar Usmani',
        sizes: [{ ukuran: 'Standar A4 (21,0 x 29,7 cm)', oplah: 1000 }],
        surat_permohonan_file_id: 'mock-file-permohonan',
        cover_file_id: 'mock-file-cover',
        contoh_halaman_file_id: 'mock-file-contoh',
      },
    }, 201);
    await expect(`/registrations/${draft.id}/submit`, publisherToken, 'POST');
    assert.equal((await expect(`/registrations/${draft.id}`, publisherToken)).physical_master_intake, null);
    await expect(`/registrations/${draft.id}/dispatch-physical`, publisherToken, 'POST', { courier: 'LOKET_LPMQ', volume_count: 25 });
    assert.equal((await expect(`/registrations/${draft.id}`, publisherToken)).physical_master_intake.volume_count, 25);
    await expect(`/registrations/${draft.id}/dispatch-physical`, publisherToken, 'POST', { courier: 'LOKET_LPMQ', volume_count: 0 }, 400);
  });

  await test('PR-VER-02: Helper Admin atau Superadmin dapat menugaskan verifikator aktif', async () => {
    notaNo = `ND-VER-${reg.registration_no}`;
    const assignPath = `/registrations/${reg.id}/verification-assignments`;
    await expect(assignPath, adminToken, 'POST', { verifier_id: verifier.id, nota_no: notaNo }, 409);
    await expect(assignPath, kepalaToken, 'POST', { verifier_id: verifier.id, nota_no: notaNo }, 403);
    await expect(`/registrations/${reg.id}/physical-master/receive`, verifikatorToken, 'POST', { decision: 'RECEIVED', receipt_no: `TR-${reg.registration_no}`, condition: 'Baik', volume_count: 30 }, 403);
    // KB-01: Kepala LPMQ dilarang menerima master fisik
    await expect(`/registrations/${reg.id}/physical-master/receive`, kepalaToken, 'POST', { decision: 'RECEIVED', receipt_no: `TR-${reg.registration_no}`, condition: 'Baik', volume_count: 30 }, 403);
    // Penerbit belum mengonfirmasi pengiriman: tidak tampil di antrean Intake dan tidak dapat diterima Admin.
    assert.equal((await expect('/registrations?segment=MASTER_INTAKE&limit=100', adminToken)).some(item => item.id === reg.id), false);
    await expect(`/registrations/${reg.id}/physical-master/receive`, adminToken, 'POST', { decision: 'RECEIVED', receipt_no: `TR-${reg.registration_no}`, condition: 'Baik', volume_count: 30 }, 409);
    await expect(`/registrations/${reg.id}/dispatch-physical`, publisherToken, 'POST', { courier: 'LOKET_LPMQ' });
    assert.equal((await expect('/registrations?segment=MASTER_INTAKE&limit=100', adminToken)).some(item => item.id === reg.id), true);
    await expect(`/registrations/${reg.id}/physical-master/receive`, adminToken, 'POST', { decision: 'RECEIVED', receipt_no: `TR-${reg.registration_no}`, condition: 'Baik', volume_count: 29 }, 409);
    const received = await expect(`/registrations/${reg.id}/physical-master/receive`, adminToken, 'POST', { decision: 'RECEIVED', receipt_no: `TR-${reg.registration_no}`, condition: 'Baik', volume_count: 30 });
    assert.equal(received.status, 'RECEIVED');
    // Nomor urut dinas dari server; isian klien diabaikan.
    assert.match(received.receipt_no, /^TT-\d{4}\/LPMQ\.01\/TL\.01\/[IVX]+\/\d{4}$/);
    assert.equal((await expect(`/registrations/${reg.id}/receipt`, publisherToken)).physical_master.receipt_no, received.receipt_no);

    // P0-01: Verifikasi antrean kandidat penugasan Helper Admin
    const candidates = await expect('/verification-assignment-candidates', adminToken);
    assert.ok(candidates.items.some(item => item.id === reg.id));
    const candidateItem = candidates.items.find(item => item.id === reg.id);
    assert.equal(candidateItem.operational_state, 'READY_FOR_ASSIGNMENT');
    assert.equal(candidateItem.physical_master.receipt_no, received.receipt_no);

    // P0-02: Verifikasi direktori verifikator aktif
    const verifiersList = await expect('/verification-verifiers?status=ACTIVE', adminToken);
    assert.ok(Array.isArray(verifiersList));
    assert.ok(verifiersList.some(v => v.id === verifier.id));
    const verifierObj = verifiersList.find(v => v.id === verifier.id);
    assert.equal(typeof verifierObj.active_assignment_count, 'number');

    // P0-03: Notifikasi idempoten ke Helper Admin saat intake RECEIVED
    const adminUser = await prisma.user.findUnique({ where: { email: 'admin.internal@lpmq.kemenag.go.id' } });
    const adminNotif = await prisma.notification.findFirst({
      where: { registration_id: reg.id, user_id: adminUser.id, type: 'VERIFICATION_ASSIGNMENT_REQUIRED' },
    });
    assert.ok(adminNotif);
    assert.equal(adminNotif.payload.receipt_no, received.receipt_no);

    await expect(assignPath, adminToken, 'POST', { verifier_id: otherRole.id, nota_no: notaNo }, 400);

    // Issue #21: verifikator tim inti hanya default; Helper Admin boleh memilih verifikator aktif lain.
    await prisma.registration.update({ where: { id: reg.id }, data: { core_team_number: 1, core_verifier_id: otherRole.id } });
  });

  let createdNotaNo = null;

  await test('PR-VER-02: assignment paralel menghasilkan satu Nota Dinas, status, audit, dan notifikasi', async () => {
    const path = `/registrations/${reg.id}/verification-assignments`;
    const nota1 = `${notaNo}-01`;
    const nota2 = `${notaNo}-02`;
    const results = await Promise.all([
      call(path, adminToken, 'POST', { verifier_id: verifier.id, nota_no: nota1, notes: 'Periksa naskah dan dokumen penerbit' }),
      call(path, adminToken, 'POST', { verifier_id: verifier.id, nota_no: nota2, notes: 'Periksa naskah dan dokumen penerbit' }),
    ]);
    assert.deepEqual(results.map(item => item.status).sort(), [201, 409]);
    const created = results.find(item => item.status === 201).json.data;
    createdNotaNo = created.nota_dinas.document_no;
    assert.equal(created.assignment.status, 'ASSIGNED');
    assert.match(created.nota_dinas.document_no, /^ND\.\d{3,}\/LPMQ\.01\/TP\.\d{2}\/\d{2}\/\d{4}$/);
    assert.ok(![nota1, nota2].includes(created.nota_dinas.document_no), 'The backend must not trust a client-supplied disposition number');
    assert.equal(created.nota_dinas.status, 'ISSUED');
    assert.ok(new Date(created.assignment.due_at).getTime() > new Date(created.assignment.assigned_at).getTime());
    const assignedReg = await prisma.registration.findUnique({ where: { id: reg.id } });
    assert.equal(assignedReg.status, 'VERIFICATION_ASSIGNED');
    assert.equal(created.assignment.verifier_id, verifier.id);
    assert.equal(assignedReg.core_verifier_id, verifier.id);
    assert.equal(await prisma.verificationAssignment.count({ where: { registration_id: reg.id } }), 1);
    assert.equal(await prisma.verificationDocument.count({ where: { registration_id: reg.id, document_type: 'NOTA_DINAS_VERIFIKASI' } }), 1);
    assert.equal(await prisma.statusHistory.count({ where: { registration_id: reg.id, to_status: 'VERIFICATION_ASSIGNED' } }), 1);
    assert.equal(await prisma.notification.count({ where: { registration_id: reg.id, user_id: verifier.id, type: 'ASSIGNMENT' } }), 1);
    const audit = await prisma.auditLog.findFirst({ where: { subject_id: created.assignment.id, action: 'CREATE_VERIFICATION_ASSIGNMENT' } });
    assert.equal(audit.user_agent, 'pr-ver-02-test');
    assert.ok(audit.ip_address);
    await expect(`/registrations/${reg.id}/physical-master/receive`, adminToken, 'POST', { decision: 'RECEIVED', receipt_no: `TR-${reg.registration_no}`, condition: 'Baik', volume_count: 30 }, 409);
  });

  await test('PR-VER-02: inbox terfilter dan hanya tersedia bagi petugas berwenang', async () => {
    await expect('/verification-assignments', publisherToken, 'GET', undefined, 403);
    const verifierInbox = await expect('/verification-assignments?my_tasks=true&status=ASSIGNED&limit=2', verifikatorToken);
    assert.ok(verifierInbox.items.some(item => item.registration_id === reg.id && item.documents.some(doc => doc.document_no === createdNotaNo)));
    const headInbox = await expect('/verification-assignments?my_tasks=true&status=ASSIGNED', kepalaToken);
    assert.equal(headInbox.items.some(item => item.registration_id === reg.id), false);
    const adminInbox = await expect('/verification-assignments?status=ASSIGNED', adminToken);
    assert.ok(adminInbox.items.some(item => item.registration_id === reg.id));
    await expect(`/registrations/${reg.id}/verification-assignments`, adminToken, 'POST', { verifier_id: verifier.id, nota_no: 'ND-ADMIN_INTERNAL-ALREADY-ASSIGNED' }, 409);
  });

  await test('PR-VER-02: master yang dikembalikan tidak dapat ditugaskan sebelum deklarasi ulang', async () => {
    const another = await expect('/registrations', publisherToken, 'POST', {
      service_type_id: serviceId,
      title: 'Naskah Master Dikembalikan',
      mushaf_details: {
        penanggung_jawab_produk: 'Penanggung Jawab Uji',
        jenis_mushaf: 'Mushaf Standar Usmani',
        sizes: [{ ukuran: 'Standar A4 (21,0 x 29,7 cm)', oplah: 1000 }],
        surat_permohonan_file_id: 'mock-file-permohonan',
        cover_file_id: 'mock-file-cover',
        contoh_halaman_file_id: 'mock-file-contoh',
      },
    }, 201);
    await expect(`/registrations/${another.id}/physical-master`, publisherToken, 'PUT', declaration);
    await expect(`/registrations/${another.id}/submit`, publisherToken, 'POST');
    await expect(`/registrations/${another.id}/dispatch-physical`, publisherToken, 'POST', { courier: 'LOKET_LPMQ' });
    await expect(`/registrations/${another.id}/physical-master/receive`, adminToken, 'POST', { decision: 'RETURNED', condition: 'Jilid rusak', volume_count: 30, notes: 'Perbaiki jilid per juz' });
    const path = `/registrations/${another.id}/verification-assignments`;
    await expect(path, adminToken, 'POST', { verifier_id: verifier.id, nota_no: notaNo }, 409);
    const reset = await expect(`/registrations/${another.id}/physical-master`, publisherToken, 'PUT', declaration);
    assert.equal(reset.status, 'PENDING');
    // Nomor lama milik naskah lain tidak bisa dipaksakan: server menerbitkan nomor urut berikutnya.
    const reReceived = await expect(`/registrations/${another.id}/physical-master/receive`, adminToken, 'POST', { decision: 'RECEIVED', receipt_no: `TR-${reg.registration_no}`, condition: 'Baik', volume_count: 30 });
    assert.notEqual(reReceived.receipt_no, `TR-${reg.registration_no}`);
    assert.notEqual(reReceived.receipt_no, (await prisma.physicalMasterIntake.findUnique({ where: { registration_id: reg.id } })).receipt_no);
    const reassignment = await expect(path, adminToken, 'POST', { verifier_id: verifier.id, nota_no: createdNotaNo }, 201);
    assert.equal(reassignment.assignment.status, 'ASSIGNED');
    assert.notEqual(reassignment.nota_dinas.document_no, createdNotaNo);
    assert.equal(await prisma.verificationAssignment.count({ where: { registration_id: another.id } }), 1);
    assert.equal((await prisma.registration.findUnique({ where: { id: another.id } })).status, 'VERIFICATION_ASSIGNED');
  });
}
