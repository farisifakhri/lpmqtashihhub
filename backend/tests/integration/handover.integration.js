import assert from 'node:assert/strict';

export async function runHandoverTests({
  test,
  prisma,
  base,
  loginAs,
  publisherToken,
  publisherBToken,
  verifikatorToken,
  adminToken,
  serviceId,
}) {
  const kepalaToken = (await loginAs('kepala@lpmq.kemenag.go.id')).token;
  const distributorToken = (await loginAs('distributor@lpmq.kemenag.go.id')).token;
  const distributorUser = await prisma.user.findUnique({ where: { email: 'distributor@lpmq.kemenag.go.id' } });
  const distributor2Token = (await loginAs('distributor2@lpmq.kemenag.go.id')).token;
  const distributor2User = await prisma.user.findUnique({ where: { email: 'distributor2@lpmq.kemenag.go.id' } });
  const verifierUser = await prisma.user.findUnique({ where: { email: 'verifikator@lpmq.kemenag.go.id' } });

  const call = async (path, token, method = 'GET', body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'pr-ver-06-test',
      },
      ...(method !== 'GET' && body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, json: await response.json() };
  };

  const expect = async (path, token, method = 'GET', body, expectedStatus = 200) => {
    const result = await call(path, token, method, body);
    assert.equal(
      result.status,
      expectedStatus,
      `Expected ${expectedStatus} on ${method} ${path}, got ${result.status}: ${JSON.stringify(result.json)}`
    );
    return result.json.data;
  };

  let reg;
  let assignment;
  let doc;
  let payment;
  let receiptFile;
  let handover;

  const validChecklistPassed = [
    { code: 'REGISTRATION_DATA', result: 'SESUAI' },
    { code: 'DIGITAL_FILES', result: 'SESUAI' },
    { code: 'PHYSICAL_MASTER', result: 'SESUAI' },
    { code: 'MANUSCRIPT_CONTENT', result: 'SESUAI' },
  ];

  // -------------------------------------------------------------
  // SETUP: REGISTRASI SAMPAI PEMBAYARAN VERIFIED
  // -------------------------------------------------------------
  await test('PR-VER-06 Setup: Registrasi, verifikasi, surat disetujui, dan pembayaran lunas', async () => {
    reg = await expect(
      '/registrations',
      publisherToken,
      'POST',
      {
        service_type_id: serviceId,
        title: 'Mushaf Standar Uji Serah Terima Master Fisik',
        mushaf_details: {
          penanggung_jawab_produk: 'Penanggung Jawab Uji',
          jenis_mushaf: 'Mushaf Standar Usmani',
          sizes: [{ ukuran: 'Standar A4 (21,0 x 29,7 cm)', oplah: 1000 }],
          surat_permohonan_file_id: 'mock-file-permohonan',
          cover_file_id: 'mock-file-cover',
          contoh_halaman_file_id: 'mock-file-contoh',
        },
      },
      201
    );

    await expect(`/registrations/${reg.id}/physical-master`, publisherToken, 'PUT', {
      format: 'A4',
      binding_method: 'PER_JUZ',
      volume_count: 30,
      delivery_method: 'LANGSUNG',
      notes: 'Master 30 juz diserahkan langsung',
    });

    await expect(`/registrations/${reg.id}/submit`, publisherToken, 'POST');
    await expect(`/registrations/${reg.id}/dispatch-physical`, publisherToken, 'POST', { courier: 'LOKET_LPMQ' });

    await expect(`/registrations/${reg.id}/physical-master/receive`, adminToken, 'POST', {
      decision: 'RECEIVED',
      condition: 'BAIK',
      receipt_no: `TT-MASTER-${Date.now()}`,
      volume_count: 30,
    });

    const assigned = await expect(
      `/registrations/${reg.id}/verification-assignments`,
      adminToken,
      'POST',
      {
        verifier_id: verifierUser.id,
        nota_no: `ND-HO-${Date.now()}`,
        notes: 'Penugasan verifikator uji serah terima',
      },
      201
    );
    assignment = assigned.assignment;

    await expect(`/verification-assignments/${assignment.id}/start`, verifikatorToken, 'PATCH');

    doc = await expect(
      `/verification-assignments/${assignment.id}/result-drafts`,
      verifikatorToken,
      'POST',
      {
        decision: 'PASSED',
        billing_no: `SIMPONI-HO-${reg.id}`,
        checklist: validChecklistPassed,
        notes: 'Semua butir sesuai kriteria',
        letter_text: 'Naskah dinyatakan lolos verifikasi administrasi dan format.',
      },
      201
    );

    // Kepala LPMQ setujui
    await expect(`/verification-documents/${doc.id}/approve`, kepalaToken, 'POST', {
      document_numbers: {
        SURAT_HASIL_VERIFIKASI: 'B-777/LPMQ.01/TL.00/09/2026',
        BERITA_ACARA_VERIFIKASI: 'BA-777/LPMQ.01/TL.00/09/2026',
      },
    });

    // Verifikator kirim surat resmi -> AWAITING_PAYMENT & Payment terbit
    // Sesuai B-22: Pengesahan Kepala LPMQ otomatis mengirimkan surat ke penerbit (SENT)
    const currentDoc = await prisma.verificationDocument.findUnique({ where: { id: doc.id } });
    if (currentDoc.status === 'SENT') {
      payment = await prisma.paymentRecord.findFirst({ where: { registration_id: reg.id }, orderBy: { created_at: 'desc' } });
    } else {
      const sent = await expect(`/verification-documents/${doc.id}/send`, verifikatorToken, 'POST', { channel: 'IN_APP' });
      payment = sent.payment;
    }
    assert.ok(payment, 'Payment record harus terbentuk');

    // Siapkan upload bukti bayar
    const uploadRes = await fetch(`${base}/uploads`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${publisherToken}`,
        'Content-Type': 'application/pdf',
      },
      body: Buffer.from('%PDF-1.4\nBukti Bayar Resmi BSI\n%%EOF'),
    });
    receiptFile = (await uploadRes.json()).data;
  });

  // -------------------------------------------------------------
  // EPIC H: PENYERAHAN MASTER FISIK KE DISTRIBUTOR
  // -------------------------------------------------------------
  await test('PR-VER-06: Penyerahan master fisik dicegah sebelum pembayaran PNBP diverifikasi sah (LUNAS)', async () => {
    const handoverPath = `/registrations/${reg.id}/physical-master/handovers`;

    // Negative: Status registrasi masih AWAITING_PAYMENT (belum konfirmasi bayar) -> 409
    await expect(handoverPath, verifikatorToken, 'POST', {
      to_user_id: distributorUser.id,
      condition: 'BAIK',
      volume_count: 30,
    }, 409);

    // Penerbit konfirmasi bayar -> status registrasi jadi PAYMENT_VERIFICATION, payment jadi PAID
    await expect(`/payments/${payment.id}/confirm`, publisherToken, 'POST', {
      receipt_file_id: receiptFile.id,
      external_ref: 'NTPN-TEST-HANDOVER-01',
    });

    // Negative: Pembayaran baru berstatus PAID, belum diverifikasi sah (VERIFIED) oleh verifikator -> 409
    await expect(handoverPath, verifikatorToken, 'POST', {
      to_user_id: distributorUser.id,
      condition: 'BAIK',
      volume_count: 30,
    }, 409);
  });

  await test('PR-VER-06: Verifikator mengesahkan pembayaran lalu menyerahkan master fisik ke Distributor', async () => {
    // 1. Verifikator mengesahkan pembayaran PNBP
    await expect(`/payments/${payment.id}/verify`, verifikatorToken, 'PATCH');
    await prisma.registration.update({ where: { id: reg.id }, data: {
      core_team_number: 1, core_verifier_id: verifierUser.id, core_distributor_id: distributorUser.id,
    } });
    const readyQueue = await expect('/verification-assignments?handover_ready=true', verifikatorToken);
    assert.ok(readyQueue.items.some(item => item.id === assignment.id));

    // 2. Mengambil daftar distributor aktif
    const distributors = await expect('/master/distributors', verifikatorToken);
    assert.ok(Array.isArray(distributors));
    assert.ok(distributors.some((d) => d.id === distributorUser.id));

    // 3. Negative: Penerbit dan distributor dilarang menyerahkan master fisik (hanya verifikator)
    const handoverPath = `/registrations/${reg.id}/physical-master/handovers`;
    await expect(handoverPath, publisherToken, 'POST', { to_user_id: distributorUser.id }, 403);
    await expect(handoverPath, distributorToken, 'POST', { to_user_id: distributorUser.id }, 403);

    // 4. Negative: Memilih user penerima yang bukan distributor
    await expect(handoverPath, verifikatorToken, 'POST', { to_user_id: verifierUser.id }, 400);

    // 5. Distributor tujuan diambil langsung dari tim inti tanpa input ulang.
    const created = await expect(handoverPath, verifikatorToken, 'POST', {
      condition: 'LENGKAP_30_JUZ',
      volume_count: 30,
      notes: 'Master fisik ukuran A4 rapi dalam box naskah.',
    }, 201);

    assert.ok(created.handover);
    assert.equal(created.handover.status, 'PENDING');
    assert.equal(created.handover.to_user_id, distributorUser.id);
    assert.equal(created.handover.volume_count, 30);
    assert.match(created.handover.receipt_no, /^BAST-\d{4}\/LPMQ\.01\/TL\.01\/[IVX]+\/\d{4}$/);
    handover = created.handover;
    const afterHandoverQueue = await expect('/verification-assignments?handover_ready=true', verifikatorToken);
    assert.ok(!afterHandoverQueue.items.some(item => item.id === assignment.id));

    const pdfPath = `${base}/physical-master/handovers/${handover.id}/pdf`;
    const pdfResponse = await fetch(pdfPath, { headers: { Authorization: `Bearer ${verifikatorToken}` } });
    assert.equal(pdfResponse.status, 200);
    assert.match(pdfResponse.headers.get('content-type') || '', /application\/pdf/);
    assert.equal(Buffer.from(await pdfResponse.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
    const unrelatedResponse = await fetch(pdfPath, { headers: { Authorization: `Bearer ${distributor2Token}` } });
    assert.equal(unrelatedResponse.status, 403);

    // Status registrasi berpindah ke WAITING_DISTRIBUTOR_RECEIPT
    const regCheck = await prisma.registration.findUnique({ where: { id: reg.id } });
    assert.equal(regCheck.status, 'WAITING_DISTRIBUTOR_RECEIPT');

    // 6. Negative: Penyerahan ganda saat masih PENDING ditolak (409)
    await expect(handoverPath, verifikatorToken, 'POST', {
      to_user_id: distributorUser.id,
      volume_count: 30,
    }, 409);
  });

  await test('PR-VER-06: Query daftar dan rincian serah-terima fisik', async () => {
    // 1. Antrean serah-terima fisik
    const list = await expect('/physical-master/handovers', distributorToken);
    assert.ok(Array.isArray(list.items));
    assert.ok(list.items.some((h) => h.id === handover.id));

    // 2. Detail satu serah-terima
    const detail = await expect(`/physical-master/handovers/${handover.id}`, distributorToken);
    assert.equal(detail.id, handover.id);
    assert.equal(detail.status, 'PENDING');
    assert.equal(detail.to_user.id, distributorUser.id);

    // 3. Riwayat serah-terima per registrasi
    const regHandovers = await expect(`/registrations/${reg.id}/physical-master/handovers`, verifikatorToken);
    assert.ok(Array.isArray(regHandovers));
    assert.equal(regHandovers.length, 1);
  });

  await test('PR-VER-06: Distributor mengonfirmasi penerimaan master fisik & menetapkan tenggat pentashihan', async () => {
    const receivePath = `/physical-master/handovers/${handover.id}/receive`;

    // 1. Negative: Verifikator dan Penerbit dilarang mengonfirmasi penerimaan atas nama Distributor (BR-VER-013)
    await expect(receivePath, verifikatorToken, 'POST', {}, 403);
    await expect(receivePath, publisherToken, 'POST', {}, 403);

    // 1b. Negative: Distributor B dilarang menerima handover yang ditujukan kepada Distributor A (P0/P1 Ownership Guard)
    const crossDistributorReceive = await call(receivePath, distributor2Token, 'POST', {});
    assert.equal(crossDistributorReceive.status, 403);
    assert.match(crossDistributorReceive.json.message || '', /bukan petugas Distributor tujuan/i);

    // 2. Tenggat mengikuti SLA layanan dan kalender hari kerja saat diterima.
    const received = await expect(receivePath, distributorToken, 'POST', {
      condition: 'BAIK_SESUAI_LOKET',
      volume_count: 30,
      notes: 'Fisik master diterima lengkap 30 juz di loket pentashihan.',
    });

    assert.equal(received.handover.status, 'RECEIVED');
    assert.ok(received.handover.received_at);
    assert.equal(received.handover.condition, 'BAIK_SESUAI_LOKET');
    assert.ok(received.handover.tashih_due_at);
    const dueDate = new Date(received.handover.tashih_due_at);
    const jakartaDueDate = new Date(dueDate.getTime() + 7 * 3600000).toISOString().slice(0, 10);
    const calendarDay = await prisma.workingDay.findUnique({ where: { date: new Date(`${jakartaDueDate}T00:00:00Z`) } });
    assert.equal(calendarDay?.is_working_day, true);

    // 3. Status registrasi resmi berpindah ke WAITING_DISTRIBUTION (Modul Verifikasi Selesai)
    const regFinal = await prisma.registration.findUnique({ where: { id: reg.id } });
    assert.equal(regFinal.status, 'WAITING_DISTRIBUTION');

    // 4. Negative: Serah terima yang sudah diterima tidak dapat diproses ulang (409)
    await expect(receivePath, distributorToken, 'POST', {}, 409);
  });

  await test('PR-VER-06: Skenario alternatif penolakan/pengembalian master fisik cacat oleh Distributor', async () => {
    // Buat registrasi kedua untuk menguji alur return fisik
    const reg2 = await expect(
      '/registrations',
      publisherToken,
      'POST',
      {
        service_type_id: serviceId,
        title: 'Mushaf Uji Pengembalian Fisik',
        mushaf_details: {
          penanggung_jawab_produk: 'Penanggung Jawab Uji',
          jenis_mushaf: 'Mushaf Standar Usmani',
          sizes: [{ ukuran: 'Standar A4 (21,0 x 29,7 cm)', oplah: 1000 }],
          surat_permohonan_file_id: 'mock-file-permohonan',
          cover_file_id: 'mock-file-cover',
          contoh_halaman_file_id: 'mock-file-contoh',
        },
      },
      201
    );
    await expect(`/registrations/${reg2.id}/physical-master`, publisherToken, 'PUT', {
      format: 'A4', binding_method: 'PER_JUZ', volume_count: 30, delivery_method: 'LANGSUNG',
    });
    await expect(`/registrations/${reg2.id}/submit`, publisherToken, 'POST');
    await expect(`/registrations/${reg2.id}/dispatch-physical`, publisherToken, 'POST', { courier: 'LOKET_LPMQ' });
    await expect(`/registrations/${reg2.id}/physical-master/receive`, adminToken, 'POST', {
      decision: 'RECEIVED',
      receipt_no: `TT-M2-${Date.now()}`,
      condition: 'BAIK',
      volume_count: 30,
    });
    const asg2 = (await expect(`/registrations/${reg2.id}/verification-assignments`, adminToken, 'POST', {
      verifier_id: verifierUser.id,
      nota_no: `ND-HO2-${Date.now()}`,
      notes: 'Penugasan reg 2',
    }, 201)).assignment;
    await expect(`/verification-assignments/${asg2.id}/start`, verifikatorToken, 'PATCH');
    const doc2 = await expect(`/verification-assignments/${asg2.id}/result-drafts`, verifikatorToken, 'POST', {
      decision: 'PASSED', billing_no: `SIMPONI-HO2-${reg2.id}`, checklist: validChecklistPassed, letter_text: 'Naskah dinyatakan memenuhi syarat verifikasi administrasi dan format.',
    }, 201);
    await expect(`/verification-documents/${doc2.id}/approve`, kepalaToken, 'POST', {
      document_numbers: {
        SURAT_HASIL_VERIFIKASI: `B-778-${Date.now()}/LPMQ.01/TL.00/09/2026`,
        BERITA_ACARA_VERIFIKASI: `BA-778-${Date.now()}/LPMQ.01/TL.00/09/2026`,
      },
    });
    const currentDoc2 = await prisma.verificationDocument.findUnique({ where: { id: doc2.id } });
    let payment2;
    if (currentDoc2.status === 'SENT') {
      payment2 = await prisma.paymentRecord.findFirst({ where: { registration_id: reg2.id }, orderBy: { created_at: 'desc' } });
    } else {
      const sent2 = await expect(`/verification-documents/${doc2.id}/send`, verifikatorToken, 'POST', { channel: 'IN_APP' });
      payment2 = sent2.payment;
    }
    assert.ok(payment2, 'Payment record 2 harus terbentuk');
    await expect(`/payments/${payment2.id}/confirm`, publisherToken, 'POST', {
      receipt_file_id: receiptFile.id, external_ref: 'NTPN-REG2',
    });
    await expect(`/payments/${payment2.id}/verify`, verifikatorToken, 'PATCH');

    // Verifikator serahkan master
    const ho2 = (await expect(`/registrations/${reg2.id}/physical-master/handovers`, verifikatorToken, 'POST', {
      to_user_id: distributorUser.id, volume_count: 30,
    }, 201)).handover;

    const returnPath = `/physical-master/handovers/${ho2.id}/return`;

    // Negative: Alasan pengembalian wajib min 5 char
    await expect(returnPath, distributorToken, 'POST', { reason: 'abc' }, 400);

    // Negative: Verifikator dilarang menolak atas nama Distributor
    await expect(returnPath, verifikatorToken, 'POST', { reason: 'Juz 15 halaman terbalik' }, 403);

    // Negative: Distributor B dilarang menolak/mengembalikan berkas yang ditujukan kepada Distributor A
    const crossReturn = await call(returnPath, distributor2Token, 'POST', {
      reason: 'Fisik rusak menurut distributor 2',
    });
    assert.equal(crossReturn.status, 403);
    assert.match(crossReturn.json.message || '', /bukan petugas Distributor tujuan/i);

    // Sukses: Distributor mengembalikan fisik cacat
    const returned = await expect(returnPath, distributorToken, 'POST', {
      reason: 'Ditemukan halaman terbalik dan jilid juz 15 cacat cetak saat pemeriksaan meja.',
    });

    assert.equal(returned.handover.status, 'RETURNED');
    const reg2Check = await prisma.registration.findUnique({ where: { id: reg2.id } });
    assert.equal(reg2Check.status, 'PHYSICAL_HANDOVER_CORRECTION_REQUIRED');
    assert.equal(reg2Check.revision_source, 'PHYSICAL_HANDOVER');

    const replacement = (await expect(`/registrations/${reg2.id}/physical-master/handovers`, verifikatorToken, 'POST', {
      to_user_id: distributorUser.id, condition: 'SUDAH_DIPERBAIKI', volume_count: 30,
      notes: 'Jilid juz 15 diganti dan halaman diperiksa ulang.',
    }, 201)).handover;
    assert.notEqual(replacement.receipt_no, ho2.receipt_no);
    assert.equal(replacement.status, 'PENDING');
    const afterResubmit = await prisma.registration.findUnique({ where: { id: reg2.id } });
    assert.equal(afterResubmit.status, 'WAITING_DISTRIBUTOR_RECEIPT');
    assert.equal(afterResubmit.revision_source, null);
    const originalPayment = await prisma.paymentRecord.findUnique({ where: { id: payment2.id } });
    assert.equal(originalPayment.status, 'VERIFIED');
    await expect(`/physical-master/handovers/${replacement.id}/receive`, distributorToken, 'POST', {
      condition: 'BAIK', volume_count: 30,
    });
  });
}

