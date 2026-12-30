// Membuat akun Pentashih dari CSV hasil Google Form (File > Download > CSV). Boleh dijalankan berulang: akun yang sudah ada dilewati.
//   node scripts/import-petugas.js --berkas=BERKAS.csv            -> pratinjau
//   node scripts/import-petugas.js --berkas=BERKAS.csv --execute  -> membuat akun
// Password diacak dan tidak ditampilkan; petugas membuat password sendiri lewat "Lupa kata sandi". Peran lain ditambahkan lewat aplikasi.
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import ExcelJS from 'exceljs';
import { prisma } from '../src/config/database.js';
import { createUser } from '../src/services/user-management.service.js';
import { createUserSchema } from '../src/validators/user.validator.js';

const file = process.argv.find((item) => item.startsWith('--berkas='))?.slice('--berkas='.length);
const execute = process.argv.includes('--execute');

try {
  if (!file) throw new Error('Isi --berkas=BERKAS.csv.');
  // map: tanpa ini ExcelJS mengubah NIP 18 angka menjadi bilangan dan tiga angka terakhirnya hilang.
  const sheet = await new ExcelJS.Workbook().csv.readFile(file, { map: (value) => value });
  const [header, ...lines] = sheet.getSheetValues().slice(1).map((row) => Array.from(row || [], (cell) => String(cell ?? '').replace(/’/g, "'").replace(/\s+/g, ' ').trim()));
  const column = (pattern) => {
    const index = header.findIndex((title) => pattern.test(title));
    if (index < 0) throw new Error(`Kolom ${pattern.source} tidak ada di berkas.`);
    return index;
  };
  const [name, nip, email, whatsapp] = [/^nama/i, /^nip/i, /^email/i, /whatsapp/i].map(column);
  const people = new Map();
  // Orang yang mengisi formulir dua kali: jawaban terakhir yang dipakai.
  for (const row of lines) if (row[name]) people.set(row[nip]?.replace(/\D/g, '') || row[name], row);

  const admin = await prisma.user.findFirst({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'SUPERADMIN' } } } }, orderBy: { created_at: 'asc' } });
  if (!admin) throw new Error('Tidak ada Super Admin aktif.');
  const total = { baru: 0, ada: 0, ditolak: 0 };
  for (const [key, row] of people) {
    const phone = (row[whatsapp] || '').replace(/[^\d+]/g, '').replace(/^(0|62)/, '+62').replace(/^8/, '+628');
    const checked = createUserSchema.body.safeParse({ name: row[name], nip: key, email: row[email].toLowerCase(), whatsapp_number: phone || null, password: `Aa1!${randomBytes(24).toString('base64url')}`, roles: ['PENTASHIH'] });
    const problem = !/^\d{18}$/.test(key) || key.endsWith('000') ? 'NIP harus 18 angka dan tidak dibulatkan (akhiran 000)' : checked.error?.issues.map((issue) => issue.message).join(' ');
    if (problem) { total.ditolak += 1; console.log(`DITOLAK: ${row[name]}: ${problem}`); continue; }
    const same = await prisma.user.findFirst({ where: { nip: key } });
    if (same) { total.ada += 1; console.log(`SUDAH ADA: ${row[name]}`); continue; }
    if (await prisma.user.findUnique({ where: { email: checked.data.email } })) { total.ditolak += 1; console.log(`DITOLAK: ${row[name]}: email sudah dipakai akun lain`); continue; }
    if (execute) await createUser(checked.data, { id: admin.id, roles: ['SUPERADMIN'] });
    total.baru += 1;
    console.log(`${execute ? 'DIBUAT' : 'AKAN DIBUAT'}: ${row[name]}`);
  }
  console.log(`\n${execute ? 'SELESAI' : 'INI BARU PRATINJAU, belum ada yang ditulis'}. Akun baru: ${total.baru}, sudah ada: ${total.ada}, ditolak: ${total.ditolak}.`);
} catch (error) {
  console.error(`DIBATALKAN: ${error.message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
