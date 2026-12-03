import { prisma } from '../config/database.js';
import { audit, fail } from './workflow-utils.js';

// Dipakai bila tabel kebijakan belum terisi sama sekali (mis. migrasi baru dijalankan).
export const DEFAULT_IDLE_MINUTES = 60;
export const ALLOWED_IDLE_MINUTES = [15, 30, 45, 60, 90, 120, 240, 480];

const select = { id: true, role: true, idle_minutes: true, updated_at: true, updated_by_id: true };

export async function listIdlePolicies() {
  const rows = await prisma.sessionIdlePolicy.findMany({ select, orderBy: [{ role: 'asc' }] });
  const global = rows.find((row) => row.role === null);
  return {
    default_minutes: global?.idle_minutes ?? DEFAULT_IDLE_MINUTES,
    roles: rows.filter((row) => row.role !== null),
    allowed_minutes: ALLOWED_IDLE_MINUTES,
  };
}

// Batas efektif satu pengguna: aturan peran paling ketat yang dimilikinya, jika tidak ada pakai nilai umum.
export async function resolveIdleMinutes(roleCodes = []) {
  // Gangguan tabel kebijakan tidak boleh memutus login seluruh aplikasi; jatuh ke batas bawaan.
  let rows = [];
  try {
    rows = await prisma.sessionIdlePolicy.findMany({
      where: { OR: [{ role: null }, { role: { in: roleCodes } }] },
      select: { role: true, idle_minutes: true },
    });
  } catch (error) {
    console.warn('Kebijakan batas sesi tidak terbaca, memakai batas bawaan:', error.message);
    return DEFAULT_IDLE_MINUTES;
  }
  const perRole = rows.filter((row) => row.role !== null).map((row) => row.idle_minutes);
  if (perRole.length) return Math.min(...perRole);
  return rows.find((row) => row.role === null)?.idle_minutes ?? DEFAULT_IDLE_MINUTES;
}

export async function setIdlePolicy({ role = null, idleMinutes, user, req }) {
  if (!ALLOWED_IDLE_MINUTES.includes(idleMinutes)) {
    fail(422, `Batas waktu diam harus salah satu dari ${ALLOWED_IDLE_MINUTES.join(', ')} menit.`);
  }
  const previous = await prisma.sessionIdlePolicy.findFirst({ where: { role }, select });
  return prisma.$transaction(async (tx) => {
    const saved = previous
      ? await tx.sessionIdlePolicy.update({
        where: { id: previous.id },
        data: { idle_minutes: idleMinutes, updated_by_id: user.id },
        select,
      })
      : await tx.sessionIdlePolicy.create({
        data: { role, idle_minutes: idleMinutes, updated_by_id: user.id },
        select,
      });
    await audit(tx, user, 'SESSION_IDLE_POLICY_UPDATED', 'SessionIdlePolicy', saved.id,
      { role: saved.role, idle_minutes: saved.idle_minutes }, req,
      previous ? { role: previous.role, idle_minutes: previous.idle_minutes } : null);
    return saved;
  });
}

export async function deleteIdlePolicy({ role, user, req }) {
  // Nilai umum selalu ada; hanya aturan per peran yang boleh dicabut.
  if (!role) fail(422, 'Batas waktu umum tidak dapat dihapus, ubah nilainya saja.');
  const existing = await prisma.sessionIdlePolicy.findFirst({ where: { role }, select });
  if (!existing) fail(404, 'Aturan peran tersebut tidak ditemukan.');
  await prisma.$transaction(async (tx) => {
    await tx.sessionIdlePolicy.delete({ where: { id: existing.id } });
    await audit(tx, user, 'SESSION_IDLE_POLICY_DELETED', 'SessionIdlePolicy', existing.id,
      { role: existing.role, idle_minutes: existing.idle_minutes }, req);
  });
}
