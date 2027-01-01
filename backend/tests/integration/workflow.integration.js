import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { markOverdue, jakartaDate } from '../../src/services/sla.service.js';
import { allocateCoreTeam } from '../../src/services/core-team.service.js';
import { letterToken, masterReceiptLetterId } from '../../src/services/letter-link.service.js';
import { openOriginalLetter } from '../../src/services/letter-original.service.js';
import { pdfTextLines } from '../unit/pdf-text.js';

export async function runWorkflowTests({ test, prisma, base, loginAs, publisherToken, publisherBToken, verifikatorToken, dokumentatorToken, adminToken, serviceId }) {
  const call = async (path, token, method = 'GET', body) => {
    const res = await fetch(`${base}${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(method !== 'GET' ? { body: JSON.stringify(body || {}) } : {}) });
    return { status: res.status, json: await res.json() };
  };
  const expect = async (path, token, method, body, status = 200) => {
    const result = await call(path, token, method, body);
    assert.equal(result.status, status, JSON.stringify(result.json));
    return result.json.data;
  };
  const uploadAs = async (token, { body = Buffer.from('%PDF-1.4\n%%EOF'), contentType = 'application/pdf', fileName = 'dokumen.pdf', fieldLabel } = {}) => {
    const response = await fetch(`${base}/uploads`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': contentType,
        'X-File-Name': encodeURIComponent(fileName),
        ...(fieldLabel ? { 'X-File-Label': encodeURIComponent(fieldLabel) } : {}),
      },
      body,
    });
    assert.equal(response.status, 201);
    return (await response.json()).data;
  };
  const upload = (opts) => uploadAs(publisherToken, opts);
  let reg, file, payment, assignments;
  const distributor = (await loginAs('distributor@lpmq.kemenag.go.id')).token;
  const pentashih = (await loginAs('pentashih@lpmq.kemenag.go.id')).token;
  const kepala = (await loginAs('kepala@lpmq.kemenag.go.id')).token;
  const assignee = await prisma.user.findUnique({ where: { email: 'pentashih@lpmq.kemenag.go.id' } });
  const team = await prisma.distributionTeam.findFirst({ where: { members: { some: { user_id: assignee.id } }, status: 'ACTIVE' } });
  // Fixture yang melompati penugasan verifikator: tim inti diberikan seperti saat penugasan sungguhan.
  const allocateTeamAtAssignment = async (registrationId) => {
    const actor = await prisma.user.findUnique({ where: { email: 'kepala@lpmq.kemenag.go.id' } });
    await prisma.$transaction(tx => allocateCoreTeam(tx, registrationId, { id: actor.id, roles: ['SUPERADMIN'] }));
  };

  await test('Workflow: unggahan server, isolasi berkas, dan pembatasan metadata naskah', async () => {
    reg = await expect('/registrations', publisherToken, 'POST', {
      service_type_id: serviceId,
      title: 'Pengujian Alur Pembayaran dan Sidang',
      mushaf_details: {
        penanggung_jawab_produk: 'Penanggung Jawab Uji',
        jenis_mushaf: 'Mushaf Standar Usmani',
        sizes: [{ ukuran: 'Standar A4 (21,0 x 29,7 cm)', oplah: 1000 }],
        surat_permohonan_file_id: 'mock-file-permohonan',
        cover_file_id: 'mock-file-cover',
        contoh_halaman_file_id: 'mock-file-contoh',
      },
    }, 201);
    file = await upload();
    assert.equal(file.checksum.length, 64);
    await expect(`/registrations/${reg.id}/manuscripts`, publisherToken, 'POST', { type: 'COVER', file_id: file.id }, 201);
    await expect(`/registrations/${reg.id}/manuscripts`, publisherToken, 'POST', { type: 'COVER', file_id: 'arbitrary/path.pdf' }, 400);
    await expect(`/registrations/${reg.id}/manuscripts`, dokumentatorToken, 'GET', undefined, 403);
    await expect(`/uploads/${file.id}`, publisherBToken, 'GET', undefined, 403);
    // Dokumentator hanya menangani naskah tim intinya; draf yang belum punya tim bukan tugasnya.
    await expect(`/registrations/${reg.id}`, dokumentatorToken, 'GET', undefined, 403);
    await expect(`/registrations/${reg.id}/submit`, publisherToken, 'POST');
    await expect(`/registrations/${reg.id}/transition`, kepala, 'POST', { to_status: 'VERIFICATION_ASSIGNED' }, 409);
    await expect(`/registrations/${reg.id}/transition`, adminToken, 'POST', { to_status: 'VERIFICATION_ASSIGNED' }, 409);
    await expect(`/registrations/${reg.id}/transition`, verifikatorToken, 'POST', { to_status: 'IN_VERIFICATION' }, 409);
    // Fixture only: later PRs add the Head's assignment and verifier start endpoints.
    const verifier = await prisma.user.findUnique({ where: { email: 'verifikator@lpmq.kemenag.go.id' } });
    await prisma.verificationAssignment.create({ data: { registration_id: reg.id, verifier_id: verifier.id, status: 'IN_PROGRESS' } });
    await allocateTeamAtAssignment(reg.id);
    await prisma.registration.update({ where: { id: reg.id }, data: { status: 'IN_VERIFICATION' } });
    const read = await fetch(`${base}/uploads/${file.id}`, { headers: { Authorization: `Bearer ${verifikatorToken}` } });
    assert.equal(read.status, 200);
    assert.equal(read.headers.get('content-disposition'), `attachment; filename="${file.id}"`);
    assert.equal(read.headers.get('x-content-type-options'), 'nosniff');
    const pdfResult = await expect(`/registrations/${reg.id}/transition`, verifikatorToken, 'POST', { to_status: 'WAITING_VERIFICATION_APPROVAL' });
    assert.ok(pdfResult);
  });

  await test('Upload & Registrasi Naskah: mendukung PDF BOM/whitespace, JPEG berekstensi .png, dan menolak berkas palsu dengan detail nama berkas', async () => {
    const validPng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
    const bomPdf = Buffer.concat([Buffer.from('\uFEFF  \n%PDF-1.4\n%%EOF', 'utf8')]);

    // 1. PDF normal, PDF BOM/whitespace, PNG normal, JPEG normal
    const suratFile = await upload({ body: bomPdf, contentType: 'application/pdf', fileName: 'surat_bom.pdf', fieldLabel: 'Surat Permohonan' });
    assert.equal(suratFile.mime_type, 'application/pdf');
    const contohFile = await upload({ body: Buffer.from('%PDF-1.4\n%%EOF'), contentType: 'application/x-pdf', fileName: 'contoh.pdf', fieldLabel: 'Contoh Halaman Mushaf' });
    assert.equal(contohFile.mime_type, 'application/pdf');
    const normalPng = await upload({ body: validPng, contentType: 'image/png', fileName: 'cover_asli.png', fieldLabel: 'Gambar Cover / Sampul Mushaf' });
    assert.equal(normalPng.mime_type, 'image/png');
    const normalJpg = await upload({ body: validJpeg, contentType: 'image/jpeg', fileName: 'cover_asli.jpg', fieldLabel: 'Gambar Cover / Sampul Mushaf' });
    assert.equal(normalJpg.mime_type, 'image/jpeg');

    // 2. JPEG valid yang berekstensi .png diterima dan dinormalisasi
    const jpgAsPng = await upload({
      body: validJpeg,
      contentType: 'image/png',
      fileName: 'cover_canva.png',
      fieldLabel: 'Gambar Cover / Sampul Mushaf',
    });
    assert.equal(jpgAsPng.mime_type, 'image/jpeg');
    assert.equal(jpgAsPng.file_name, 'cover_canva.jpg');

    const regJpgAsPng = await expect('/registrations', publisherToken, 'POST', {
      service_type_id: serviceId,
      title: 'Mushaf Uji Cover JPEG Ekstensi PNG',
      manuscripts: [{
        seq_number: 1,
        title: 'Mushaf Uji Cover JPEG Ekstensi PNG',
        items: ['JUZ30'],
        variants: [{ ukuran: 'Standar A4 (21,0 x 29,7 cm)', oplah: 1000 }],
        sample_file_id: contohFile.id,
      }],
      mushaf_details: {
        penanggung_jawab_produk: 'Ustadz Penguji',
        jenis_mushaf: 'Mushaf Standar Usmani',
        sizes: [{ ukuran: 'Standar A4 (21,0 x 29,7 cm)', oplah: 1000 }],
      },
      surat_permohonan_file_id: suratFile.id,
      cover_file_id: jpgAsPng.id,
      contoh_halaman_file_id: contohFile.id,
    }, 201);
    await expect(`/registrations/${regJpgAsPng.id}/submit`, publisherToken, 'POST');

    // Tashih internal opsional: bukti PDF ikut tersimpan sebagai INTERNAL_TASHIH_PROOF; tanpa bukti tetap bisa dikirim.
    const tashihInternal = await upload({ body: Buffer.from('%PDF-1.4\n%%EOF'), contentType: 'application/pdf', fileName: 'tashih_internal.pdf', fieldLabel: 'Bukti Tashih Internal' });
    const withTashih = await expect('/registrations', publisherToken, 'POST', {
      service_type_id: serviceId,
      title: 'Mushaf Uji Tashih Internal',
      manuscripts: [{ seq_number: 1, title: 'Mushaf Uji Tashih Internal', items: ['JUZ30'], variants: [{ ukuran: 'A4', oplah: 1000 }], sample_file_id: contohFile.id }],
      mushaf_details: { penanggung_jawab_produk: 'Ustadz Penguji', jenis_mushaf: 'Mushaf Standar Usmani', sizes: [{ ukuran: 'A4', oplah: 1000 }], sudah_tashih_internal: true, bukti_tashih_internal_file_id: tashihInternal.id },
      surat_permohonan_file_id: suratFile.id,
      cover_file_id: normalPng.id,
      contoh_halaman_file_id: contohFile.id,
      bukti_tashih_internal_file_id: tashihInternal.id,
    }, 201);
    const savedTashih = await prisma.registration.findUnique({ where: { id: withTashih.id }, include: { manuscript_files: true } });
    assert.ok(savedTashih.manuscript_files.some(f => f.type === 'INTERNAL_TASHIH_PROOF' && f.file_id === tashihInternal.id));
    assert.equal(savedTashih.foreign_metadata.sudah_tashih_internal, true);
    await expect(`/registrations/${withTashih.id}/submit`, publisherToken, 'POST');
    await expect('/registrations', publisherToken, 'POST', {
      service_type_id: serviceId,
      title: 'Mushaf Uji Tashih Internal Salah Format',
      manuscripts: [{ seq_number: 1, title: 'Mushaf Uji Tashih Internal Salah Format', items: ['JUZ30'], variants: [{ ukuran: 'A4', oplah: 1000 }], sample_file_id: contohFile.id }],
      mushaf_details: { penanggung_jawab_produk: 'Ustadz Penguji', jenis_mushaf: 'Mushaf Standar Usmani', sizes: [{ ukuran: 'A4', oplah: 1000 }] },
      surat_permohonan_file_id: suratFile.id,
      cover_file_id: normalPng.id,
      contoh_halaman_file_id: contohFile.id,
      bukti_tashih_internal_file_id: normalPng.id,
    }, 400);

    // 3. Penolakan HTML/text/EXE ber-ekstensi .pdf/.png dan gambar ber-ekstensi .pdf
    for (const bad of [
      { body: Buffer.from('<html>fake pdf</html>'), contentType: 'application/pdf', fileName: 'html_palsu.pdf', fieldLabel: 'Surat Permohonan' },
      { body: Buffer.from('MZ\x90\x00executable'), contentType: 'image/png', fileName: 'virus.png', fieldLabel: 'Gambar Cover / Sampul Mushaf' },
      { body: validPng, contentType: 'application/pdf', fileName: 'gambar_rename.pdf', fieldLabel: 'Contoh Halaman Mushaf' },
    ]) {
      const res = await fetch(`${base}/uploads`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${publisherToken}`,
          'Content-Type': bad.contentType,
          'X-File-Name': encodeURIComponent(bad.fileName),
          'X-File-Label': encodeURIComponent(bad.fieldLabel),
        },
        body: bad.body,
      });
      assert.equal(res.status, 400);
      const errJson = await res.json();
      assert.ok(errJson.message.includes(bad.fieldLabel), `Harus menyebut field: ${errJson.message}`);
      assert.ok(errJson.message.includes(bad.fileName), `Harus menyebut nama file: ${errJson.message}`);
    }
  });

  await test('SOP: persetujuan Kepala dan pengembalian draf tetap menjadi tugas verifikator', async () => {
    const path = `/registrations/${reg.id}/transition`;
    const before = await prisma.verificationAssignment.findMany({ where: { registration_id: reg.id } });
    await expect(path, verifikatorToken, 'POST', { to_status: 'VERIFICATION_APPROVED' }, 409);
    await expect(path, adminToken, 'POST', { to_status: 'VERIFICATION_APPROVED' }, 409);
    await expect(path, verifikatorToken, 'POST', { to_status: 'IN_VERIFICATION', notes: 'Ditolak sendiri' }, 403);
    await expect(path, kepala, 'POST', { to_status: 'REVISION_REQUIRED', notes: 'Salah tujuan revisi' }, 409);
    await expect(path, kepala, 'POST', { to_status: 'IN_VERIFICATION' }, 400);
    await expect(path, kepala, 'POST', { to_status: 'IN_VERIFICATION', notes: 'Perbaiki draf surat pemberitahuan' });
    const after = await prisma.verificationAssignment.findMany({ where: { registration_id: reg.id } });
    assert.deepEqual(after, before, 'Kepala tidak menjadi verifikator baru dan penugasan semula dipertahankan');
    await expect(`/registrations/${reg.id}/submit`, publisherToken, 'POST', {}, 400);
    await expect(`/registrations/${reg.id}/manuscripts`, verifikatorToken);
    await expect(path, verifikatorToken, 'POST', { to_status: 'WAITING_VERIFICATION_APPROVAL' });
    await expect(path, kepala, 'POST', { to_status: 'VERIFICATION_APPROVED' }, 409);
    await expect(path, verifikatorToken, 'POST', { to_status: 'AWAITING_PAYMENT' }, 409);
    const history = await prisma.statusHistory.findFirst({ where: { registration_id: reg.id, from_status: 'WAITING_VERIFICATION_APPROVAL', to_status: 'IN_VERIFICATION' } });
    assert.equal(history.notes, 'Perbaiki draf surat pemberitahuan');
    // Fixture only: approval and sending require dedicated document actions in PR-VER-04.
    await prisma.registration.update({ where: { id: reg.id }, data: { status: 'AWAITING_PAYMENT' } });
  });

  await test('Workflow: billing concurrent menghasilkan tepat satu tagihan dan nominal snapshot', async () => {
    await expect(`/registrations/${reg.id}/payments`, publisherToken, 'POST', {}, 403);
    const results = await Promise.all([call(`/registrations/${reg.id}/payments`, verifikatorToken, 'POST'), call(`/registrations/${reg.id}/payments`, verifikatorToken, 'POST')]);
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
    payment = results.find(result => result.status === 201).json.data;
    const stored = await prisma.registration.findUnique({ where: { id: reg.id } });
    assert.equal(Number(payment.amount), stored.fee_sla_snapshot.total_fee);
    await expect(`/payments/${payment.id}/verify`, verifikatorToken, 'PATCH', {}, 409);
    await expect(`/payments/${payment.id}/confirm`, publisherBToken, 'POST', { receipt_file_id: file.id }, 403);
    await expect(`/registrations/${reg.id}/transition`, adminToken, 'POST', { to_status: 'PAYMENT_VERIFICATION' }, 409);
    await expect(`/payments/${payment.id}/confirm`, publisherToken, 'POST', { receipt_file_id: file.id });
    const results2 = await Promise.all([call(`/payments/${payment.id}/verify`, verifikatorToken, 'PATCH'), call(`/payments/${payment.id}/verify`, verifikatorToken, 'PATCH')]);
    assert.deepEqual(results2.map(result => result.status).sort(), [200, 409]);
    assert.equal((await prisma.registration.findUnique({ where: { id: reg.id } })).status, 'PAYMENT_VERIFICATION');
    await expect(`/registrations/${reg.id}/transition`, adminToken, 'POST', { to_status: 'WAITING_DISTRIBUTION' }, 409);
    assert.equal(await prisma.notification.count({ where: { registration_id: reg.id, type: 'PAYMENT_CONFIRMED' } }), 1);
    // Fixture only: physical handover/receipt endpoints arrive in PR-VER-06.
    await prisma.registration.update({ where: { id: reg.id }, data: { status: 'WAITING_DISTRIBUTION' } });
  });

  await test('Workflow: distribusi tervalidasi, SLA aktif, dan hasil sidang tidak bisa dilewati', async () => {
    // Synthetic test calendar: never a source of production holiday policy.
    const start = new Date(`${jakartaDate(new Date())}T00:00:00Z`);
    const calendar = Array.from({ length: 90 }, (_, index) => ({ date: new Date(start.getTime() + (index + 1) * 86400000), is_working_day: true, source: `TEST-${reg.id}` }));
    await prisma.workingDay.createMany({ data: calendar, skipDuplicates: true });
    await expect(`/registrations/${reg.id}/assignments`, publisherToken, 'POST', { team_id: team.id, assignee_ids: [assignee.id], stage: 'INITIAL' }, 403);
    await expect(`/registrations/${reg.id}/assignments`, adminToken, 'POST', { team_id: team.id, assignee_ids: [assignee.id], stage: 'INITIAL' }, 403);
    assignments = await expect(`/registrations/${reg.id}/assignments`, distributor, 'POST', { team_id: team.id, assignee_ids: [assignee.id], stage: 'INITIAL' }, 201);
    assert.equal(assignments.length, 1);
    assert.ok(assignments[0].due_at);
    const myTasks = await expect('/assignments/my-tasks?status=ACTIVE&page=1&limit=20', pentashih);
    assert.ok(myTasks.some(item => item.id === assignments[0].id && item.registration.publisher.legal_name));
    await expect(`/registrations/${reg.id}/distribution-review`, distributor, 'POST', { result: 'PASSED', notes: 'Belum ada hasil' }, 409);
    await expect(`/assignments/${assignments[0].id}/review`, distributor, 'POST', { result: 'PASSED', notes: 'Tidak berwenang', recap_file_id: file.id }, 403);
    const overdueDate = new Date(Date.now() - 86400000);
    await prisma.assignment.update({ where: { id: assignments[0].id }, data: { due_at: overdueDate } });
    await markOverdue();
    assert.equal((await prisma.assignment.findUnique({ where: { id: assignments[0].id } })).status, 'OVERDUE');
    const load = await expect(`/distribution-teams/${team.id}/workload`, distributor);
    assert.ok(load.some(item => item.assignee_id === assignee.id && item.status === 'OVERDUE'));
    await expect(`/registrations/${reg.id}/manuscripts`, pentashih);
    const pentashihRecapFile = await uploadAs(pentashih);
    await expect(`/assignments/${assignments[0].id}/review`, pentashih, 'POST', { result: 'REVISION_REQUIRED', notes: 'Perbaiki naskah', recap_file_id: pentashihRecapFile.id }, 201);
    await expect(`/assignments/${assignments[0].id}/review`, pentashih, 'POST', { result: 'PASSED', notes: 'Duplikat', recap_file_id: pentashihRecapFile.id }, 409);
    await expect(`/registrations/${reg.id}/distribution-review`, distributor, 'POST', { result: 'REVISION_REQUIRED', notes: 'Perbaikan oleh penerbit' });
  });

  await test('Workflow: revisi mempertahankan tarif, pembayaran, dan riwayat iterasi', async () => {
    const before = await prisma.registration.findUnique({ where: { id: reg.id } });
    await expect(`/registrations/${reg.id}/manuscripts`, publisherToken, 'POST', { type: 'COVER', file_id: file.id }, 201);
    // Sudah disidang: tidak ada "ajukan ulang" ke verifikator; perbaikan langsung dikirim sebagai naskah fisik.
    await expect(`/registrations/${reg.id}/submit`, publisherToken, 'POST', {}, 409);
    const unchanged = await prisma.registration.findUnique({ where: { id: reg.id } });
    assert.equal(unchanged.status, 'REVISION_REQUIRED');
    assert.deepEqual(unchanged.fee_sla_snapshot, before.fee_sla_snapshot);

    // Penerbit mengirim fisik naskah, Helper Admin menerima, Distributor konfirmasi serah-terima
    const receipts = [];
    const sendPhysicalRound = async (trackingNo, kind, round) => {
      // Lewat kurir tanpa nomor resi ditolak
      await expect(`/registrations/${reg.id}/dispatch-physical`, publisherToken, 'POST', { courier: 'JNE', recap_file_id: file.id }, 400);
      await expect(`/registrations/${reg.id}/dispatch-physical`, publisherToken, 'POST', { courier: 'JNE', tracking_no: trackingNo, recap_file_id: file.id });
      receipts.push({ trackingNo, ...await expect(`/registrations/${reg.id}/physical-master/receive`, adminToken, 'POST', {
        decision: 'RECEIVED',
        receipt_no: `TT-${trackingNo}`,
        condition: 'BAIK',
        volume_count: 30,
      }) });
      assert.equal((await prisma.registration.findUnique({ where: { id: reg.id } })).status, 'WAITING_DISTRIBUTOR_RECEIPT');
      const handovers = await expect(`/registrations/${reg.id}/physical-master/handovers`, distributor);
      const pending = handovers.find(h => h.status === 'PENDING' && h.stage === 'ADMIN_TO_DISTRIBUTION');
      assert.ok(pending);
      // Distributor tahu jenis naskah fisik yang datang dan iterasinya (dari Surat Pengembalian terakhir).
      assert.equal(pending.manuscript_kind, kind);
      assert.equal(pending.revision_round, round);
      assert.equal(pending.tashih_stage, kind === 'NASKAH_DUMI' ? 'DUMMY' : 'REVISION');
      const queue = await expect(`/physical-master/handovers?status=PENDING&search=${encodeURIComponent(pending.receipt_no)}`, distributor);
      assert.equal(queue.items.find(h => h.id === pending.id)?.manuscript_kind, kind);
      const detail = await expect(`/physical-master/handovers/${pending.id}`, distributor);
      assert.equal(detail.manuscript_kind, kind);
      await expect(`/physical-master/handovers/${pending.id}/receive`, distributor, 'POST', { condition: 'BAIK' });
      assert.equal((await prisma.registration.findUnique({ where: { id: reg.id } })).status, 'WAITING_DISTRIBUTION');
    };
    const assign = (stage, status = 201) => expect(`/registrations/${reg.id}/assignments`, distributor, 'POST', { team_id: team.id, assignee_ids: [assignee.id], stage }, status);
    const openStages = async () => (await expect(`/registrations/${reg.id}/assignment-stages`, distributor)).filter(o => o.allowed).map(o => o.key);

    const review = async (assignmentId, result, notes) => {
      const recap = await uploadAs(pentashih);
      await expect(`/assignments/${assignmentId}/review`, pentashih, 'POST', { result, notes, recap_file_id: recap.id }, 201);
    };

    // Iterasi perbaikan #1: hanya Penugasan Perbaikan yang terbuka setelah naskah perbaikan diterima
    await sendPhysicalRound('REVISE123', 'NASKAH_PERBAIKAN', 1);
    assert.deepEqual(await openStages(), ['REVISION']);
    await assign('INITIAL', 409);
    await assign('DUMMY', 409);
    // B-19a: Catatan telaah pembanding distributor bersifat opsional; penugasan tanpa catatan tetap diterima
    const next = await assign('REVISION');
    assert.equal(next[0].iteration, 2);
    assert.equal(await prisma.paymentRecord.count({ where: { registration_id: reg.id } }), 1);
    assert.equal(await prisma.tashihReview.count({ where: { assignment_id: assignments[0].id } }), 1);

    // Masih ada kesalahan: distributor mengembalikan naskah -> Perbaikan lagi (iterasi #2)
    await review(next[0].id, 'REVISION_REQUIRED', 'Masih ada kesalahan harakat');
    await expect(`/registrations/${reg.id}/distribution-review`, distributor, 'POST', { result: 'REVISION_REQUIRED', notes: 'Perbaiki lagi' });
    assert.deepEqual(await openStages(), [], 'sebelum naskah perbaikan #2 dikirim, semua penugasan terkunci');
    await sendPhysicalRound('REVISE456', 'NASKAH_PERBAIKAN', 2);
    assert.deepEqual(await openStages(), ['REVISION']);
    await assign('DUMMY', 409);
    const round2 = await assign('REVISION');
    assert.equal(round2[0].iteration, 3);

    // Naskah sudah sesuai: telaah teks lulus -> distributor meminta naskah dumi
    await review(round2[0].id, 'PASSED', 'Perbaikan sesuai');
    await expect(`/registrations/${reg.id}/distribution-review`, distributor, 'POST', { result: 'PASSED', notes: 'Telaah teks lulus' });
    assert.deepEqual(await openStages(), [], 'sebelum naskah dumi dikirim, Dumi masih terkunci');

    // Iterasi dumi: hanya Penugasan Dumi yang terbuka setelah naskah dumi diterima
    await sendPhysicalRound('DUMMY123', 'NASKAH_DUMI', 3);
    assert.deepEqual(await openStages(), ['DUMMY']);
    await assign('REVISION', 409);
    const dummy = await assign('DUMMY');

    // Dumi masih ada kesalahan: dikembalikan sebagai dumi lagi. Rekomendasi STT ditolak jika dumi belum lulus (409)
    await review(dummy[0].id, 'REVISION_REQUIRED', 'Dumi masih ada salah cetak');
    await expect(`/registrations/${reg.id}/distribution-review`, distributor, 'POST', { result: 'PASSED', notes: 'Coba luluskan STT padahal dumi ada perbaikan' }, 409);
    await expect(`/registrations/${reg.id}/distribution-review`, distributor, 'POST', { result: 'REVISION_REQUIRED', notes: 'Cetak ulang dumi' });
    await sendPhysicalRound('DUMMY456', 'NASKAH_DUMI', 4);
    assert.deepEqual(await openStages(), ['DUMMY']);
    const dummy2 = await assign('DUMMY');
    await review(dummy2[0].id, 'PASSED', 'Dumi sesuai');

    await expect(`/registrations/${reg.id}/distribution-review`, distributor, 'POST', {
      result: 'PASSED',
      notes: 'Rekomendasi STT disetujui',
    });
    assert.equal((await prisma.registration.findUnique({ where: { id: reg.id } })).status, 'READY_FOR_STT');

    // QR tiap tanda terima membuka surat itu sendiri, walau data master sudah ditimpa putaran berikutnya.
    const letterText = async id => (await pdfTextLines((await openOriginalLetter(letterToken('tanda-terima-fisik', id))).bytes)).join('\n');
    for (const receipt of receipts) {
      const text = await letterText(masterReceiptLetterId(reg.id, receipt.received_at));
      assert.ok(text.includes(receipt.receipt_no) && text.includes(receipt.trackingNo), receipt.receipt_no);
    }
    assert.ok((await letterText(reg.id)).includes(receipts.at(-1).receipt_no), 'QR lama tanpa waktu terima membuka tanda terima terakhir');
    await assert.rejects(letterText(`${reg.id}~1`), { statusCode: 404 });
  });

  await test('Workflow: versi draf dokumen, PDF privat, dan larangan penetapan tanpa SOP', async () => {
    const doc = await expect(`/registrations/${reg.id}/official-documents`, dokumentatorToken, 'POST', { document_type: 'BERITA_ACARA_TASHIH' }, 201);
    const next = await expect(`/registrations/${reg.id}/official-documents`, dokumentatorToken, 'POST', { document_type: 'BERITA_ACARA_TASHIH' }, 201);
    assert.equal(next.version, doc.version + 1);
    const pdf = await fetch(`${base}/official-documents/${doc.id}/pdf`, { headers: { Authorization: `Bearer ${dokumentatorToken}` } });
    assert.equal(pdf.status, 200);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
    // Arsip: petugas tim inti membuka surat dan naskahnya; petugas di luar tim ditolak.
    const statusOf = async (path, token) => (await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}` } })).status;
    const { core_verifier_id, core_distributor_id, core_documenter_id } = await prisma.registration.findUnique({ where: { id: reg.id } });
    const staffId = async (email) => (await prisma.user.findUnique({ where: { email: `${email}@lpmq.kemenag.go.id` } })).id;
    const outsider = await staffId('kepala');
    try {
      for (const [column, token, id, path] of [
        ['core_verifier_id', verifikatorToken, await staffId('verifikator'), `/official-documents/${doc.id}/pdf`],
        ['core_distributor_id', distributor, await staffId('distributor'), `/uploads/${file.id}`],
        ['core_documenter_id', dokumentatorToken, await staffId('dokumentator'), `/uploads/${file.id}`],
      ]) {
        await prisma.registration.update({ where: { id: reg.id }, data: { [column]: id } });
        assert.equal(await statusOf(path, token), 200, column);
        await prisma.registration.update({ where: { id: reg.id }, data: { [column]: outsider } });
        assert.equal(await statusOf(path, token), 403, column);
      }
    } finally {
      await prisma.registration.update({ where: { id: reg.id }, data: { core_verifier_id, core_distributor_id, core_documenter_id } });
    }
    const publisherPdf = await fetch(`${base}/official-documents/${doc.id}/pdf`, { headers: { Authorization: `Bearer ${publisherToken}` } });
    assert.equal(publisherPdf.status, 200);
    assert.equal(Buffer.from(await publisherPdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
    await expect(`/official-documents/${doc.id}/sign`, adminToken, 'POST', {}, 403);
    await expect(`/official-documents/${doc.id}/sign`, kepala, 'POST', {}, 409);
    assert.equal((await fetch(`${base}/public/verify-document/${doc.qr_token}`)).status, 404);
    // Penerbit hanya melihat surat pengembalian (draf sekalipun); draf BA/STT tetap tertutup.
    const publisherDocs = (await expect(`/registrations/${reg.id}`, publisherToken)).official_documents;
    assert.ok(publisherDocs.every(item => item.document_type === 'REVISION_RETURN_LETTER'));
    assert.ok(!publisherDocs.some(item => item.id === doc.id));

    // Issue #40: STT terbit dapat dipratinjau publik dan PDF kiriman dicocokkan dengan arsip; BA tidak dibuka.
    const sttBytes = Buffer.from(await (await fetch(`${base}/official-documents/${doc.id}/pdf`, { headers: { Authorization: `Bearer ${dokumentatorToken}` } })).arrayBuffer());
    const fileId = randomUUID();
    const sttPath = fileURLToPath(new URL(`../../storage/private/${fileId}`, import.meta.url));
    await writeFile(sttPath, sttBytes);
    await prisma.storedFile.create({ data: { id: fileId, owner_id: reg.publisher_id, mime_type: 'application/pdf', file_size: sttBytes.length, checksum: createHash('sha256').update(sttBytes).digest('hex') } });
    const stt = await prisma.officialDocument.create({ data: { registration_id: reg.id, document_type: 'SURAT_TANDA_TASHIH', document_no: `STT-UJI-${fileId}`, status: 'ISSUED', file_id: fileId, issued_at: new Date() } });
    try {
      const sttBase = `${base}/public/verify-document/${stt.qr_token}`;
      const meta = await (await fetch(sttBase)).json();
      assert.equal(meta.data.original_file_available, true);
      const original = await fetch(`${sttBase}/file`);
      assert.equal(original.status, 200);
      // Bukan application/pdf: aplikasi pengunduh (mis. IDM) menyambar respons PDF.
      assert.match(original.headers.get('content-type'), /^application\/json/);
      assert.equal(original.headers.get('content-disposition'), null);
      assert.ok(Buffer.from((await original.json()).data.file_base64, 'base64').equals(sttBytes));
      const checkFile = body => fetch(`${sttBase}/check-file`, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body });
      const check = async body => (await (await checkFile(body)).json()).data?.checked_file_integrity;
      assert.equal(await check(sttBytes), 'MATCH');
      assert.equal(await check(Buffer.concat([sttBytes, Buffer.from('\n% diubah')])), 'MISMATCH');
      assert.equal((await checkFile('bukan pdf')).status, 400);
      assert.equal((await fetch(`${base}/public/verify-document/${randomUUID()}/check-file`, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: sttBytes })).status, 404);
      // Sebelum survei wajib terisi, salinan asli tidak dibuka ke publik; pencocokan tetap jalan.
      const unsur = await prisma.surveyUnsur.create({ data: { name: 'Unsur uji #40' } });
      const question = await prisma.surveyQuestion.create({ data: { text: 'Pertanyaan uji #40', unsur_id: unsur.id } });
      const survey = await prisma.survey.create({ data: { name: 'Survei uji #40', status: 'AKTIF', items: { create: { unsur_id: unsur.id, question_id: question.id } } } });
      try {
        const gated = await fetch(`${sttBase}/file`);
        assert.equal(gated.status, 409);
        assert.equal((await gated.json()).code, 'STT_ORIGINAL_UNAVAILABLE');
        assert.equal(await check(sttBytes), 'MATCH');
      } finally {
        await prisma.survey.delete({ where: { id: survey.id } });
        await prisma.surveyQuestion.delete({ where: { id: question.id } });
        await prisma.surveyUnsur.delete({ where: { id: unsur.id } });
      }
      // STT terdaftar tetapi arsip rusak: 409 bercode, bukan 404 yang membuat STT asli tampak palsu.
      await writeFile(sttPath, Buffer.concat([sttBytes, Buffer.from('rusak')]));
      const broken = await checkFile(sttBytes);
      assert.equal(broken.status, 409);
      assert.equal((await broken.json()).code, 'STT_ORIGINAL_UNAVAILABLE');
      assert.equal((await fetch(`${sttBase}/file`)).status, 409);
      await prisma.officialDocument.update({ where: { id: doc.id }, data: { status: 'ISSUED', file_id: fileId } });
      assert.equal((await fetch(`${base}/public/verify-document/${doc.qr_token}/file`)).status, 404);
    } finally {
      await prisma.officialDocument.update({ where: { id: doc.id }, data: { status: 'DRAFT', file_id: null } });
      await prisma.officialDocument.delete({ where: { id: stt.id } });
      await prisma.storedFile.delete({ where: { id: fileId } });
      await unlink(sttPath).catch(() => {});
    }
  });

  await test('Workflow: notifikasi hanya dapat dibaca oleh penerima', async () => {
    const notifications = await expect('/notifications', publisherToken);
    const notification = notifications.find(item => item.registration_id === reg.id);
    assert.ok(notification);
    await expect(`/notifications/${notification.id}/read`, publisherBToken, 'PATCH', {}, 404);
    assert.ok((await expect(`/notifications/${notification.id}/read`, publisherToken, 'PATCH')).read_at);
  });
  await test('Workflow: kalender menolak tanggal palsu dan akses penerbit', async () => {
    await expect('/master/working-days', publisherToken, 'PUT', { days: [] }, 403);
    await expect('/master/working-days', adminToken, 'PUT', { days: [{ date: '2026-02-30', source: 'TEST', is_working_day: true }] }, 400);
  });

  await test('Workflow: Penerbit dapat menghapus DRAFT pengajuan dan dicegah menghapus setelah disubmit', async () => {
    const draft = await expect('/registrations', publisherToken, 'POST', { service_type_id: serviceId, title: 'Mushaf Draf Untuk Dihapus', mushaf_details: { penanggung_jawab_produk: 'PJ Draf' } }, 201);
    const delRes = await call(`/registrations/${draft.id}`, publisherToken, 'DELETE');
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.data.success, true);
    const getRes = await call(`/registrations/${draft.id}`, publisherToken, 'GET');
    assert.equal(getRes.status, 404);

    const delSubmitted = await call(`/registrations/${reg.id}`, publisherToken, 'DELETE');
    assert.equal(delSubmitted.status, 400);

    const draftAdmin = await expect('/registrations', publisherToken, 'POST', { service_type_id: serviceId, title: 'Mushaf Hapus Superadmin', mushaf_details: { penanggung_jawab_produk: 'PJ Admin' } }, 201);
    const delAdmin = await call(`/registrations/${draftAdmin.id}`, adminToken, 'DELETE');
    assert.equal(delAdmin.status, 200);
  });

  await test('Workflow: Distributor dapat meloloskan naskah ke tahap dumi meski ada catatan perbaikan pentashih', async () => {
    const regOverride = await expect('/registrations', publisherToken, 'POST', {
      service_type_id: serviceId,
      title: 'Mushaf Override Ke Dumi',
      mushaf_details: {
        penanggung_jawab_produk: 'PJ Override',
        jenis_mushaf: 'Mushaf Standar Usmani',
        sizes: [{ ukuran: 'Standar A4 (21,0 x 29,7 cm)', oplah: 1000 }],
        surat_permohonan_file_id: 'mock-file-permohonan',
        cover_file_id: 'mock-file-cover',
        contoh_halaman_file_id: 'mock-file-contoh',
      }
    }, 201);
    const fileOverride = await upload();
    await expect(`/registrations/${regOverride.id}/manuscripts`, publisherToken, 'POST', { type: 'COVER', file_id: fileOverride.id }, 201);
    await expect(`/registrations/${regOverride.id}/submit`, publisherToken, 'POST');

    // Fixture pembayaran lunas dan kalender kerja
    await prisma.paymentRecord.create({
      data: {
        registration_id: regOverride.id,
        billing_no: `BILL-${regOverride.id.substring(0, 8)}`,
        amount: 1000000,
        status: 'VERIFIED',
      },
    });
    const startOverride = new Date(`${jakartaDate(new Date())}T00:00:00Z`);
    const calOverride = Array.from({ length: 90 }, (_, index) => ({
      date: new Date(startOverride.getTime() + (index + 1) * 86400000),
      is_working_day: true,
      source: `TEST-${regOverride.id}`,
    }));
    await prisma.workingDay.createMany({ data: calOverride, skipDuplicates: true });

    await allocateTeamAtAssignment(regOverride.id);
    await prisma.registration.update({
      where: { id: regOverride.id },
      data: { status: 'WAITING_DISTRIBUTION' },
    });

    const asgs = await expect(`/registrations/${regOverride.id}/assignments`, distributor, 'POST', {
      team_id: team.id,
      assignee_ids: [assignee.id],
      stage: 'INITIAL'
    }, 201);
    const recapF = await uploadAs(pentashih);
    await expect(`/assignments/${asgs[0].id}/review`, pentashih, 'POST', {
      result: 'REVISION_REQUIRED',
      notes: 'Catatan minor harakat',
      recap_file_id: recapF.id
    }, 201);
    await expect(`/registrations/${regOverride.id}/distribution-review`, distributor, 'POST', {
      result: 'PASSED',
      notes: 'Catatan minor diabaikan; dialihkan ke tahap dumi fisik'
    }, 200);
    const updated = await prisma.registration.findUnique({ where: { id: regOverride.id } });
    assert.equal(updated.status, 'REVISION_REQUIRED');
    assert.equal(updated.revision_source, 'TASHIH_REVISION');
    await prisma.workingDay.deleteMany({ where: { source: `TEST-${regOverride.id}` } });
  });
  if (reg) await prisma.workingDay.deleteMany({ where: { source: `TEST-${reg.id}` } });
}
