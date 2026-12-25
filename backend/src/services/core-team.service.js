import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { audit, fail, requireRole } from './workflow-utils.js';
import { roleLabel } from '../utils/user-messages.js';

const rotationId = 1;
const positions = [
  ['verifier_id', 'VERIFIKATOR'],
  ['distributor_id', 'DISTRIBUTOR'],
  ['documenter_id', 'DOKUMENTATOR'],
];

const nextTeamNumber = async (tx, version, currentTeamNumber) => {
  const next = await tx.coreTeamRoster.findFirst({
    where: { version, team_number: { gt: currentTeamNumber } },
    orderBy: { team_number: 'asc' },
    select: { team_number: true },
  });
  if (next) return next.team_number;
  const first = await tx.coreTeamRoster.findFirst({
    where: { version }, orderBy: { team_number: 'asc' }, select: { team_number: true },
  });
  return first?.team_number || 1;
};

// Tahun tim inti yang sedang dipakai rotasi (mis. 2026); null bila versi aktif belum punya roster.
const activeYearOf = async (db, rotation) => (await db.coreTeamRoster.findFirst({
  where: { version: rotation.active_version }, select: { year: true },
}))?.year ?? null;
// Nomor tim pada alokasi terakhir dari roster tahun itu (semua versinya), dari jejak audit ALLOCATE_CORE_TEAM.
const lastAllocatedTeamOf = async (db, year) => {
  const versions = (await db.coreTeamRoster.findMany({ where: { year }, distinct: ['version'], select: { version: true } }))
    .map(row => row.version);
  if (!versions.length) return null;
  const [row] = await db.$queryRaw`
    SELECT after_json->>'$.core_team_number' AS team_number FROM audit_logs
    WHERE action = 'ALLOCATE_CORE_TEAM' AND CAST(after_json->>'$.core_team_version' AS UNSIGNED) IN (${Prisma.join(versions)})
    ORDER BY created_at DESC LIMIT 1`;
  return row?.team_number ? Number(row.team_number) : null;
};
const latestVersionOf = async (db, year) => (await db.coreTeamRoster.aggregate({ where: { year }, _max: { version: true } }))._max.version;

export async function lockRotation(tx) {
  await tx.$queryRaw`SELECT id FROM core_team_rotations WHERE id = ${rotationId} FOR UPDATE`;
  const rotation = await tx.coreTeamRotation.findUnique({ where: { id: rotationId } });
  if (!rotation) fail(409, 'Konfigurasi rotasi tim inti belum tersedia. Jalankan migrasi database.');
  return rotation;
}

// Naskah lama tanpa tim yang ditugaskan memakai satu giliran: pointer maju +1 (urut), tidak ke tim yang dipilih.
export async function consumeRotationTurn(tx) {
  const rotation = await lockRotation(tx);
  if (!rotation.enabled) return;
  await tx.coreTeamRotation.update({
    where: { id: rotationId },
    data: { next_team_number: await nextTeamNumber(tx, rotation.active_version, rotation.next_team_number) },
  });
}

