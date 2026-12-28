// Uji beban login, unggah berkas, dan pembuatan PDF pada database sekali pakai. Database aplikasi tidak disentuh.
import 'dotenv/config';
import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PDFDocument } from 'pdf-lib';

const DATABASE = 'lpmq_beban_test'; // nama tetap agar hak akses di server cukup diberikan untuk satu database ini
const PORT = Number(process.env.LOAD_TEST_PORT || 5099);
const LEVELS = [10, 25, 50, 100];
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const PASSWORD = 'password123';
const PUBLISHER = 'penerbit@mushafnusantara.com';
const EMAILS = [PUBLISHER, 'admin@lpmq.kemenag.go.id', 'verifikator@lpmq.kemenag.go.id', 'distributor@lpmq.kemenag.go.id', 'kepala@lpmq.kemenag.go.id'];

const target = new URL(process.env.DATABASE_URL);
target.pathname = `/${DATABASE}`;
const env = {
  ...process.env, DATABASE_URL: target.toString(), PORT: String(PORT), NODE_ENV: 'test', // 'test' mematikan pembatas permintaan
  MAIL_DRIVER: 'internal', WHATSAPP_DRIVER: 'mock', SEED_DEFAULT_PASSWORD: PASSWORD,
};
const run = (args) => new Promise((resolve, reject) => {
  let output = '';
  const child = spawn(process.execPath, args, { env, windowsHide: true });
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(output.slice(-1500)))));
});
const login = (email) => fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });

const measure = async (name, request) => {
  for (const users of LEVELS) {
    const started = performance.now();
    const results = await Promise.all(Array.from({ length: users }, async (_, index) => {
      const begin = performance.now();
      try {
        const response = await request(index);
        const body = Buffer.from(await response.arrayBuffer());
        return { ok: response.ok, ms: performance.now() - begin, note: response.ok ? '' : `${response.status} ${body.toString().slice(0, 120)}` };
      } catch (error) {
        return { ok: false, ms: performance.now() - begin, note: error.message };
      }
    }));
    const ms = results.map((item) => item.ms).sort((a, b) => a - b);
    const at = (q) => Math.round(ms[Math.floor((ms.length - 1) * q)]);
    const failed = results.filter((item) => !item.ok);
    console.log(`${name}, ${users} bersamaan: gagal ${failed.length}, median ${at(0.5)} ms, 95% di bawah ${at(0.95)} ms, terlama ${at(1)} ms, ${(users / ((performance.now() - started) / 1000)).toFixed(1)} per detik${failed[0] ? `, contoh galat: ${failed[0].note}` : ''}`);
  }
};

const admin = new PrismaClient();
let created = false;
let server;
try {
  await admin.$executeRawUnsafe(`CREATE DATABASE \`${DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  created = true;
  console.log('Menyiapkan database sekali pakai...');
  await run(['node_modules/prisma/build/index.js', 'migrate', 'deploy']);
  await run(['prisma/seed.js']);

  const db = new PrismaClient({ datasources: { db: { url: target.toString() } } });
  const publisher = await db.publisher.findFirstOrThrow({ where: { user: { email: PUBLISHER } } });
  const service = await db.serviceType.findFirstOrThrow();
  const registration = await db.registration.create({ data: { title: 'Mushaf Uji Beban', registration_no: 'REG-UJI-BEBAN', publisher_id: publisher.id, service_type_id: service.id, status: 'READY_FOR_VERIFICATION' } });
  await db.$disconnect();

  server = spawn(process.execPath, ['src/server.js'], { env, stdio: 'ignore', windowsHide: true });
  for (let attempt = 0; ; attempt += 1) {
    if (await fetch(`${BASE}/health`).then((res) => res.ok, () => false)) break;
    if (attempt > 60) throw new Error('Server uji tidak menyala.');
    await new Promise((resolve) => { setTimeout(resolve, 500); });
  }

  const pdf = await PDFDocument.create();
  pdf.addPage();
  await pdf.attach(new Uint8Array(1024 * 1024).map(() => Math.random() * 256), 'isi.bin'); // berkas sekitar 1 MB
  const file = Buffer.from(await pdf.save());
  const { data: { token } } = await (await login(PUBLISHER)).json();
  const auth = { Authorization: `Bearer ${token}` };

  console.log(`Mesin: ${os.cpus().length} inti, ${Math.round(os.totalmem() / 1024 ** 3)} GB. Berkas unggahan: ${(file.length / 1024 ** 2).toFixed(1)} MB.`);
  await measure('Login', (index) => login(EMAILS[index % EMAILS.length]));
  await measure('Unggah', () => fetch(`${BASE}/uploads`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/pdf', 'X-File-Name': 'uji-beban.pdf' }, body: file }));
  await measure('Buat PDF', () => fetch(`${BASE}/registrations/${registration.id}/receipt-pdf`, { headers: auth }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (server && server.exitCode === null) {
    const closed = new Promise((resolve) => { server.once('close', resolve); });
    server.kill();
    await closed;
  }
  if (created) {
    // Layanan unggah selalu menulis ke storage/private, jadi hapus persis berkas yang tercatat di database uji.
    const db = new PrismaClient({ datasources: { db: { url: target.toString() } } });
    const files = await db.storedFile.findMany({ select: { id: true } }).catch(() => []);
    await db.$disconnect();
    for (const { id } of files) await rm(path.resolve('storage/private', id), { force: true });
    await admin.$executeRawUnsafe(`DROP DATABASE \`${DATABASE}\``);
    console.log(`Database dan ${files.length} berkas uji sudah dihapus. Data aplikasi tidak berubah.`);
  }
  await admin.$disconnect();
}
