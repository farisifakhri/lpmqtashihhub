import { prisma } from '../config/database.js';
import { audit, fail, requireRole } from './workflow-utils.js';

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

export async function lockRotation(tx) {
  await tx.$queryRaw`SELECT id FROM core_team_rotations WHERE id = ${rotationId} FOR UPDATE`;
  const rotation = await tx.coreTeamRotation.findUnique({ where: { id: rotationId } });
  if (!rotation) fail(409, 'Konfigurasi rotasi tim inti belum tersedia. Jalankan migrasi database.');
  return rotation;
}

export async function advanceRotationAfterManualVerifierSelection(tx, verifierId, user, req) {
  const rotation = await lockRotation(tx);
  const selectedTeam = await tx.coreTeamRoster.findFirst({
    where: { version: rotation.active_version, verifier_id: verifierId },
    select: { team_number: true },
  });
  if (!selectedTeam) return false;

  const next = await nextTeamNumber(tx, rotation.active_version, selectedTeam.team_number);

  await tx.coreTeamRotation.update({
    where: { id: rotationId },
    data: { next_team_number: next },
  });
  await audit(tx, user, 'ADVANCE_CORE_TEAM_ROTATION', 'CoreTeamRotation', String(rotationId), {
    selected_verifier_id: verifierId,
    selected_team_number: selectedTeam.team_number,
    next_team_number: next,
  }, req, rotation);
  return true;
}