export async function allocateCoreTeam(tx, registrationId, user, req) {
  // Caller holds the registration row lock first. The same order is used by all submit requests.
  const rotation = await lockRotation(tx);
  // Tim inti dinonaktifkan: pengajuan tetap diterima, verifikator dipilih Admin saat penugasan.
  if (!rotation.enabled) {
    await audit(tx, user, 'ALLOCATE_CORE_TEAM_SKIPPED', 'Registration', registrationId, {
      reason: 'Tim inti sedang dinonaktifkan.', next_team_number: rotation.next_team_number,
    }, req);
    return null;
  }
  let roster = await tx.coreTeamRoster.findUnique({
    where: { version_team_number: { version: rotation.active_version, team_number: rotation.next_team_number } },
  });

  // Jika tidak ditemukan pada versi aktif saat ini, cek versi terbaru pada tahun yang sama
  // (tim inti tahun lain, mis. draf 2027, tidak boleh ikut aktif dengan sendirinya).
  if (!roster) {
    const activeYear = await activeYearOf(tx, rotation);
    const latestRoster = await tx.coreTeamRoster.findFirst({
      where: activeYear === null ? {} : { year: activeYear },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    if (latestRoster) {
      roster = await tx.coreTeamRoster.findUnique({
        where: { version_team_number: { version: latestRoster.version, team_number: rotation.next_team_number } },
      });
      if (roster) {
        await tx.coreTeamRotation.update({
          where: { id: rotationId },
          data: { active_version: latestRoster.version },
        });
      }
    }
  }

  // Jika tabel core_team_rosters masih kosong, bentuk roster awal sesuai jumlah petugas aktif.
  if (!roster) {
    const count = await tx.coreTeamRoster.count();
    if (count === 0) {
      const [verifiers, distributors, documenters] = await Promise.all([
        tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'VERIFIKATOR' } } } }, select: { id: true }, orderBy: { created_at: 'asc' } }),
        tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'DISTRIBUTOR' } } } }, select: { id: true }, orderBy: { created_at: 'asc' } }),
        tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'DOKUMENTATOR' } } } }, select: { id: true }, orderBy: { created_at: 'asc' } }),
      ]);
      const teamCount = Math.min(verifiers.length, distributors.length, documenters.length);
      if (teamCount > 0) {
        const v = rotation.active_version || 1;
        const autoTeams = Array.from({ length: teamCount }, (_, index) => ({
          version: v,
          year: new Date().getFullYear(),
          team_number: index + 1,
          verifier_id: verifiers[index % verifiers.length].id,
          distributor_id: distributors[index % distributors.length].id,
          documenter_id: documenters[index % documenters.length].id,
        }));
        await tx.coreTeamRoster.createMany({ data: autoTeams });
        roster = await tx.coreTeamRoster.findUnique({
          where: { version_team_number: { version: v, team_number: rotation.next_team_number } },
        });
      }
    }
  }

  // Tim pada giliran tetap dipakai. Posisi yang akunnya nonaktif (mis. cuti) diisi petugas posisi yang sama
  // dari tim berikutnya (distributor tim 1 cuti -> distributor tim 2).
  let snapshot = null;
  if (roster) {
    const rosterRows = await tx.coreTeamRoster.findMany({
      where: { version: roster.version }, orderBy: { team_number: 'asc' },
    });
    const pointerIndex = rosterRows.findIndex(item => item.team_number >= rotation.next_team_number);
    snapshot = await fillInactivePositions(tx, rosterRows, pointerIndex < 0 ? 0 : pointerIndex);
  }

  // Ada posisi yang tidak punya satu pun petugas aktif di seluruh roster: pengajuan tetap diterima (penerbit tidak
  // dihalangi), tetapi belum melekat ke tim. Helper Admin memilih verifikator saat penugasan.
  if (!snapshot) {
    await audit(tx, user, 'ALLOCATE_CORE_TEAM_SKIPPED', 'Registration', registrationId, {
      reason: roster ? 'Ada posisi tim inti tanpa petugas aktif di seluruh roster.' : 'Roster tim inti belum dikonfigurasi.',
      next_team_number: rotation.next_team_number,
    }, req);
    return null;
  }

  await tx.registration.update({ where: { id: registrationId }, data: snapshot });
  await tx.coreTeamRotation.update({
    where: { id: rotationId },
    data: { next_team_number: await nextTeamNumber(tx, snapshot.core_team_version, snapshot.core_team_number) },
  });
  await audit(tx, user, 'ALLOCATE_CORE_TEAM', 'Registration', registrationId, snapshot, req);
  return snapshot;
}

const toSnapshot = roster => ({
  core_team_number: roster.team_number,
  core_team_version: roster.version,
  core_verifier_id: roster.verifier_id,
  core_distributor_id: roster.distributor_id,
  core_documenter_id: roster.documenter_id,
});

