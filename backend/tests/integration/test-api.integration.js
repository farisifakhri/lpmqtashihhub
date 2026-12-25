process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import { test as nodeTest } from 'node:test';
import { createHash } from 'node:crypto';
import app from '../../src/app.js';
import { prisma } from '../../src/config/database.js';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { assertIsolatedTestDatabase } from '../../src/utils/test-database.js';
import { runWorkflowTests } from './workflow.integration.js';
import { runMasterTests } from './master.integration.js';
import { runVerificationIntakeTests } from './verification-intake.integration.js';
import { runVerificationReviewTests } from './verification-review.integration.js';
import { runVerificationApprovalPaymentTests } from './verification-approval-payment.integration.js';
import { runVerificationDispatchTests } from './b22-verification-dispatch.integration.js';
import { runDistributorSlaTests } from './b23-distributor-sla.integration.js';
import { runHandoverTests } from './handover.integration.js';
import { runUserManagementTests } from './user-management.integration.js';
import { runVerificationPerformanceRbacTests } from './verification-performance-rbac.integration.js';
import { runSurveyTests } from './survey.integration.js';
import { runSupervisionTests } from './supervision.integration.js';

const PORT = 5005;
const BASE_URL = `http://localhost:${PORT}/api/v1`;

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

async function test(name, fn) {
  totalTests++;
  let failure;
  await nodeTest(name, async () => {
    try { await fn(); }
    catch (error) { failure = error; throw error; }
  });
  if (failure) failedTests++;
  else passedTests++;
}

