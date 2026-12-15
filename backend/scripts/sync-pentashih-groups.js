// Menyamakan 6 kelompok pentashih di DB dengan PDF pembagian kelompok CPNS 2025, tanpa menjalankan seed penuh.
//   node scripts/sync-pentashih-groups.js          -> hanya menampilkan rencana perubahan (aman)
//   node scripts/sync-pentashih-groups.js --apply  -> menerapkan
// Anggota yang tidak ada di daftar dinonaktifkan (bukan dihapus) agar riwayat penugasan tetap utuh.
// Tim lama "Tim Pentashihan Reguler 2026 (Legacy)" dihapus bila belum pernah dipakai penugasan, selain itu dinonaktifkan.
import 'dotenv/config';
import { prisma } from '../src/config/database.js';
import { PENTASHIH_GROUPS_2025, matchMember } from '../prisma/pentashih-groups-2025.js';

const APPLY = process.argv.includes('--apply');
const LEGACY_ID = 'team-pentashihan-2026-default';

async function main() {
  const pentashih = await prisma.user.findMany({
    where: { status: 'ACTIVE', roles: { some: { role: { code: 'PENTASHIH' } } } },
    select: { id: true, name: true },
  });

  // Semua nama harus cocok tepat satu akun sebelum ada yang ditulis.
  const problems = [];
  const plan = PENTASHIH_GROUPS_2025.map(group => ({
    ...group,
    users: group.members.map(name => {
      const result = matchMember(name, pentashih);
      if (!result.user) problems.push(`${group.name}: "${name}" ${result.ambiguous ? `ambigu (${result.ambiguous.join(' / ')})` : 'tidak ditemukan sebagai akun PENTASHIH aktif'}`);
      return result.user;
    }),
  }));
  if (problems.length) {
    console.error('Dibatalkan, perbaiki dulu akun berikut:\n- ' + problems.join('\n- '));
    process.exitCode = 1;
    return;
  }

  for (const group of plan) {
    const team = await prisma.distributionTeam.findUnique({
      where: { id: group.id },
      include: { members: { where: { status: 'ACTIVE' }, include: { user: { select: { name: true } } } } },
    });
    const wanted = new Set(group.users.map(u => u.id));
    const removed = (team?.members || []).filter(m => !wanted.has(m.user_id));
    const added = group.users.filter(u => !team?.members.some(m => m.user_id === u.id));
    console.log(`\n${group.name} (${group.id})${team ? '' : ' [baru]'}: ${group.users.length} anggota`);
    if (team && team.name !== group.name) console.log(`  ganti nama: ${team.name} -> ${group.name}`);
    if (team?.leader_user_id) console.log('  ketua dikosongkan (PJ bukan anggota)');
    removed.forEach(m => console.log(`  - keluar: ${m.user.name}`));
    added.forEach(u => console.log(`  + masuk : ${u.name}`));
    if (!APPLY) continue;

    await prisma.$transaction(async tx => {
      const data = { name: group.name, leader_user_id: null, status: 'ACTIVE' };
      await tx.distributionTeam.upsert({
        where: { id: group.id },
        update: data,
        create: { id: group.id, ...data, decree_no: 'SK-LPMQ/01/2025', year: 2025, active_from: new Date('2025-01-01') },
      });
      await tx.teamMember.updateMany({ where: { team_id: group.id, user_id: { notIn: [...wanted] } }, data: { status: 'INACTIVE' } });
      for (const user of group.users) {
        await tx.teamMember.upsert({
          where: { team_id_user_id: { team_id: group.id, user_id: user.id } },
          update: { status: 'ACTIVE', role_in_team: 'PENTASHIH' },
          create: { team_id: group.id, user_id: user.id, role_in_team: 'PENTASHIH' },
        });
      }
    });
  }

  const legacy = await prisma.distributionTeam.findUnique({ where: { id: LEGACY_ID }, include: { _count: { select: { assignments: true } } } });
  if (legacy) {
    const used = legacy._count.assignments > 0;
    console.log(`\n${legacy.name}: ${used ? `dinonaktifkan (dipakai ${legacy._count.assignments} penugasan)` : 'dihapus (tanpa penugasan)'}`);
    if (APPLY) {
      if (used) await prisma.distributionTeam.update({ where: { id: LEGACY_ID }, data: { status: 'INACTIVE' } });
      else await prisma.distributionTeam.delete({ where: { id: LEGACY_ID } });
    }
  }

  console.log(APPLY ? '\nSelesai diterapkan.' : '\nMode pratinjau. Jalankan dengan --apply untuk menerapkan.');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