// Snapshot tim rosterRows[startIndex]. Tiap posisi yang akunnya nonaktif diisi petugas posisi yang sama dari
// tim berikutnya (berputar), tim pertama yang akunnya aktif. null bila suatu posisi tak punya petugas aktif sama sekali.
async function fillInactivePositions(tx, rosterRows, startIndex) {
  const ids = rosterRows.flatMap(row => positions.map(([key]) => row[key]));
  const active = new Set((await tx.user.findMany({
    where: { id: { in: ids }, status: 'ACTIVE' }, select: { id: true },
  })).map(account => account.id));
  const team = { ...rosterRows[startIndex] };
  for (const [key] of positions) {
    let substitute = null;
    for (let offset = 0; offset < rosterRows.length && !substitute; offset += 1) {
      const candidate = rosterRows[(startIndex + offset) % rosterRows.length][key];
      if (active.has(candidate)) substitute = candidate;
    }
    if (!substitute) return null;
    team[key] = substitute;
  }
  return toSnapshot(team);
}

// Tim milik seorang verifikator pada roster aktif: admin memilih verifikator = memilih timnya, sehingga distributor
// dan dokumentator ikut tim itu (posisi yang nonaktif diisi tim berikutnya). null bila verifikator tak ada di roster.
export async function teamSnapshotForVerifier(tx, verifierId) {
  const rotation = await lockRotation(tx);
  const rosterRows = await tx.coreTeamRoster.findMany({
    where: { version: rotation.active_version }, orderBy: { team_number: 'asc' },
  });
  const index = rosterRows.findIndex(row => row.verifier_id === verifierId);
  if (index < 0) return null;
  const snapshot = await fillInactivePositions(tx, rosterRows, index);
  if (!snapshot || snapshot.core_verifier_id !== verifierId) {
    fail(409, `Verifikator tim ${rosterRows[index].team_number} tidak aktif atau tim inti belum lengkap. Perbarui roster tim inti.`);
  }
  return snapshot;
}

export async function suggestNextCoreTeam(db = prisma) {
  const rotation = await db.coreTeamRotation.findUnique({ where: { id: rotationId } });
  if (!rotation?.enabled) return null;
  const rosters = await db.coreTeamRoster.findMany({
    where: { version: rotation.active_version },
    orderBy: { team_number: 'asc' },
  });
  if (!rosters.length) return null;
  const start = rosters.findIndex(roster => roster.team_number >= rotation.next_team_number);
  return fillInactivePositions(db, rosters, Math.max(start, 0));
}

export async function getCoreTeamConfig(user, year) {
  requireRole(user, ['SUPERADMIN', 'ADMIN_INTERNAL']);
  const rotation = await prisma.coreTeamRotation.findUnique({ where: { id: rotationId } });
  if (!rotation) fail(409, 'Konfigurasi rotasi belum tersedia. Jalankan migrasi database.');
  const activeYear = await activeYearOf(prisma, rotation);
  const grouped = await prisma.coreTeamRoster.groupBy({ by: ['year'], _max: { version: true }, orderBy: { year: 'asc' } });
  const periods = await Promise.all(grouped.map(async ({ year: periodYear, _max }) => {
    const version = periodYear === activeYear ? rotation.active_version : _max.version;
    return {
      year: periodYear, version,
      team_count: await prisma.coreTeamRoster.count({ where: { version } }),
      is_active: rotation.enabled && periodYear === activeYear,
    };
  }));
  const selected = periods.find(period => period.year === year)
    || periods.find(period => period.year === activeYear) || periods.at(-1) || null;
  const rosters = await prisma.coreTeamRoster.findMany({
    where: { version: selected?.version ?? rotation.active_version },
    include: {
      verifier: { select: { id: true, name: true, email: true, status: true } },
      distributor: { select: { id: true, name: true, email: true, status: true } },
      documenter: { select: { id: true, name: true, email: true, status: true } },
    },
    orderBy: { team_number: 'asc' },
  });
  return {
    ...rotation, rosters, periods,
    active_year: activeYear,
    selected_year: selected?.year ?? null,
    pending_assignment: await pendingVerifierAssignment(),
    pointer_history: await pointerHistory(),
  };
}