async function runTests() {
  assertIsolatedTestDatabase(process.env.DATABASE_URL);
  console.log('🧪 Memulai Test Suite Backend LPMQ (Assertions, Negative & Security Checks)...');

  const server = app.listen(PORT, async () => {
    try {
      // Helper login
      async function loginAs(email, password = 'password123') {
        const res = await fetch(`${BASE_URL}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const json = await res.json();
        return { status: res.status, json, token: json.data?.token };
      }

      console.log('\n--- Kategori A: Health Check & Konfigurasi Keamanan ---');
      await test('Health check sistem mengembalikan UP dan DB CONNECTED', async () => {
        const res = await fetch(`${BASE_URL}/health`);
        assert.strictEqual(res.status, 200, 'HTTP status harus 200');
        const json = await res.json();
        assert.strictEqual(json.status, 'UP');
        assert.strictEqual(json.database.status, 'CONNECTED');
      });

      await test('Negative: Akses endpoint terproteksi tanpa token ditolak (401)', async () => {
        const res = await fetch(`${BASE_URL}/registrations`);
        assert.strictEqual(res.status, 401);
        const json = await res.json();
        assert.strictEqual(json.success, false);
      });

      await test('Negative: Akses dengan token palsu/rusak ditolak (401)', async () => {
        const res = await fetch(`${BASE_URL}/registrations`, {
          headers: { Authorization: 'Bearer token_palsu_random_123' },
        });
        assert.strictEqual(res.status, 401);
      });

      console.log('\n--- Kategori B: Master Data ---');
      let serviceTypesList = [];
      await test('Master Categories mengembalikan tepat 4 kategori mushaf', async () => {
        const res = await fetch(`${BASE_URL}/master/categories`);
        assert.strictEqual(res.status, 200);
        const json = await res.json();
        assert.strictEqual(json.success, true);
        assert.strictEqual(json.data.length, 4);
      });

      await test('Master Service Types mengembalikan 17 layanan standar', async () => {
        const res = await fetch(`${BASE_URL}/master/service-types`);
        assert.strictEqual(res.status, 200);
        const json = await res.json();
        assert.strictEqual(json.success, true);
        assert.strictEqual(json.data.length, 17);
        serviceTypesList = json.data;
      });

      console.log('\n--- Kategori C: Autentikasi & Multi-Role ---');
      let adminToken = '';
      let verifikatorToken = '';
      let publisherToken = '';
      let dokumentatorToken = '';
      let publisherUser = null;

      await test('Login SUPERADMIN berhasil dan memperoleh token', async () => {
        const { status, json, token } = await loginAs('admin@lpmq.kemenag.go.id');
        assert.strictEqual(status, 200);
        assert.ok(token, 'Token harus ada');
        assert.ok(json.data.user.roles.includes('SUPERADMIN'));
        adminToken = token;
      });

      await test('Login VERIFIKATOR berhasil', async () => {
        const { status, token } = await loginAs('verifikator@lpmq.kemenag.go.id');
        assert.strictEqual(status, 200);
        verifikatorToken = token;
      });

      await test('Login DOKUMENTATOR berhasil', async () => {
        const { status, token } = await loginAs('dokumentator@lpmq.kemenag.go.id');
        assert.strictEqual(status, 200);
        dokumentatorToken = token;
      });

      await test('Login PENERBIT berhasil dan membawa publisherId', async () => {
        const { status, json, token } = await loginAs('penerbit@mushafnusantara.com');
        assert.strictEqual(status, 200);
        assert.ok(json.data.user.publisherId, 'publisherId harus tersedia');
        publisherToken = token;
        publisherUser = json.data.user;
      });

      // Legacy workflow fixtures reference these IDs. Keep them as real, owned
      // StoredFile records so current submit validation can check MIME and ownership.
      const mockRegistrationFiles = [
        { id: 'mock-file-permohonan', file_name: 'surat-permohonan.pdf', mime_type: 'application/pdf' },
        { id: 'mock-file-cover', file_name: 'cover.png', mime_type: 'image/png' },
        { id: 'mock-file-contoh', file_name: 'contoh-halaman.pdf', mime_type: 'application/pdf' },
      ];
      for (const file of mockRegistrationFiles) {
        await prisma.storedFile.upsert({
          where: { id: file.id },
          update: {
            owner_id: publisherUser.id,
            file_name: file.file_name,
            mime_type: file.mime_type,
            file_size: 1,
            checksum: createHash('sha256').update(file.id).digest('hex'),
          },
          create: {
            ...file,
            owner_id: publisherUser.id,
            file_size: 1,
            checksum: createHash('sha256').update(file.id).digest('hex'),
          },
        });
      }

      await test('Negative: Login dengan password salah ditolak (401)', async () => {
        const { status, json } = await loginAs('admin@lpmq.kemenag.go.id', 'passwordSalahTotal');
        assert.strictEqual(status, 401);
        assert.strictEqual(json.success, false);
      });

      console.log('\n--- Kategori D: Proteksi Endpoint Diagnostik (Isolasi Data) ---');
      await test('Negative: Penerbit dilarang mengakses /system/tables (403 Forbidden)', async () => {
        const res = await fetch(`${BASE_URL}/system/tables`, {
          headers: { Authorization: `Bearer ${publisherToken}` },
        });
        assert.strictEqual(res.status, 403, 'Penerbit tidak boleh melihat /tables');
      });

      await test('Negative: Penerbit dilarang mengakses /system/diagnostics/:module (403 Forbidden)', async () => {
        const res = await fetch(`${BASE_URL}/system/diagnostics/REG-02`, {
          headers: { Authorization: `Bearer ${publisherToken}` },
        });
        assert.strictEqual(res.status, 403, 'Penerbit tidak boleh melihat sampel pengajuan penerbit lain');
      });

      await test('SUPERADMIN diizinkan mengakses /system/diagnostics/MST-01', async () => {
        const res = await fetch(`${BASE_URL}/system/diagnostics/MST-01`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.strictEqual(res.status, 200);
        const json = await res.json();
        assert.strictEqual(json.success, true);
        assert.strictEqual(json.module_code, 'MST-01');
      });

      console.log('\n--- Kategori E: Validasi Bisnis Pembuatan Draf Pengajuan ---');
      let validRegId = '';
      // Pilih layanan cetak secara eksplisit: urutan alfabet menaruh "Audio/Visual" di depan, yang wajib tautan HTTPS saat submit.
      const selectedService = serviceTypesList.find((s) => s.service_kind === 'CETAK') || serviceTypesList[0];

      await test('Penerbit membuat draf pengajuan baru (NEW) yang valid', async () => {
        const res = await fetch(`${BASE_URL}/registrations`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${publisherToken}`,
          },
          body: JSON.stringify({
            service_type_id: selectedService.id,
            title: 'Mushaf Al-Qur\'an Standar Indonesia Uji Coba Sprint 0',
            mushaf_details: {
              penanggung_jawab_produk: 'Penanggung Jawab Uji Coba',
              jenis_mushaf: 'Mushaf Standar Usmani',
              sizes: [{ ukuran: 'Standar A4 (21,0 x 29,7 cm)', oplah: 1000 }],
              surat_permohonan_file_id: 'mock-file-permohonan',
              cover_file_id: 'mock-file-cover',
              contoh_halaman_file_id: 'mock-file-contoh',
            },
            registration_type: 'NEW',
          }),
        });
        assert.strictEqual(res.status, 201);
        const json = await res.json();
        assert.strictEqual(json.success, true);
        assert.ok(json.data.id);
        assert.strictEqual(json.data.registration_no, null, 'draf belum bernomor; nomor terbit saat dikirim');
        assert.strictEqual(json.data.status, 'DRAFT');
        validRegId = json.data.id;
      });

      await test('Negative: Tipe NEW dilarang menyertakan previous_registration_id (400)', async () => {
        const res = await fetch(`${BASE_URL}/registrations`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${publisherToken}`,
          },
          body: JSON.stringify({
            service_type_id: selectedService.id,
            title: 'Mushaf Cacat Validasi',
            mushaf_details: { penanggung_jawab_produk: 'Penanggung Jawab Uji Coba' },
            registration_type: 'NEW',
            previous_registration_id: 'a0000000-0000-4000-8000-000000000001',
          }),
        });
        assert.strictEqual(res.status, 400);
      });

      await test('Negative: Tipe EXTENSION tanpa previous_registration_id ditolak (400)', async () => {
        const res = await fetch(`${BASE_URL}/registrations`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${publisherToken}`,
          },
          body: JSON.stringify({
            service_type_id: selectedService.id,
            title: 'Mushaf Perpanjangan Tanpa Rujukan',
            mushaf_details: { penanggung_jawab_produk: 'Penanggung Jawab Uji Coba' },
            registration_type: 'EXTENSION',
          }),
        });
        assert.strictEqual(res.status, 400);
      });

      await test('Draf perpanjangan: ganti nomor lama atau kategori tidak membawa rujukan yang lama', async () => {
        const { publisher_id: publisherId } = await prisma.registration.findUnique({ where: { id: validRegId } });
        const [lamaA, lamaB] = await Promise.all(['A', 'B'].map((kode) => prisma.registration.create({ data: {
          registration_no: `TEST-LAMA-${kode}-${Date.now()}`, publisher_id: publisherId, service_type_id: selectedService.id,
          title: `Mushaf Lama ${kode}`, status: 'COMPLETED',
        } })));
        const simpan = async (draftId, type, nomor) => {
          const res = await fetch(`${BASE_URL}/registrations${draftId ? `/${draftId}/draft` : ''}`, {
            method: draftId ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${publisherToken}` },
            body: JSON.stringify({
              service_type_id: selectedService.id, title: 'Mushaf Draf Perpanjangan', registration_type: type, registration_category: type,
              mushaf_details: { penanggung_jawab_produk: 'Penanggung Jawab Uji Coba', ...(nomor ? { nomor_pendaftaran_lama: nomor } : {}) },
            }),
          });
          const json = await res.json();
          assert.ok(res.ok, JSON.stringify(json));
          return prisma.registration.findUnique({ where: { id: json.data.id } });
        };
        const draf = await simpan(null, 'EXTENSION', lamaA.registration_no);
        assert.strictEqual(draf.previous_registration_id, lamaA.id);
        assert.strictEqual((await simpan(draf.id, 'EXTENSION', lamaA.registration_no)).previous_registration_id, lamaA.id);
        assert.strictEqual((await simpan(draf.id, 'EXTENSION', lamaB.registration_no)).previous_registration_id, lamaB.id);
        assert.strictEqual((await simpan(draf.id, 'NEW')).previous_registration_id, null);
      });

      await test('Negative: Pembuatan draf dengan addon ID tidak valid ditolak (400)', async () => {
        const res = await fetch(`${BASE_URL}/registrations`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${publisherToken}`,
          },
          body: JSON.stringify({
            service_type_id: selectedService.id,
            title: 'Mushaf Addon Fiktif',
            mushaf_details: { penanggung_jawab_produk: 'Penanggung Jawab Uji Coba' },
            registration_type: 'NEW',
            addons: ['00000000-0000-4000-8000-000000000099'],
          }),
        });
        assert.strictEqual(res.status, 400);
      });

      console.log('\n--- Kategori F: Akses Lintas Penerbit (Tenant Isolation) ---');
      // Buat user penerbit kedua untuk uji isolasi
      const mockPublisherB = await prisma.publisher.upsert({
        where: { id: 'pub-test-tenant-b' },
        update: {},
        create: {
          id: 'pub-test-tenant-b',
          legal_name: 'PT Percetakan Antar Pulau (Tenant B)',
          entity_type: 'PT',
          verification_status: 'VERIFIED',
        },
      });

      const mockUserBPassword = await bcrypt.hash('password123', 10);
      const mockUserB = await prisma.user.upsert({
        where: { email: 'penerbit.b@tenanttest.com' },
        update: {},
        create: {
          name: 'Penerbit B',
          email: 'penerbit.b@tenanttest.com',
          password_hash: mockUserBPassword,
          status: 'ACTIVE',
        },
      });

      const publisherRole = await prisma.role.findUnique({ where: { code: 'PENERBIT' } });
      await prisma.userRole.upsert({
        where: { user_id_role_id: { user_id: mockUserB.id, role_id: publisherRole.id } },
        update: {},
        create: { user_id: mockUserB.id, role_id: publisherRole.id },
      });

      await prisma.publisher.update({
        where: { id: mockPublisherB.id },
        data: { user_id: mockUserB.id },
      });

      const { token: publisherBToken } = await loginAs('penerbit.b@tenanttest.com');

      await test('Negative: Penerbit B dilarang melihat detail pengajuan milik Penerbit A (403)', async () => {
        const res = await fetch(`${BASE_URL}/registrations/${validRegId}`, {
          headers: { Authorization: `Bearer ${publisherBToken}` },
        });
        assert.strictEqual(res.status, 403);
      });

      await test('Negative: Penerbit B dilarang men-submit pengajuan milik Penerbit A (403)', async () => {
        const res = await fetch(`${BASE_URL}/registrations/${validRegId}/submit`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${publisherBToken}` },
        });
        assert.strictEqual(res.status, 403);
      });

      console.log('\n--- Kategori G: Workflow Submit & Snapshot Tarif/SLA ---');
      await test('Penerbit sah berhasil men-submit pengajuan (READY_FOR_VERIFICATION)', async () => {
        const res = await fetch(`${BASE_URL}/registrations/${validRegId}/submit`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${publisherToken}` },
        });
        assert.strictEqual(res.status, 200);
        const json = await res.json();
        assert.strictEqual(json.success, true);
        assert.strictEqual(json.data.status, 'READY_FOR_VERIFICATION');
        assert.ok(json.data.fee_sla_snapshot);
      });

      await test('Negative: Re-submit pengajuan yang sudah disubmit ditolak (400)', async () => {
        const res = await fetch(`${BASE_URL}/registrations/${validRegId}/submit`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${publisherToken}` },
        });
        assert.strictEqual(res.status, 400);
      });

      console.log('\n--- Kategori H: TRANSITION_POLICY & Otorisasi Transisi Status ---');
      await test('Negative: pengajuan tanpa assignment tidak dapat langsung diverifikasi', async () => {
        const res = await fetch(`${BASE_URL}/registrations/${validRegId}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${dokumentatorToken}`,
          },
          body: JSON.stringify({
            to_status: 'IN_VERIFICATION',
            notes: 'Mencoba verifikasi ilegal sebagai dokumentator',
          }),
        });
        assert.strictEqual(res.status, 409, 'Assignment Kepala LPMQ wajib mendahului pemeriksaan');
      });

      await test('Negative: Transisi status melompati tahap (READY_FOR_VERIFICATION -> STT_ISSUED) ditolak (409)', async () => {
        const res = await fetch(`${BASE_URL}/registrations/${validRegId}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            to_status: 'STT_ISSUED',
            notes: 'Mencoba loncat status',
          }),
        });
        assert.strictEqual(res.status, 409);
      });

      await test('Penerbit dapat mengirim laporan pencetakan setelah STT terbit (201)', async () => {
        const { status: originalStatus, foreign_metadata: originalMeta } = await prisma.registration.findUnique({ where: { id: validRegId }, select: { status: true, foreign_metadata: true } });
        await prisma.registration.update({ where: { id: validRegId }, data: { status: 'STT_ISSUED' } });
        try {
          const res = await fetch(`${BASE_URL}/registrations/${validRegId}/printing-reports`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${publisherToken}` },
            body: JSON.stringify({
              batch_no: 1, print_date: '2026-11-08', oplah_printed: 5, printer_name: 'PT Cetak',
              printer_location: 'Kudus', exemplar_sent: true, exemplar_courier: 'JNE', exemplar_tracking_no: 'JNE-1',
              exemplar_dispatch_date: '2026-11-09', notes: 'uji',
            }),
          });
          assert.strictEqual(res.status, 201, await res.text());
          const item = await prisma.documentationItem.findFirst({ where: { registration_id: validRegId, item_type: 'PHYSICAL_EXEMPLAR_RECEIVED' } });
          assert.strictEqual(item?.status, 'PENDING');
        } finally {
          await prisma.documentationItem.deleteMany({ where: { registration_id: validRegId, item_type: 'PHYSICAL_EXEMPLAR_RECEIVED' } });
          await prisma.registration.update({ where: { id: validRegId }, data: { status: originalStatus, foreign_metadata: originalMeta ?? Prisma.DbNull } });
        }
      });

      await test('Negative: VERIFIKATOR tidak dapat mengambil sendiri pengajuan yang belum ditugaskan', async () => {
        const res = await fetch(`${BASE_URL}/registrations/${validRegId}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${verifikatorToken}`,
          },
          body: JSON.stringify({
            to_status: 'IN_VERIFICATION',
            notes: 'Verifikasi dokumen naskah dimulai',
          }),
        });
        assert.strictEqual(res.status, 409);
      });

      // Fixture for legacy status-concurrency tests until the dedicated assignment/start APIs exist.
      const verifierForFixture = await prisma.user.findUnique({ where: { email: 'verifikator@lpmq.kemenag.go.id' } });
      await prisma.verificationAssignment.create({ data: { registration_id: validRegId, verifier_id: verifierForFixture.id, status: 'IN_PROGRESS' } });
      await prisma.registration.update({ where: { id: validRegId }, data: { status: 'IN_VERIFICATION' } });

      console.log('\n--- Kategori I: Eliminasi Race Condition Transisi Bersamaan ---');
      await test('Race Condition: Dua transisi paralel bersamaan terproteksi atomic lock (satu 200, satu 409)', async () => {
        // Kedua request berusaha memindahkan status yang sama (IN_VERIFICATION) secara simultan
        const req1 = fetch(`${BASE_URL}/registrations/${validRegId}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${verifikatorToken}`,
          },
          body: JSON.stringify({ from_status: 'IN_VERIFICATION', to_status: 'WAITING_VERIFICATION_APPROVAL', notes: 'Selesai verifikasi - A' }),
        });

        const req2 = fetch(`${BASE_URL}/registrations/${validRegId}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${verifikatorToken}`,
          },
          body: JSON.stringify({ from_status: 'IN_VERIFICATION', to_status: 'REVISION_REQUIRED', notes: 'Minta revisi - B' }),
        });

        const [res1, res2] = await Promise.all([req1, req2]);
        const statuses = [res1.status, res2.status].sort();

        // Harus ada 1 yang berhasil (200) dan 1 yang tertolak karena status sudah berubah (409 Conflict)
        assert.deepStrictEqual(statuses, [200, 409], 'Salah satu transisi harus 200 dan pasangannya harus 409');
      });

      await test('Setiap transisi status sah mencatat histori dan audit tepat sekali', async () => {
        const histories = await prisma.statusHistory.count({ where: { registration_id: validRegId, from_status: 'IN_VERIFICATION' } });
        const audits = await prisma.auditLog.count({ where: { subject_type: 'Registration', subject_id: validRegId, action: 'TRANSITION_REGISTRATION_STATUS' } });
        assert.equal(histories, 1);
        assert.equal(audits, 1);
      });

      console.log('\n--- Kategori J: Berkas Naskah & Verifikasi Publik QR ---');
      await test('Unggah berkas privat lalu tautkan naskah COVER', async () => {
        const draft = await fetch(`${BASE_URL}/registrations`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${publisherToken}` },
          body: JSON.stringify({ service_type_id: selectedService.id, title: 'Naskah Unggah Privat', mushaf_details: { penanggung_jawab_produk: 'Penanggung Jawab Uji Coba' } }),
        });
        assert.equal(draft.status, 201);
        validRegId = (await draft.json()).data.id;
        const upload = await fetch(`${BASE_URL}/uploads`, {
          method: 'POST', headers: { 'Content-Type': 'application/pdf', Authorization: `Bearer ${publisherToken}` },
          body: Buffer.from('%PDF-1.4\n%%EOF'),
        });
        assert.equal(upload.status, 201);
        const stored = (await upload.json()).data;
        const res = await fetch(`${BASE_URL}/registrations/${validRegId}/manuscripts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${publisherToken}`,
          },
          body: JSON.stringify({
            type: 'COVER',
            file_id: stored.id,
          }),
        });
        assert.strictEqual(res.status, 201);
      });

      await test('Ambil daftar berkas naskah pengajuan', async () => {
        const res = await fetch(`${BASE_URL}/registrations/${validRegId}/manuscripts`, {
          headers: { Authorization: `Bearer ${publisherToken}` },
        });
        assert.strictEqual(res.status, 200);
        const json = await res.json();
        assert.strictEqual(json.data.length, 1);
        assert.strictEqual(json.data[0].type, 'COVER');
      });

      await test('Negative: Verifikasi publik dengan token QR tidak valid menghasilkan 404', async () => {
        const res = await fetch(`${BASE_URL}/public/verify-document/token-qr-fiktif-99999`);
        assert.strictEqual(res.status, 404);
      });

      await runMasterTests({ test, prisma, base: BASE_URL, loginAs, adminToken, publisherToken });
      await runSurveyTests({ test, prisma, base: BASE_URL, loginAs, adminToken, publisherToken });
      await runSupervisionTests({ test, prisma, base: BASE_URL, loginAs, adminToken, publisherToken, publisherBToken, serviceId: selectedService.id });

      await runWorkflowTests({ test, prisma, base: BASE_URL, loginAs, publisherToken, publisherBToken, verifikatorToken, dokumentatorToken, adminToken, serviceId: selectedService.id });
      await runVerificationIntakeTests({ test, prisma, base: BASE_URL, loginAs, publisherToken, publisherBToken, verifikatorToken, adminToken, serviceId: selectedService.id });
      await runVerificationReviewTests({ test, prisma, base: BASE_URL, loginAs, publisherToken, publisherBToken, verifikatorToken, adminToken, serviceId: selectedService.id });
      await runVerificationApprovalPaymentTests({ test, prisma, base: BASE_URL, loginAs, publisherToken, publisherBToken, verifikatorToken, adminToken, serviceId: selectedService.id });
      await runVerificationDispatchTests({ test, prisma, base: BASE_URL, loginAs, publisherToken, verifikatorToken, adminToken, serviceId: selectedService.id });
      await runDistributorSlaTests({ test, prisma, base: BASE_URL, loginAs, publisherToken, verifikatorToken, adminToken, serviceId: selectedService.id });
      await runHandoverTests({ test, prisma, base: BASE_URL, loginAs, publisherToken, publisherBToken, verifikatorToken, adminToken, serviceId: selectedService.id });
      await runUserManagementTests({ test, prisma, base: BASE_URL, loginAs, adminToken, publisherToken });
      await runVerificationPerformanceRbacTests({ test, prisma, base: BASE_URL, loginAs, adminToken, publisherToken, publisherBToken, serviceId: selectedService.id });

      console.log('\n========================================');
      console.log(`Ringkasan Pengujian: Total ${totalTests} | Lolos: ${passedTests} | Gagal: ${failedTests}`);
      console.log('========================================');

      if (failedTests > 0) {
        console.error(`\n❌ TEST GAGAL: Ditemukan ${failedTests} assertion yang tidak memenuhi syarat!`);
        process.exitCode = 1;
      } else {
        console.log('\n✨ SEMUA TEST INTEGRATION, SECURITY & WORKFLOW BERHASIL 100%! ✨\n');
        process.exitCode = 0;
      }
    } catch (err) {
      console.error('Fatal test runner error:', err);
      process.exitCode = 1;
    } finally {
      await new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
      await prisma.$disconnect();
    }
  });
}

runTests();