export async function allocateCoreTeam(tx, registrationId, user, req) {
  // Caller holds the registration row lock first. The same order is used by all submit requests.
  const rotation = await lockRotation(tx);
  let roster = await tx.coreTeamRoster.findUnique({
    where: { version_team_number: { version: rotation.active_version, team_number: rotation.next_team_number } },
  });

  // Jika tidak ditemukan pada versi aktif saat ini, cek versi terbaru pada coreTeamRoster
  if (!roster) {
    const latestRoster = await tx.coreTeamRoster.findFirst({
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

  // Jika tim pada pointer saat ini memiliki anggota tidak aktif, cari tim berikutnya yang aktif
  if (roster) {
    const rosterRows = await tx.coreTeamRoster.findMany({
      where: { version: roster.version }, orderBy: { team_number: 'asc' },
    });
    const pointerIndex = rosterRows.findIndex(item => item.team_number >= rotation.next_team_number);
    const startIndex = pointerIndex < 0 ? 0 : pointerIndex;
    let activeRoster = null;
    for (let offset = 0; offset < rosterRows.length; offset += 1) {
      const testRoster = rosterRows[(startIndex + offset) % rosterRows.length];
      const activeCount = await tx.user.count({
        where: { id: { in: [testRoster.verifier_id, testRoster.distributor_id, testRoster.documenter_id] }, status: 'ACTIVE' },
      });
      if (activeCount === 3) {
        activeRoster = testRoster;
        break;
      }
    }
    if (activeRoster) roster = activeRoster;
  }

  // Jika tetap tidak ditemukan roster atau anggota aktif:
  // Jangan jadikan konfigurasi internal tim sebagai penghalang pengajuan bagi penerbit.
  if (!roster) {
    const [fallbackVerifier, fallbackDistributor, fallbackDocumenter] = await Promise.all([
      tx.user.findFirst({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'VERIFIKATOR' } } } }, select: { id: true } }),
      tx.user.findFirst({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'DISTRIBUTOR' } } } }, select: { id: true } }),
      tx.user.findFirst({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'DOKUMENTATOR' } } } }, select: { id: true } }),
    ]);
    if (fallbackVerifier || fallbackDistributor || fallbackDocumenter) {
      const fallbackSnapshot = {
        core_team_number: 1,
        core_team_version: rotation.active_version || 1,
        core_verifier_id: fallbackVerifier?.id || null,
        core_distributor_id: fallbackDistributor?.id || null,
        core_documenter_id: fallbackDocumenter?.id || null,
      };
      await tx.registration.update({ where: { id: registrationId }, data: fallbackSnapshot });
      await audit(tx, user, 'ALLOCATE_CORE_TEAM', 'Registration', registrationId, fallbackSnapshot, req);
      return fallbackSnapshot;
    }
    fail(409, `Tim ${rotation.next_team_number} belum dikonfigurasi. Lengkapi roster tim inti sebelum pengajuan baru dikirim.`);
  }

  const activeMembers = await tx.user.count({
    where: { id: { in: [roster.verifier_id, roster.distributor_id, roster.documenter_id] }, status: 'ACTIVE' },
  });
  if (activeMembers !== 3) {
    const [fallbackVerifier, fallbackDistributor, fallbackDocumenter] = await Promise.all([
      tx.user.findFirst({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'VERIFIKATOR' } } } }, select: { id: true } }),
      tx.user.findFirst({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'DISTRIBUTOR' } } } }, select: { id: true } }),
      tx.user.findFirst({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'DOKUMENTATOR' } } } }, select: { id: true } }),
    ]);
    if (fallbackVerifier && fallbackDistributor && fallbackDocumenter) {
      const snapshot = {
        core_team_number: roster.team_number,
        core_team_version: roster.version,
        core_verifier_id: fallbackVerifier.id,
        core_distributor_id: fallbackDistributor.id,
        core_documenter_id: fallbackDocumenter.id,
      };
      await tx.registration.update({ where: { id: registrationId }, data: snapshot });
      await tx.coreTeamRotation.update({
        where: { id: rotationId },
        data: { next_team_number: await nextTeamNumber(tx, roster.version, roster.team_number) },
      });
      await audit(tx, user, 'ALLOCATE_CORE_TEAM', 'Registration', registrationId, snapshot, req);
      return snapshot;
    }
    fail(409, `Salah satu akun pada tim ${roster.team_number} tidak aktif. Perbarui roster sebelum submit.`);
  }

  const snapshot = {
    core_team_number: roster.team_number,
    core_team_version: roster.version,
    core_verifier_id: roster.verifier_id,
    core_distributor_id: roster.distributor_id,
    core_documenter_id: roster.documenter_id,
  };
  await tx.registration.update({ where: { id: registrationId }, data: snapshot });
  await tx.coreTeamRotation.update({
    where: { id: rotationId },
    data: { next_team_number: await nextTeamNumber(tx, roster.version, roster.team_number) },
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

export async function findTeamSnapshotForVerifier(tx, verifierId, preferredTeamNumber = null) {
  const rotation = await tx.coreTeamRotation.findUnique({ where: { id: rotationId } });
  if (!rotation) return null;
  const rosters = await tx.coreTeamRoster.findMany({
    where: { version: rotation.active_version, verifier_id: verifierId },
    orderBy: { team_number: 'asc' },
  });
  const roster = rosters.find(item => item.team_number === preferredTeamNumber) || rosters[0];
  return roster ? toSnapshot(roster) : null;
}

export async function suggestNextCoreTeam(db = prisma) {
  const rotation = await db.coreTeamRotation.findUnique({ where: { id: rotationId } });
  if (!rotation) return null;
  const rosters = await db.coreTeamRoster.findMany({
    where: { version: rotation.active_version },
    orderBy: { team_number: 'asc' },
  });
  if (!rosters.length) return null;
  const memberIds = rosters.flatMap(roster => [
    roster.verifier_id,
    roster.distributor_id,
    roster.documenter_id,
  ]);
  const active = new Set((await db.user.findMany({
    where: { id: { in: memberIds }, status: 'ACTIVE' },
    select: { id: true },
  })).map(user => user.id));
  const start = rosters.findIndex(roster => roster.team_number >= rotation.next_team_number);
  for (let offset = 0; offset < rosters.length; offset += 1) {
    const roster = rosters[(Math.max(start, 0) + offset) % rosters.length];
    if ([roster.verifier_id, roster.distributor_id, roster.documenter_id].every(id => active.has(id))) {
      return toSnapshot(roster);
    }
  }
  return null;
}

export async function assignCoreTeamForVerifier(tx, reg, verifierId, user, req) {
  const rotation = await lockRotation(tx);
  const team = await findTeamSnapshotForVerifier(
    tx,
    verifierId,
    reg.core_team_number ?? rotation.next_team_number,
  );
  if (!team) {
    if (reg.core_verifier_id !== verifierId) {
      await tx.registration.update({ where: { id: reg.id }, data: { core_verifier_id: verifierId } });
    }
    return null;
  }
  await tx.registration.update({ where: { id: reg.id }, data: team });
  if (!reg.core_team_number) {
    await tx.coreTeamRotation.update({
      where: { id: rotationId },
      data: { next_team_number: await nextTeamNumber(tx, team.core_team_version, team.core_team_number) },
    });
  }
  await audit(tx, user, 'ALLOCATE_CORE_TEAM', 'Registration', reg.id, {
    ...team,
    rotation_advanced: !reg.core_team_number,
    previous_next_team_number: rotation.next_team_number,
  }, req);
  return team;
}

export async function getCoreTeamConfig(user) {
  requireRole(user, ['SUPERADMIN', 'ADMIN_INTERNAL']);
  const rotation = await prisma.coreTeamRotation.findUnique({ where: { id: rotationId } });
  if (!rotation) fail(409, 'Konfigurasi rotasi belum tersedia. Jalankan migrasi database.');
  const rosters = await prisma.coreTeamRoster.findMany({
    where: { version: rotation.active_version },
    include: {
      verifier: { select: { id: true, name: true, status: true } },
      distributor: { select: { id: true, name: true, status: true } },
      documenter: { select: { id: true, name: true, status: true } },
    },
    orderBy: { team_number: 'asc' },
  });
  return { ...rotation, rosters };
}

export async function listLegacyCoreTeamCases(user, { page = 1, limit = 50 } = {}) {
  requireRole(user, ['SUPERADMIN']);
  const where = { core_team_number: null, status: { not: 'DRAFT' } };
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

export async function configureCoreTeams(teams, reason, user, req) {
  requireRole(user, ['SUPERADMIN']);
  const teamNumbers = teams.map(team => team.team_number).sort((a, b) => a - b);
  if (!teamNumbers.length || teamNumbers.length > 100 || teamNumbers.some((number, index) => number !== index + 1)) {
    fail(400, 'Nomor tim harus berurutan mulai dari 1 dan maksimal 100 tim.');
  }
  return prisma.$transaction(async tx => {
    const rotation = await lockRotation(tx);
    const ids = [...new Set(teams.flatMap(team => positions.map(([key]) => team[key])))];
    if (ids.length !== teams.length * positions.length) fail(400, 'Setiap posisi tim harus memakai akun yang berbeda.');
    const accounts = await tx.user.findMany({
      where: { id: { in: ids }, status: 'ACTIVE' },
      include: { roles: { include: { role: true } } },
    });
    const byId = new Map(accounts.map(account => [account.id, account]));
    for (const team of teams) {
      const members = positions.map(([key, role]) => {
        const account = byId.get(team[key]);
        if (!account || !account.roles.some(item => item.role.code === role)) {
          fail(400, `Tim ${team.team_number}: akun ${role} harus aktif dan memiliki peran yang sesuai.`);
        }
        return account.id;
      });
      if (new Set(members).size !== 3) fail(400, `Tim ${team.team_number} memiliki akun yang berulang.`);
    }
    const latest = await tx.coreTeamRoster.aggregate({ _max: { version: true } });
    const version = (latest._max.version || 0) + 1;
    await tx.coreTeamRoster.createMany({ data: teams.map(team => ({ ...team, version })) });
    const nextExists = teams.some(team => team.team_number === rotation.next_team_number);
    const nextTeam = nextExists
      ? rotation.next_team_number
      : teams.find(team => team.team_number > rotation.next_team_number)?.team_number || teams[0].team_number;
    await tx.coreTeamRotation.update({ where: { id: rotationId }, data: { active_version: version, next_team_number: nextTeam } });
    await audit(tx, user, 'CONFIGURE_CORE_TEAMS', 'CoreTeamRotation', String(rotationId), { version, reason, teams }, req, rotation);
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