// Jejak perpindahan giliran dari audit, agar loncatan pointer (mis. 9 -> 2) dapat ditelusuri.
const POINTER_ACTIONS = ['ALLOCATE_CORE_TEAM', 'SET_NEXT_CORE_TEAM', 'CONFIGURE_CORE_TEAMS', 'ACTIVATE_CORE_TEAM_PERIOD'];
export async function pointerHistory(take = 10, db = prisma) {
  const logs = await db.auditLog.findMany({
    where: { action: { in: POINTER_ACTIONS } },
    orderBy: { created_at: 'desc' },
    take,
    select: { id: true, action: true, subject_id: true, after_json: true, before_json: true, created_at: true, actor: { select: { name: true } } },
  });
  const regIds = logs.filter(log => log.action === 'ALLOCATE_CORE_TEAM').map(log => log.subject_id);
  const regNo = new Map((await db.registration.findMany({ where: { id: { in: regIds } }, select: { id: true, registration_no: true } }))
    .map(reg => [reg.id, reg.registration_no]));
  return logs.map(log => ({
    id: log.id,
    action: log.action,
    at: log.created_at,
    actor_name: log.actor?.name || null,
    registration_no: regNo.get(log.subject_id) || null,
    team_number: log.after_json?.core_team_number ?? null,
    from_team_number: log.before_json?.next_team_number ?? null,
    next_team_number: log.after_json?.next_team_number ?? null,
    reason: log.after_json?.reason || null,
  }));
}

// Naskah yang master fisiknya sudah diterima dan tinggal dipilihkan verifikator, urut tanggal diterima.
// Naskah yang sudah punya tim memakai timnya; yang belum diberi perkiraan tim sesuai giliran berikutnya.
export async function pendingVerifierAssignment(take = 10, db = prisma) {
  const regs = await db.registration.findMany({
    where: {
      status: 'READY_FOR_VERIFICATION',
      physical_master_intake: { is: { status: 'RECEIVED' } },
      verification_assignments: { none: { status: { not: 'REVOKED' } } },
    },
    orderBy: { physical_master_intake: { received_at: 'asc' } },
    take,
    select: { registration_no: true, title: true, core_team_number: true, core_team_version: true, core_verifier_id: true, physical_master_intake: { select: { received_at: true } } },
  });
  // Tim melekat ke versi roster saat naskah dikirim; tahunnya ditampilkan agar tidak tertukar dengan tim inti yang sedang aktif.
  const years = new Map((await db.coreTeamRoster.findMany({
    where: { version: { in: [...new Set(regs.map(r => r.core_team_version).filter(Boolean))] } },
    distinct: ['version'], select: { version: true, year: true },
  })).map(r => [r.version, r.year]));
  const names = new Map((await db.user.findMany({
    where: { id: { in: regs.map(r => r.core_verifier_id).filter(Boolean) } }, select: { id: true, name: true },
  })).map(u => [u.id, u.name]));
  // Naskah tanpa tim mendapat tim saat ditugaskan; perkiraannya mengikuti giliran berurutan sesuai antrean.
  const predicted = await predictTeams(db, regs.filter(r => !r.core_team_number).length);
  for (const team of predicted) {
    if (team?.core_verifier_id && !names.has(team.core_verifier_id)) {
      const account = await db.user.findUnique({ where: { id: team.core_verifier_id }, select: { name: true } });
      names.set(team.core_verifier_id, account?.name || null);
    }
  }
  const activeYear = predicted.length ? await activeYearOf(db, await db.coreTeamRotation.findUnique({ where: { id: rotationId } })) : null;
  let next = 0;
  return regs.map(r => {
    const team = r.core_team_number ? r : (predicted[next++] || {});
    return {
      registration_no: r.registration_no, title: r.title, team_number: team.core_team_number ?? null,
      team_version: team.core_team_version ?? null,
      team_year: r.core_team_number ? years.get(r.core_team_version) ?? null : (team.core_team_number ? activeYear : null),
      verifier_name: names.get(team.core_verifier_id) || null, received_at: r.physical_master_intake?.received_at || null,
    };
  });
}

