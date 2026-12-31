import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { letterToken } from '../../src/services/letter-link.service.js';
import { ENV } from '../../src/config/env.js';
import { encryptLegacyReporters } from '../../src/services/complaint-identity.service.js';
import { runSupervisionReminders } from '../../src/services/supervision-reminder.service.js';
import { todayWib, toDate } from '../../src/services/supervision-shared.js';
import { pdfTextLines } from '../unit/pdf-text.js';

// Kriteria penerimaan konsep "Pembinaan Pentashihan dan Pengawasan Mushaf" serta rekap pelaporan pentashih.
export async function runSupervisionTests({ test, prisma, base, loginAs, adminToken, publisherToken, publisherBToken, serviceId }) {
  const raw = (path, token, method = 'GET', body) => fetch(`${base}${path}`, {
    method, headers: { ...(token && { Authorization: `Bearer ${token}` }), 'Content-Type': 'application/json' }, ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const call = async (...args) => { const res = await raw(...args); return { status: res.status, json: await res.json().catch(() => ({})) }; };
  const ok = async (path, token, method, body, status = 200) => {
    const res = await call(path, token, method, body);
    assert.equal(res.status, status, `${method || 'GET'} ${path}: ${JSON.stringify(res.json)}`);
    return res.json.data;
  };
  const denied = async (status, path, token, method, body) => {
    const res = await call(path, token, method, body);
    assert.equal(res.status, status, `${method || 'GET'} ${path}: ${JSON.stringify(res.json)}`);
    return res.json.message;
  };
  const token = async name => (await loginAs(`${name}@lpmq.kemenag.go.id`)).token;
  const userId = async email => (await prisma.user.findUnique({ where: { email } })).id;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const uploadPng = async owner => {
    const res = await fetch(`${base}/uploads`, { method: 'POST', headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'image/png', 'X-File-Name': 'foto.png' }, body: png });
    const json = await res.json();
    assert.equal(res.status, 201, JSON.stringify(json));
    return json.data.id;
  };

  console.log('\n--- Pembinaan Pentashihan & Pengawasan Mushaf ---');
  const [lead, member, head] = await Promise.all([token('pentashih'), token('distributor'), token('kepala')]);
  const [leadId, memberId, otherId, headId] = await Promise.all(['pentashih', 'distributor', 'dokumentator', 'kepala'].map(name => userId(`${name}@lpmq.kemenag.go.id`)));
  const publisher = await prisma.publisher.findFirst({ where: { user: { email: 'penerbit@mushafnusantara.com' } } });
  const today = todayWib();
  const tomorrow = todayWib(new Date(Date.now() + 86_400_000));
  const members = [{ user_id: leadId, role: 'KETUA' }, { user_id: memberId, role: 'ANGGOTA' }];
  const plan = { kind: 'PEMBINAAN', title: 'Pembinaan penerbit Jakarta', scale: 'WILAYAH', province: 'DKI Jakarta', location: 'Kantor LPMQ', starts_on: today, ends_on: today, coaching_type: 'PELAKU_USAHA', method: 'LURING', members };

  // Naskah ber-STT yang pernah ditashih ketua tim: dasar uji konflik kepentingan.
  const reg = await prisma.registration.create({ data: { registration_no: `REG-UJI-${Date.now()}`, publisher_id: publisher.id, service_type_id: serviceId, title: 'Mushaf Uji Pengawasan', status: 'COMPLETED' } });
  const sttNo = `STT-WAS-${Date.now()}`;
  await prisma.officialDocument.create({ data: { registration_id: reg.id, document_type: 'SURAT_TANDA_TASHIH', document_no: sttNo, status: 'ISSUED', issued_at: new Date(), valid_until: new Date(Date.now() + 20 * 86_400_000) } });
  const assignment = await prisma.assignment.create({ data: { registration_id: reg.id, assignee_id: leadId, stage: 'INITIAL', status: 'COMPLETED', due_at: new Date(Date.now() + 86_400_000), reviews: { create: { result: 'PASSED' } }, juz_items: { create: [{ juz_number: 1 }, { juz_number: 2 }] } } });

  let coaching;
  await test('Pembinaan: penerbit dan admin tidak dapat membuat kegiatan', async () => {
    await denied(403, '/kegiatan', publisherToken, 'POST', plan);
    await denied(403, '/kegiatan', adminToken, 'POST', plan);
    await denied(401, '/kegiatan?kind=PEMBINAAN', null);
  });

  await test('Pembinaan: rencana hanya dapat diajukan pembuat setelah sasaran terisi, dan disetujui Kepala', async () => {
    coaching = await ok('/kegiatan', lead, 'POST', plan, 201);
    assert.match(coaching.activity_no, /^PB-\d{4}\/LPMQ\//);
    await denied(422, `/kegiatan/${coaching.id}/aksi/ajukan`, lead, 'POST', {});
    await ok(`/kegiatan/${coaching.id}/peserta`, lead, 'POST', { publisher_ids: [publisher.id] });
    await denied(403, `/kegiatan/${coaching.id}/aksi/ajukan`, member, 'POST', {});
    await ok(`/kegiatan/${coaching.id}/aksi/ajukan`, lead, 'POST', {});
    await denied(409, `/kegiatan/${coaching.id}`, lead, 'PATCH', plan);
    await denied(403, `/kegiatan/${coaching.id}/aksi/setujui`, lead, 'POST', {});
    await denied(422, `/kegiatan/${coaching.id}/aksi/kembalikan`, head, 'POST', {});
    await ok(`/kegiatan/${coaching.id}/aksi/kembalikan`, head, 'POST', { note: 'Perjelas tujuan.' });
    await ok(`/kegiatan/${coaching.id}`, lead, 'PATCH', { ...plan, objective: 'Meningkatkan mutu cetak.' });
    await ok(`/kegiatan/${coaching.id}/aksi/ajukan`, lead, 'POST', {});
    assert.ok((await ok('/kegiatan/persetujuan', head)).plans.some(item => item.id === coaching.id));
    await ok(`/kegiatan/${coaching.id}/aksi/setujui`, head, 'POST', {});
  });

  await test('Pembinaan: undangan sampai ke penerbit terkait saja dan dapat dikonfirmasi', async () => {
    const { items } = await ok('/publisher/pembinaan', publisherToken);
    assert.ok(items.some(item => item.activity.id === coaching.id));
    assert.equal((await ok('/publisher/pembinaan', publisherBToken)).items.length, 0);
    await denied(404, `/kegiatan/${coaching.id}/undangan`, publisherBToken, 'POST', { hadir: true });
    await ok(`/kegiatan/${coaching.id}/undangan`, publisherToken, 'POST', { hadir: true });
    assert.ok(await prisma.notification.count({ where: { type: 'COACHING_INVITATION', user_id: publisher.user_id } }));
  });

  await test('Pembinaan: kegiatan tanpa kehadiran atau laporan ditolak, lalu selesai sampai PDF terbit', async () => {
    await ok(`/kegiatan/${coaching.id}/aksi/mulai`, lead, 'POST', {});
    await denied(422, `/kegiatan/${coaching.id}/aksi/akhiri`, lead, 'POST', {});
    const detail = await ok(`/kegiatan/${coaching.id}`, member);
    assert.equal(detail.participants[0].attendance, 'KONFIRMASI');
    await ok(`/kegiatan/${coaching.id}/peserta`, member, 'PATCH', { items: [{ id: detail.participants[0].id, attendance: 'HADIR' }] });
    await denied(400, `/kegiatan/${coaching.id}/peserta`, member, 'PATCH', { items: [{ id: detail.participants[0].id, attendance: 'HADIR', pre_score: 60 }] });
    await denied(400, `/kegiatan/${coaching.id}/undangan`, publisherToken, 'POST', { feedback: 'Materi jelas.' });
    const ended = await ok(`/kegiatan/${coaching.id}/aksi/akhiri`, lead, 'POST', {});
    assert.match(ended.report_draft, /dihadiri 1 dari 1 peserta/);
    assert.doesNotMatch(ended.report_draft, /tes awal|tes akhir/);
    assert.match(await denied(422, `/kegiatan/${coaching.id}/aksi/sahkan`, head, 'POST', {}), /Laporan belum lengkap/);
    await denied(400, `/kegiatan/${coaching.id}/laporan`, lead, 'PUT', { report_summary: 'بسم', recommendation: 'x' });
    await ok(`/kegiatan/${coaching.id}/laporan`, lead, 'PUT', { report_summary: ended.report_draft, recommendation: 'Lanjutkan pembinaan berkala.' });
    await denied(422, `/kegiatan/${coaching.id}/aksi/sahkan`, head, 'POST', {});
    await ok(`/kegiatan/${coaching.id}/dokumentasi`, member, 'POST', { file_ids: [await uploadPng(member)] });
    const letterPath = `/public/surat/${letterToken('laporan-kegiatan', coaching.id)}`;
    assert.equal((await raw(letterPath)).status, 404, 'laporan belum sah tidak boleh terbuka lewat QR');
    const done = await ok(`/kegiatan/${coaching.id}/aksi/sahkan`, head, 'POST', {});
    assert.equal(done.status, 'SELESAI');
    const pdf = await raw(`/kegiatan/${coaching.id}/laporan.pdf`, lead);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    const pdfBytes = Buffer.from(await pdf.arrayBuffer());
    assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-');
    assert.match((await pdfTextLines(pdfBytes)).join('\n'), /Foto 1/, 'foto dokumentasi tampil di laporan');
    assert.equal((await raw(letterPath)).status, 200);
    await denied(409, `/kegiatan/${coaching.id}/dokumentasi/${done.files[0].id}`, lead, 'DELETE');
    assert.deepEqual(done.timeline.filter(item => item.action === 'STATUS_TRANSITION').map(item => item.to),
      ['DIAJUKAN', 'DIKEMBALIKAN', 'DIAJUKAN', 'DISETUJUI', 'BERLANGSUNG', 'MENUNGGU_LAPORAN', 'SELESAI']);
    assert.ok(done.timeline.every(item => item.actor_name !== 'Sistem' && item.created_at));
  });

  let watch;
  let instrument;
  await test('Pengawasan: instrumen usulan dipakai setelah disetujui Kepala, surat tugas terbit saat rencana disetujui', async () => {
    instrument = await ok('/instrumen', lead, 'POST', { name: 'Daftar periksa peredaran', items: [{ question: 'STT tercantum?', answer_type: 'YA_TIDAK' }, { question: 'Catatan kertas', answer_type: 'TEKS', required: false }] }, 201);
    const body = { kind: 'PENGAWASAN', title: 'Pengawasan toko', scale: 'WILAYAH', province: 'DKI Jakarta', location: 'Pasar Senen', starts_on: today, ends_on: today, object_type: 'PEREDARAN', instrument_id: instrument.id, members };
    await denied(422, '/kegiatan', lead, 'POST', body);
    await denied(403, `/instrumen/${instrument.id}/keputusan`, lead, 'POST', { status: 'BERLAKU' });
    await ok(`/instrumen/${instrument.id}/keputusan`, head, 'POST', { status: 'BERLAKU' });
    watch = await ok('/kegiatan', lead, 'POST', body, 201);
    await denied(404, `/kegiatan/${watch.id}/surat-tugas.pdf`, lead);
    await ok(`/kegiatan/${watch.id}/aksi/ajukan`, lead, 'POST', {});
    const approved = await ok(`/kegiatan/${watch.id}/aksi/setujui`, head, 'POST', {});
    assert.match(approved.assignment_letter_no, /^B-\d{4}\//);
    assert.equal((await raw(`/kegiatan/${watch.id}/surat-tugas.pdf`, lead)).status, 200);
    const letter = await raw(`/public/surat/${letterToken('surat-tugas', watch.id)}`);
    assert.equal(letter.status, 200);
    // Bukan application/pdf: aplikasi pengunduh (mis. IDM) menyambar respons PDF.
    assert.match(letter.headers.get('content-type'), /^application\/json/);
    const { data: letterFile } = await letter.json();
    assert.match(letterFile.filename, /\.pdf$/);
    assert.equal(Buffer.from(letterFile.file_base64, 'base64').subarray(0, 5).toString(), '%PDF-');
    await ok(`/kegiatan/${watch.id}/aksi/mulai`, lead, 'POST', {});
  });

  let inspectionId;
  await test('Pengawasan: pemeriksaan luring yang dikirim ulang (termasuk bersamaan) hanya tercatat satu kali', async () => {
    assert.equal((await ok(`/stt?nomor=${encodeURIComponent(sttNo)}`, lead)).publisher_id, publisher.id);
    const body = {
      client_key: randomUUID(), inspected_at: new Date().toISOString(), place: 'Toko Buku A', province: 'DKI Jakarta', latitude: -6.17, longitude: 106.84,
      mushaf: { title: 'Mushaf Uji Pengawasan', publisher_name: 'Nama di sampul', stt_number: sttNo, origin: 'DALAM_NEGERI', print_year: 2026 },
      answers: [], file_ids: [await uploadPng(member)],
    };
    assert.match(await denied(422, `/pengawasan/${watch.id}/pemeriksaan`, member, 'POST', body), /butir wajib/);
    body.answers = [{ item_id: instrument.items.find(item => item.required).id, answer: 'YA' }];
    const results = await Promise.all([1, 2, 3].map(() => call(`/pengawasan/${watch.id}/pemeriksaan`, member, 'POST', body)));
    assert.deepEqual(results.map(item => item.status), [201, 201, 201]);
    assert.equal(new Set(results.map(item => item.json.data.id)).size, 1);
    assert.equal(await prisma.inspection.count({ where: { activity_id: watch.id } }), 1);
    inspectionId = results[0].json.data.id;
    const mushaf = (await prisma.inspection.findUnique({ where: { id: inspectionId }, include: { mushaf: true } })).mushaf;
    assert.equal(mushaf.publisher_id, publisher.id);
    assert.equal(mushaf.publisher_name, publisher.legal_name);
  });

  let findingId;
  let evidenceFile;
  await test('Temuan: ketua yang mentashih naskah ditolak memverifikasi; Kepala menunjuk pengganti', async () => {
    evidenceFile = await uploadPng(member);
    const body = { inspection_id: inspectionId, error_type: 'Kesalahan harakat', severity: 'KRITIS', surah: 2, ayah: 255, page: '42', description: 'Harakat kasrah tertulis fathah.', file_ids: [evidenceFile] };
    await denied(422, '/temuan', member, 'POST', { ...body, ayah: 287 });
    await denied(400, '/temuan', member, 'POST', { ...body, surah: undefined });
    findingId = (await ok('/temuan', member, 'POST', body, 201)).id;
    const listed = (await ok(`/temuan?province=${encodeURIComponent('DKI Jakarta')}&search=${encodeURIComponent(publisher.legal_name)}`, head)).items.find(item => item.id === findingId);
    assert.equal(listed.publisher.legal_name, publisher.legal_name);
    assert.equal(listed.inspection.province, 'DKI Jakarta');
    assert.ok(await prisma.notification.count({ where: { type: 'FINDING_CRITICAL', user_id: headId } }));
    assert.match(await denied(403, `/temuan/${findingId}/aksi/verifikasi`, lead, 'POST', {}), /pernah mentashih/);
    await denied(403, `/temuan/${findingId}/aksi/verifikasi`, member, 'POST', {});
    await denied(403, `/temuan/${findingId}/verifikator`, lead, 'POST', { user_id: memberId });
    await denied(422, `/temuan/${findingId}/verifikator`, head, 'POST', { user_id: leadId });
    await ok(`/temuan/${findingId}/verifikator`, head, 'POST', { user_id: otherId });
  });

  const verifier = await token('dokumentator');
  await test('Temuan: hanya terlihat penerbit pemilik setelah dikirim, termasuk lewat alamat langsung dan berkas', async () => {
    await ok(`/temuan/${findingId}/aksi/verifikasi`, verifier, 'POST', {});
    await denied(404, `/publisher/temuan/${findingId}`, publisherToken);
    assert.equal((await raw(`/uploads/${evidenceFile}`, publisherToken)).status, 403);
    await denied(422, `/temuan/${findingId}/aksi/kirim`, verifier, 'POST', {});
    await denied(422, `/temuan/${findingId}/aksi/tangani`, verifier, 'POST', {});
    await ok(`/temuan/${findingId}/aksi/kirim`, verifier, 'POST', { due_on: tomorrow });
    await ok(`/publisher/temuan/${findingId}`, publisherToken);
    assert.equal((await raw(`/uploads/${evidenceFile}`, publisherToken)).status, 200);
    await denied(404, `/publisher/temuan/${findingId}`, publisherBToken);
    await denied(403, `/temuan/${findingId}`, publisherBToken);
    assert.equal((await ok('/publisher/temuan', publisherBToken)).items.length, 0);
    assert.equal((await raw(`/uploads/${evidenceFile}`, publisherBToken)).status, 403);
    await denied(404, `/publisher/temuan/${findingId}/tanggapan`, publisherBToken, 'POST', { content: 'Bukan milik saya.', file_ids: [await uploadPng(publisherBToken)] });
  });

  await test('Temuan: tenggat terlewat menjadi Diperiksa ulang satu kali; tanggapan wajib berbukti', async () => {
    await prisma.finding.update({ where: { id: findingId }, data: { due_on: toDate(todayWib(new Date(Date.now() - 86_400_000))) } });
    await runSupervisionReminders();
    await runSupervisionReminders();
    const late = await ok(`/temuan/${findingId}`, verifier);
    assert.equal(late.status, 'DIPERIKSA_ULANG');
    assert.equal(late.no_response, true);
    assert.equal(late.timeline.filter(item => item.action === 'STATUS_TRANSITION' && item.actor_name === 'Sistem').length, 1);
    assert.equal(await prisma.notification.count({ where: { type: 'STT_EXPIRY_30', registration_id: reg.id } }), 1);
    await denied(422, `/temuan/${findingId}/aksi/perbaikan`, verifier, 'POST', { due_on: tomorrow });
    await ok(`/temuan/${findingId}/aksi/perbaikan`, verifier, 'POST', { due_on: tomorrow, note: 'Kirim bukti perbaikan.' });
    await denied(400, `/publisher/temuan/${findingId}/tanggapan`, publisherToken, 'POST', { content: 'Sudah kami perbaiki.', file_ids: [] });
    const answered = await ok(`/publisher/temuan/${findingId}/tanggapan`, publisherToken, 'POST', { content: 'Sudah kami perbaiki.', file_ids: [await uploadPng(publisherToken)] });
    assert.equal(answered.status, 'DIPERIKSA_ULANG');
  });

  await test('Temuan: tidak dapat ditutup selama pembinaan terkait belum selesai atau sanksi belum diputus', async () => {
    const linked = await ok('/kegiatan', verifier, 'POST', { ...plan, title: 'Pembinaan tindak lanjut', members: [{ user_id: otherId, role: 'KETUA' }], finding_id: findingId }, 201);
    assert.match(await denied(422, `/temuan/${findingId}/aksi/tutup`, verifier, 'POST', { note: 'Selesai.' }), /pembinaan/);
    await prisma.supervisionActivity.update({ where: { id: linked.id }, data: { status: 'SELESAI' } });
    const sanction = { form: 'TEGURAN', reason: 'Kesalahan berulang pada cetakan.' };
    const both = await Promise.all([1, 2].map(() => call(`/temuan/${findingId}/sanksi`, verifier, 'POST', sanction)));
    assert.deepEqual(both.map(item => item.status).sort(), [200, 409]);
    assert.match(await denied(422, `/temuan/${findingId}/aksi/tutup`, verifier, 'POST', { note: 'Selesai.' }), /sanksi/);
    const { sanctions } = await ok(`/temuan/${findingId}`, head);
    await denied(403, `/temuan/${findingId}/sanksi/${sanctions[0].id}/keputusan`, verifier, 'POST', { decision: 'DISETUJUI' });
    await ok(`/temuan/${findingId}/sanksi/${sanctions[0].id}/keputusan`, head, 'POST', { decision: 'DISETUJUI' });
    const closed = await ok(`/temuan/${findingId}/aksi/tutup`, verifier, 'POST', { note: 'Perbaikan sesuai.' });
    assert.equal(closed.status, 'DITUTUP');
    assert.equal(closed.responses[0].recheck_result, 'Perbaikan sesuai.');
  });

  await test('Aduan: menjadi temuan atau digabungkan, dan identitas pelapor tidak bocor ke penerbit', async () => {
    const reporter = { reporter_name: 'Pelapor Rahasia', phone: '081299887766', email: 'pelapor.rahasia@contoh.test' };
    const makeComplaint = code => prisma.complaint.create({ data: {
      complaint_code: code, type: 'KESALAHAN_CETAK', status: 'MENUNGGU_TINDAK_LANJUT', ...reporter, reporter_gender: 'PEREMPUAN', reporter_age: 30, reporter_occupation: 'Guru',
      address: 'Jl. Rahasia 1', province_code: '31', province_name: 'DKI Jakarta', regency_code: '31.75', regency_name: 'Jakarta Timur', district_code: '31.75.01', district_name: 'Matraman', postal_code: '13110',
      publisher_name: publisher.legal_name, mushaf_name: 'Mushaf Aduan', assignees: { create: { user_id: memberId } },
    } });
    const [first, second] = [await makeComplaint(`UJI-A-${Date.now()}`), await makeComplaint(`UJI-B-${Date.now()}`)];
    const body = { mushaf: { title: 'Mushaf Aduan', publisher_name: publisher.legal_name, origin: 'DALAM_NEGERI' }, error_type: 'Halaman tertukar', severity: 'MAYOR', description: 'Halaman 10 dan 12 tertukar.', file_ids: [await uploadPng(member)] };
    await denied(404, `/assigned-complaints/${first.id}/temuan`, lead, 'POST', body);
    const created = await ok(`/assigned-complaints/${first.id}/temuan`, member, 'POST', body, 201);
    await denied(409, `/assigned-complaints/${first.id}/temuan`, member, 'POST', body);
    const context = await ok(`/assigned-complaints/${second.id}/temuan`, member);
    assert.equal(context.similar_complaints, 1);
    assert.ok(context.similar_findings.some(item => item.id === created.id));
    const merged = await ok(`/assigned-complaints/${second.id}/temuan/${created.id}/gabung`, member, 'POST', {});
    assert.equal(merged.complaints.length, 2);
    const byProvince = async name => (await ok(`/temuan?province=${encodeURIComponent(name)}&search=${encodeURIComponent(created.finding_no)}`, head)).items;
    assert.deepEqual((await byProvince('DKI Jakarta')).map(item => item.complaints), [[first, second].map(() => ({ complaint: { province_name: 'DKI Jakarta' } }))]);
    assert.deepEqual(await byProvince('Bali'), []);
    await ok(`/temuan/${created.id}/aksi/verifikasi`, member, 'POST', {});
    await ok(`/temuan/${created.id}/aksi/kirim`, member, 'POST', { due_on: tomorrow });
    const seen = JSON.stringify([
      await ok(`/publisher/temuan/${created.id}`, publisherToken), await ok('/publisher/temuan', publisherToken),
      await prisma.notification.findMany({ where: { user_id: publisher.user_id } }),
    ]);
    for (const secret of [...Object.values(reporter), 'Jl. Rahasia 1', first.complaint_code, first.id]) assert.ok(!seen.includes(secret), `${secret} bocor ke penerbit`);
    assert.ok(!JSON.stringify(merged).includes(reporter.reporter_name));
  });

  await test('Aduan: identitas lama dienkripsi, dilacak dengan kontak, dan bukti dilengkapi pelapor', async () => {
    const previousKey = ENV.COMPLAINT_IDENTITY_KEY;
    ENV.COMPLAINT_IDENTITY_KEY = 'kunci-uji-identitas-pengadu-lpmq-0001';
    try {
      const { id: complaintId, complaint_code: kode } = await prisma.complaint.findFirst({ where: { complaint_code: { startsWith: 'UJI-A-' } } });
      assert.ok(await encryptLegacyReporters() >= 2);
      assert.equal(await encryptLegacyReporters(), 0);
      const stored = await prisma.complaint.findUnique({ where: { id: complaintId }, include: { reporter: true } });
      for (const secret of ['Pelapor Rahasia', '081299887766', 'Jl. Rahasia 1']) assert.ok(!JSON.stringify(stored).includes(secret), secret);
      assert.equal((await ok(`/assigned-complaints/${complaintId}`, member)).reporter_name, 'Pelapor Rahasia');
      const found = await ok('/admin/complaints?type=KESALAHAN_CETAK&search=pelapor%20rahasia', adminToken);
      assert.ok(found.some(item => item.id === complaintId && item.reporter_name === 'Pelapor Rahasia' && !('reporter' in item)));

      const kontak = '+6281299887766';
      const wrong = await denied(404, '/complaints/track', null, 'POST', { kode, kontak: 'orang@lain.test' });
      assert.equal(await denied(404, '/complaints/track', null, 'POST', { kode: 'ADU-KC-20260101-TIDAKADA', kontak }), wrong);
      await denied(400, '/complaints/track', null, 'POST', { kode });
      assert.equal((await ok('/complaints/track', null, 'POST', { kode, kontak })).status, 'MENUNGGU_TINDAK_LANJUT');

      const ask = { catatan: 'Kirim foto halaman 12 yang jelas.' };
      await denied(404, `/assigned-complaints/${complaintId}/request-evidence`, lead, 'POST', ask);
      await denied(403, `/admin/complaints/${complaintId}/request-evidence`, publisherToken, 'POST', ask);
      assert.equal((await ok(`/assigned-complaints/${complaintId}/request-evidence`, member, 'POST', ask)).status, 'BUTUH_BUKTI');
      const send = async (contact, count = 1) => {
        const form = new FormData();
        form.append('kode', kode);
        form.append('kontak', contact);
        for (let i = 0; i < count; i += 1) form.append('bukti', new Blob([png], { type: 'image/png' }), `foto-${i}.png`);
        const res = await fetch(`${base}/complaints/evidence`, { method: 'POST', body: form });
        return { status: res.status, json: await res.json() };
      };
      assert.equal((await send('orang@lain.test')).status, 404);
      assert.equal((await send(kontak, 6)).status, 400);
      // Belum diterima admin: tidak boleh diloloskan lewat ubah status
      await prisma.complaint.update({ where: { id: complaintId }, data: { decided_at: null } });
      await denied(409, `/admin/complaints/${complaintId}/status`, adminToken, 'POST', { status: 'MENUNGGU_TINDAK_LANJUT', keterangan: 'Lanjutkan saja.' });
      await prisma.complaint.update({ where: { id: complaintId }, data: { decided_at: new Date() } });
      const sent = await send(kontak, 2);
      assert.equal(sent.status, 201, JSON.stringify(sent.json));
      assert.equal(sent.json.data.status, 'MENUNGGU_TINDAK_LANJUT');
      assert.equal((await send(kontak)).status, 409);
      const detail = await ok(`/assigned-complaints/${complaintId}`, member);
      const evidence = detail.attachments.filter(item => item.attachment_type === 'BUKTI_TAMBAHAN');
      assert.equal(evidence.length, 2);
      assert.equal((await raw(`/assigned-complaints/${complaintId}/attachments/${evidence[0].id}`, member)).status, 200);
      assert.equal(await prisma.notification.count({ where: { user_id: memberId, type: 'COMPLAINT_EVIDENCE_RECEIVED' } }), 1);
    } finally {
      ENV.COMPLAINT_IDENTITY_KEY = previousKey;
    }
  });

  await test('Kepatuhan penerbit: hanya temuan terbukti yang dihitung, dengan riwayat binaan', async () => {
    const [mushaf, before] = [await prisma.mushafInventory.findFirst({ where: { publisher_id: publisher.id } }), await ok(`/kepatuhan-penerbit/${publisher.id}`, lead)];
    await prisma.finding.create({ data: { finding_no: `UJI-DUGAAN-${Date.now()}`, mushaf_id: mushaf.id, publisher_id: publisher.id, error_type: 'Lainnya', severity: 'KRITIS', description: 'Dugaan tidak terbukti.', status: 'DITUTUP', recorded_by_id: leadId } });
    const { summary, findings } = await ok(`/kepatuhan-penerbit/${publisher.id}`, lead);
    assert.deepEqual(summary, before.summary);
    assert.ok(summary.findings >= 2 && summary.stt_active >= 1 && summary.complaints >= 2);
    assert.equal(summary.sanctions, 1);
    assert.ok(findings.some(item => item.id === findingId && item.status === 'DITUTUP'));
    const listed = (await ok(`/kepatuhan-penerbit?search=${encodeURIComponent(publisher.legal_name)}`, head)).items.find(item => item.id === publisher.id);
    assert.equal(listed.findings, summary.findings);
    const history = await ok(`/riwayat-binaan?publisher_id=${publisher.id}`, lead);
    assert.ok(history.items.some(item => item.activity.id === coaching.id));
    assert.ok((await ok('/riwayat-binaan?participant=PENTASHIH', lead)).items.every(item => item.publisher_id === null));
    await denied(404, '/kepatuhan-penerbit/tidak-ada', lead);
    for (const path of ['/kepatuhan-penerbit', `/kepatuhan-penerbit/${publisher.id}`, '/riwayat-binaan']) await denied(403, path, publisherToken);
  });

  await test('Materi: hanya versi yang berlaku dapat dipakai; versi lama ditarik otomatis', async () => {
    const make = async () => ok('/materi', lead, 'POST', { title: 'Modul rasm', file_id: await uploadPng(lead), valid_from: today }, 201);
    const old = await make();
    const latest = await make();
    assert.equal(latest.version, 2);
    const draft = await ok('/kegiatan', lead, 'POST', plan, 201);
    await denied(422, `/kegiatan/${draft.id}/materi`, lead, 'PUT', { material_ids: [old.id] });
    assert.equal((await ok(`/kegiatan/${draft.id}/materi`, lead, 'PUT', { material_ids: [latest.id] })).materials.length, 1);
    assert.equal((await raw(`/uploads/${latest.file_id}`, publisherToken)).status, 403, 'bukan peserta kegiatan');
    // Admin mengelola data acuan
    const byAdmin = await ok('/materi', adminToken, 'POST', { title: 'Modul admin', file_id: await uploadPng(adminToken), valid_from: today }, 201);
    assert.equal((await raw(`/uploads/${byAdmin.file_id}`, lead)).status, 200);
    await ok(`/materi/${byAdmin.id}/tarik`, adminToken, 'POST', {});
    await denied(403, '/materi', head, 'POST', { title: 'X', file_id: byAdmin.file_id, valid_from: today });
  });

  await test('Layar analisis dan ringkasan dapat dibuka petugas, tidak oleh penerbit', async () => {
    for (const path of ['/kegiatan/pilihan', '/kegiatan/saran-sasaran', '/kegiatan/ringkasan?kind=PENGAWASAN', '/pengawasan/peringatan', '/pengawasan/peta', '/inventaris-mushaf?search=Uji', '/instrumen', '/materi', '/temuan?mine=true&severity=KRITIS', `/kegiatan?kind=PENGAWASAN&from=${today}&to=${today}`]) {
      await ok(path, lead);
      await denied(403, path, publisherToken);
    }
    const alerts = await ok('/pengawasan/peringatan', lead);
    assert.ok(alerts.stt_expiring.items.some(item => item.document_no === sttNo));
    assert.ok(alerts.repeated_complaints.some(item => item.mushaf_name === 'Mushaf Aduan' && item.total === 2));
    assert.ok((await ok('/kegiatan/saran-sasaran', lead)).some(item => item.id === publisher.id));
    const badges = await ok('/sidebar-badges', head);
    assert.ok(Number.isInteger(badges.supervision_approvals));
  });

  await test('Rekap pentashih: hanya memuat penugasan sendiri dan dapat diekspor', async () => {
    const mine = await ok('/my-tashih-recap?search=Mushaf%20Uji%20Pengawasan', lead);
    assert.deepEqual(mine.items.map(item => item.id), [assignment.id]);
    assert.equal(mine.items[0].juz_count, 2);
    assert.deepEqual({ juz: mine.summary.juz, on_time: mine.summary.on_time, completed: mine.summary.completed }, { juz: 2, on_time: 1, completed: 1 });
    assert.equal((await ok('/my-tashih-recap?search=Mushaf%20Uji%20Pengawasan', member)).items.length, 0);
    await denied(403, '/my-tashih-recap', publisherToken);
    assert.ok((await ok(`/my-tashih-recap/activities?from=${today}&to=${today}`, lead)).items.some(item => item.id === watch.id && item.role === 'KETUA'));
    for (const [format, magic] of [['xlsx', 'PK'], ['pdf', '%P']]) {
      const res = await raw(`/my-tashih-recap/export?format=${format}`, lead);
      assert.equal(res.status, 200);
      assert.equal(Buffer.from(await res.arrayBuffer()).subarray(0, 2).toString(), magic);
    }
  });
}