// Perkiraan tim untuk `count` penugasan berikutnya, urut dari giliran saat ini (berputar setelah tim terakhir).
async function predictTeams(db, count) {
  if (!count) return [];
  const rotation = await db.coreTeamRotation.findUnique({ where: { id: rotationId } });
  if (!rotation?.enabled) return [];
  const rosters = await db.coreTeamRoster.findMany({ where: { version: rotation.active_version }, orderBy: { team_number: 'asc' } });
  if (!rosters.length) return [];
  const start = Math.max(rosters.findIndex(roster => roster.team_number >= rotation.next_team_number), 0);
  const teams = [];
  for (let k = 0; k < count; k++) teams.push(await fillInactivePositions(db, rosters, (start + k) % rosters.length));
  return teams;
}

export async function listLegacyCoreTeamCases(user, { page = 1, limit = 50 } = {}) {
  requireRole(user, ['SUPERADMIN']);
  // Naskah baru memang belum punya tim sampai ditugaskan; yang dianggap lama hanya yang sudah ditugaskan tanpa tim.
  const where = { core_team_number: null, status: { not: 'DRAFT' }, verification_assignments: { some: {} } };
  const [total, registrations] = await Promise.all([prisma.registration.count({ where }), prisma.registration.findMany({
    where,
    select: {
      id: true, registration_no: true, status: true,
      verification_assignments: {
        orderBy: { assigned_at: 'desc' }, take: 1,
        select: { verifier_id: true, status: true },
      },
      physical_handovers: {
        orderBy: { created_at: 'desc' }, take: 1,
        select: { from_user_id: true, to_user_id: true, status: true },
      },
    },
    orderBy: { created_at: 'asc' },
    skip: (page - 1) * limit,
    take: limit,
  })]);
  return { total, page, limit, items: registrations.map(item => ({
    registrationId: item.id,
    registrationNo: item.registration_no,
    status: item.status,
    verifierId: item.verification_assignments[0]?.verifier_id || null,
    distributorId: item.physical_handovers[0]?.to_user_id || null,
    handoverStatus: item.physical_handovers[0]?.status || null,
    reviewRequired: true,
  })) };
}

export async function configureCoreTeams(teams, reason, user, req, year) {
  requireRole(user, ['SUPERADMIN']);
  const teamNumbers = teams.map(team => team.team_number).sort((a, b) => a - b);
  if (!teamNumbers.length || teamNumbers.length > 100 || teamNumbers.some((number, index) => number !== index + 1)) {
    fail(400, 'Nomor tim harus berurutan mulai dari 1 dan maksimal 100 tim.');
  }
  return prisma.$transaction(async tx => {
    const rotation = await lockRotation(tx);
    const ids = [...new Set(teams.flatMap(team => positions.map(([key]) => team[key])))];
    if (ids.length !== teams.length * positions.length) fail(400, 'Setiap posisi tim harus memakai akun yang berbeda.');
    // Akun nonaktif (mis. sedang cuti) tetap boleh berada di roster; tugas barunya diisi tim berikutnya.
    const accounts = await tx.user.findMany({
      where: { id: { in: ids }, status: { in: ['ACTIVE', 'INACTIVE'] } },
      include: { roles: { include: { role: true } } },
    });
    const byId = new Map(accounts.map(account => [account.id, account]));
    for (const team of teams) {
      const members = positions.map(([key, role]) => {
        const account = byId.get(team[key]);
        if (!account || !account.roles.some(item => item.role.code === role)) {
          fail(400, `Tim ${team.team_number}: akun ${roleLabel(role)} harus terdaftar dan memiliki peran yang sesuai.`);
        }
        return account.id;
      });
      if (new Set(members).size !== 3) fail(400, `Tim ${team.team_number} memiliki akun yang berulang.`);
    }
    const latest = await tx.coreTeamRoster.aggregate({ _max: { version: true } });
    const version = (latest._max.version || 0) + 1;
    const activeYear = await activeYearOf(tx, rotation);
    const targetYear = year ?? activeYear ?? new Date().getFullYear();
    await tx.coreTeamRoster.createMany({ data: teams.map(team => ({ ...team, version, year: targetYear })) });
    // Roster tahun lain (mis. menyiapkan Tim Inti 2027) disimpan tanpa mengubah rotasi yang sedang berjalan.
    if (activeYear !== null && targetYear !== activeYear) {
      await audit(tx, user, 'CONFIGURE_CORE_TEAMS', 'CoreTeamRotation', String(rotationId), { version, year: targetYear, reason, teams }, req);
      return { active_version: rotation.active_version, next_team_number: rotation.next_team_number, version, year: targetYear };
    }
    const nextExists = teams.some(team => team.team_number === rotation.next_team_number);
    const nextTeam = nextExists
      ? rotation.next_team_number
      : teams.find(team => team.team_number > rotation.next_team_number)?.team_number || teams[0].team_number;
    await tx.coreTeamRotation.update({ where: { id: rotationId }, data: { active_version: version, next_team_number: nextTeam } });
    await audit(tx, user, 'CONFIGURE_CORE_TEAMS', 'CoreTeamRotation', String(rotationId), { version, year: targetYear, reason, teams }, req, rotation);
    return { active_version: version, next_team_number: nextTeam };
  }, { isolationLevel: 'ReadCommitted' });
}

export async function setNextCoreTeam(teamNumber, reason, user, req) {
  requireRole(user, ['SUPERADMIN']);
  return prisma.$transaction(async tx => {
    const rotation = await lockRotation(tx);
    const requestedTeam = await tx.coreTeamRoster.findUnique({
      where: { version_team_number: { version: rotation.active_version, team_number: teamNumber } },
      select: { team_number: true },
    });
    if (!requestedTeam) fail(400, 'Nomor tim harus tersedia pada roster aktif.');
    const updated = await tx.coreTeamRotation.update({
      where: { id: rotationId }, data: { next_team_number: teamNumber },
    });
    await audit(tx, user, 'SET_NEXT_CORE_TEAM', 'CoreTeamRotation', String(rotationId), { next_team_number: teamNumber, reason }, req, rotation);
    return updated;
  }, { isolationLevel: 'ReadCommitted' });
}

// Hanya satu tim inti yang aktif: mengaktifkan suatu tahun memindahkan rotasi ke roster tahun itu.
export async function activateCoreTeamPeriod(year, user, req) {
  requireRole(user, ['SUPERADMIN']);
  return prisma.$transaction(async tx => {
    const rotation = await lockRotation(tx);
    const activeYear = await activeYearOf(tx, rotation);
    const version = activeYear === year ? rotation.active_version : await latestVersionOf(tx, year);
    if (!version) fail(404, `Tim inti ${year} belum dibuat.`);
    const teams = await tx.coreTeamRoster.findMany({ where: { version }, orderBy: { team_number: 'asc' }, select: { team_number: true } });
    // Tahun yang sama melanjutkan giliran; tahun yang diaktifkan lagi melanjutkan setelah tim terakhir
    // yang dipakai naskah pada tahun itu; tahun yang belum pernah dipakai mulai dari tim pertama.
    const keepTurn = activeYear === year && teams.some(team => team.team_number === rotation.next_team_number);
    const lastTeam = keepTurn ? null : await lastAllocatedTeamOf(tx, year);
    const next_team_number = keepTurn ? rotation.next_team_number
      : lastTeam ? await nextTeamNumber(tx, version, lastTeam) : teams[0].team_number;
    await tx.coreTeamRotation.update({
      where: { id: rotationId }, data: { enabled: true, active_version: version, next_team_number },
    });
    const reallocated = await reallocateOtherYearPending(tx, year);
    await audit(tx, user, 'ACTIVATE_CORE_TEAM_PERIOD', 'CoreTeamRotation', String(rotationId), { year, version, next_team_number, reallocated }, req, rotation);
    return tx.coreTeamRotation.findUnique({ where: { id: rotationId } });
  }, { isolationLevel: 'ReadCommitted' });
}

// Naskah yang belum ditugaskan verifikator tetapi timnya dari roster tahun lain dilepas dari tim itu; timnya
// dipilih dari tahun yang diaktifkan saat verifikator ditugaskan. Naskah yang sudah punya verifikator tetap pada timnya.
async function reallocateOtherYearPending(tx, year) {
  const versions = (await tx.coreTeamRoster.findMany({ where: { year }, distinct: ['version'], select: { version: true } }))
    .map(row => row.version);
  const regs = await tx.registration.findMany({
    where: {
      status: 'READY_FOR_VERIFICATION',
      core_team_version: { not: null, notIn: versions },
      verification_assignments: { none: { status: { not: 'REVOKED' } } },
    },
    orderBy: { stage_entered_at: 'asc' },
    select: { id: true },
  });
  await tx.registration.updateMany({
    where: { id: { in: regs.map(reg => reg.id) } },
    data: { core_team_number: null, core_team_version: null, core_verifier_id: null, core_distributor_id: null, core_documenter_id: null },
  });
  return regs.length;
}

export async function deactivateCoreTeamPeriod(year, user, req) {
  requireRole(user, ['SUPERADMIN']);
  return prisma.$transaction(async tx => {
    const rotation = await lockRotation(tx);
    if (!rotation.enabled || await activeYearOf(tx, rotation) !== year) fail(409, `Tim inti ${year} tidak sedang aktif.`);
    const updated = await tx.coreTeamRotation.update({ where: { id: rotationId }, data: { enabled: false } });
    await audit(tx, user, 'DEACTIVATE_CORE_TEAM_PERIOD', 'CoreTeamRotation', String(rotationId), { year }, req, rotation);
    return updated;
  }, { isolationLevel: 'ReadCommitted' });
}

// Cuti = akun dinonaktifkan; tugas baru posisinya otomatis dilanjutkan petugas posisi sama di tim berikutnya
// (lihat fillInactivePositions). Kembali dari cuti mengaktifkan akun lagi.
export async function setCoreTeamMemberLeave(userId, onLeave, user, req) {
  requireRole(user, ['SUPERADMIN']);
  return prisma.$transaction(async tx => {
    const rotation = await lockRotation(tx);
    const rosterRows = await tx.coreTeamRoster.findMany({ where: { version: rotation.active_version } });
    const position = positions.find(([key]) => rosterRows.some(row => row[key] === userId));
    if (!position) fail(400, 'Akun ini tidak ada di tim inti aktif.');
    const account = await tx.user.findUnique({ where: { id: userId }, select: { id: true, name: true, status: true } });
    if (!account || !['ACTIVE', 'INACTIVE'].includes(account.status)) fail(409, 'Status akun ini tidak dapat diubah dari halaman tim inti.');
    if (onLeave) {
      const others = rosterRows.map(row => row[position[0]]).filter(id => id !== userId);
      if (!await tx.user.count({ where: { id: { in: others }, status: 'ACTIVE' } })) {
        fail(409, 'Tidak ada petugas aktif lain pada posisi ini untuk melanjutkan tugas.');
      }
    }
    const status = onLeave ? 'INACTIVE' : 'ACTIVE';
    const updated = await tx.user.update({ where: { id: userId }, data: { status }, select: { id: true, name: true, status: true } });
    await audit(tx, user, onLeave ? 'CORE_TEAM_MEMBER_LEAVE' : 'CORE_TEAM_MEMBER_RETURN', 'User', userId, { status, role: position[1] }, req, account);
    return updated;
  }, { isolationLevel: 'ReadCommitted' });
}
