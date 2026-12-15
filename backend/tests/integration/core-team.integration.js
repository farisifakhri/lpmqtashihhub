import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma } from '../../src/config/database.js';
import {
  activateCoreTeamPeriod, configureCoreTeams, deactivateCoreTeamPeriod, getCoreTeamConfig,
  setCoreTeamMemberLeave, setNextCoreTeam,
} from '../../src/services/core-team.service.js';
import { submitRegistration } from '../../src/services/registration.service.js';
import { createVerificationAssignment } from '../../src/services/verification-intake.service.js';
import { deleteUser, updateUser } from '../../src/services/user-management.service.js';

const roleUser = async role => prisma.user.findFirst({
  where: { status: 'ACTIVE', roles: { some: { role: { code: role } } } },
});

try {
  const [admin, head, verifier, distributor, documenter, publisher, serviceType] = await Promise.all([
    roleUser('SUPERADMIN'), roleUser('KEPALA_LPMQ'), roleUser('VERIFIKATOR'), roleUser('DISTRIBUTOR'),
    roleUser('DOKUMENTATOR'), prisma.publisher.findFirst({ where: { verification_status: 'VERIFIED' }, include: { user: true } }),
    prisma.serviceType.findFirst(),
  ]);
  assert.ok(admin && head && verifier && distributor && documenter && publisher?.user && serviceType);
  const adminActor = { id: admin.id, name: admin.name, roles: ['SUPERADMIN'] };
  const publisherActor = { id: publisher.user.id, name: publisher.user.name, publisherId: publisher.id, roles: ['PENERBIT'] };
  const makeMembers = async (template, roleCode) => {
    const role = await prisma.role.findUnique({ where: { code: roleCode } });
    const members = [template.id];
    for (let index = 1; index < 9; index++) {
      const account = await prisma.user.create({ data: {
        name: `${roleCode} uji ${index}`, email: `${roleCode.toLowerCase()}-${randomUUID()}@example.test`,
        password_hash: template.password_hash, status: 'ACTIVE',
        roles: { create: { role_id: role.id } },
      } });
      members.push(account.id);
    }
    return members;
  };
  const [verifiers, distributors, documenters] = await Promise.all([
    makeMembers(verifier, 'VERIFIKATOR'), makeMembers(distributor, 'DISTRIBUTOR'), makeMembers(documenter, 'DOKUMENTATOR'),
  ]);
  const teams = Array.from({ length: 9 }, (_, index) => ({
    team_number: index + 1, verifier_id: verifiers[index],
    distributor_id: distributors[index], documenter_id: documenters[index],
  }));
  await configureCoreTeams(teams, 'Roster uji rotasi tim inti', adminActor);
  await setNextCoreTeam(4, 'Mulai dari tim empat untuk uji', adminActor);
  await assert.rejects(deleteUser(verifiers[0], adminActor), error => error.statusCode === 409);
  await assert.rejects(updateUser(verifiers[0], { status: 'INACTIVE' }, adminActor), error => error.statusCode === 409);
  await assert.rejects(updateUser(verifiers[0], { roles: [] }, adminActor), error => error.statusCode === 409);

  // Draf tanpa nomor registrasi: nomor terbit saat dikirim, termasuk saat dua pengiriman bersamaan.
  const drafts = await Promise.all(Array.from({ length: 7 }, (_, index) => prisma.registration.create({
    data: {
      publisher_id: publisher.id, service_type_id: serviceType.id,
      title: `Uji rotasi ${index}`, status: 'DRAFT',
    },
  })));
  const firstTwo = await Promise.all(drafts.slice(0, 2).map(draft => submitRegistration(draft.id, publisherActor)));
  assert.deepEqual(firstTwo.map(item => item.core_team_number).sort(), [4, 5]);
  const rest = [];
  for (const draft of drafts.slice(2)) rest.push(await submitRegistration(draft.id, publisherActor));
  assert.deepEqual(rest.map(item => item.core_team_number), [6, 7, 8, 9, 1]);
  const seq = item => Number(/^REG-\d{6}-(\d{4,})$/.exec(item.registration_no)?.[1]);
  const pairSeqs = firstTwo.map(seq).sort((a, b) => a - b);
  assert.ok(pairSeqs.every(Number.isInteger), 'pengiriman bersamaan tetap mendapat nomor REG-YYYYMM-NNNN');
  assert.equal(pairSeqs[1], pairSeqs[0] + 1, 'dua pengiriman bersamaan mendapat nomor berbeda yang berurutan');
  assert.deepEqual(rest.map(seq), rest.map((_, i) => pairSeqs[1] + 1 + i), 'nomor mengikuti urutan pengiriman tanpa bolong');
  assert.ok([...firstTwo, ...rest].every(item => {
    const team = teams[item.core_team_number - 1];
    return item.core_verifier_id === team.verifier_id && item.core_distributor_id === team.distributor_id && item.core_documenter_id === team.documenter_id;
  }));
  const pointer = await prisma.coreTeamRotation.findUnique({ where: { id: 1 } });
  assert.equal(pointer.next_team_number, 2);
  await assert.rejects(submitRegistration(drafts[0].id, publisherActor), error => error.statusCode === 400);
  assert.equal((await prisma.coreTeamRotation.findUnique({ where: { id: 1 } })).next_team_number, 2);
  await prisma.physicalMasterIntake.create({ data: {
    registration_id: drafts[0].id, status: 'RECEIVED', receipt_no: `CORE-RECEIPT-${randomUUID()}`,
  } });
  const firstTeam = firstTwo[0].core_team_number;
  const assigned = await createVerificationAssignment(drafts[0].id, {
    nota_no: `CORE-NOTA-${randomUUID()}`,
  }, adminActor);
  assert.equal(assigned.assignment.verifier_id, teams[firstTeam - 1].verifier_id);
  // Issue #21: Admin Internal boleh memilih verifikator aktif selain verifikator tim inti.
  await prisma.physicalMasterIntake.create({ data: {
    registration_id: drafts[1].id, status: 'RECEIVED', receipt_no: `CORE-RECEIPT-${randomUUID()}`,
  } });
  const otherVerifierId = teams[5].verifier_id;
  const overridden = await createVerificationAssignment(drafts[1].id, {
    nota_no: `CORE-NOTA-${randomUUID()}`, verifier_id: otherVerifierId,
  }, adminActor);
  assert.equal(overridden.assignment.verifier_id, otherVerifierId);
  // Memilih verifikator tim 6 memindahkan seluruh tim: distributor & dokumentator ikut tim 6, tidak campur tim.
  const overriddenReg = await prisma.registration.findUnique({ where: { id: drafts[1].id } });
  assert.equal(overriddenReg.core_team_number, 6);
  assert.equal(overriddenReg.core_verifier_id, otherVerifierId);
  assert.equal(overriddenReg.core_distributor_id, teams[5].distributor_id);
  assert.equal(overriddenReg.core_documenter_id, teams[5].documenter_id);
  // Pilihan manual tidak menggeser pointer: rotasi tetap urut, naskah berikutnya tim 2.
  assert.equal((await prisma.coreTeamRotation.findUnique({ where: { id: 1 } })).next_team_number, 2);

  const afterOverrideDraft = await prisma.registration.create({ data: {
    registration_no: `TEST-CORE-NEXT-${randomUUID()}`,
    publisher_id: publisher.id, service_type_id: serviceType.id,
    title: 'Uji rotasi setelah pilihan admin', status: 'DRAFT',
  } });
  const afterOverride = await submitRegistration(afterOverrideDraft.id, publisherActor);
  assert.equal(afterOverride.core_team_number, 2);
  assert.equal(afterOverride.core_verifier_id, teams[1].verifier_id);

  await prisma.physicalMasterIntake.create({ data: {
    registration_id: drafts[2].id, status: 'RECEIVED', receipt_no: `CORE-RECEIPT-${randomUUID()}`,
  } });
  const lastTeamVerifierId = teams[8].verifier_id;
  const lastTeamOverride = await createVerificationAssignment(drafts[2].id, {
    nota_no: `CORE-NOTA-${randomUUID()}`, verifier_id: lastTeamVerifierId,
  }, adminActor);
  assert.equal(lastTeamOverride.assignment.verifier_id, lastTeamVerifierId);
  assert.equal((await prisma.coreTeamRotation.findUnique({ where: { id: 1 } })).next_team_number, 3);
  assert.equal((await prisma.verificationAssignment.findUnique({ where: { id: assigned.assignment.id } })).verifier_id, teams[firstTeam - 1].verifier_id);

  await configureCoreTeams(teams.slice(0, 5), 'Uji pengurangan jumlah tim inti', adminActor);
  await setNextCoreTeam(5, 'Uji putaran roster lima tim', adminActor);
  const inactiveDraft = await prisma.registration.create({ data: {
    registration_no: `TEST-CORE-INACTIVE-${randomUUID()}`,
    publisher_id: publisher.id, service_type_id: serviceType.id,
    title: 'Uji anggota tim tidak aktif', status: 'DRAFT',
  } });
  await prisma.user.update({ where: { id: verifiers[4] }, data: { status: 'INACTIVE' } });
  let skippedInactive;
  try {
    skippedInactive = await submitRegistration(inactiveDraft.id, publisherActor);
  } finally {
    await prisma.user.update({ where: { id: verifiers[4] }, data: { status: 'ACTIVE' } });
  }
  // Verifikator tim 5 nonaktif (cuti): tim 5 tetap dipakai, posisi verifikatornya diisi verifikator tim berikutnya
  // (berputar ke tim 1); distributor & dokumentator tetap tim 5.
  assert.equal(skippedInactive.core_team_number, 5);
  assert.equal(skippedInactive.core_verifier_id, teams[0].verifier_id);
  assert.equal(skippedInactive.core_distributor_id, teams[4].distributor_id);
  assert.equal(skippedInactive.core_documenter_id, teams[4].documenter_id);
  assert.equal((await prisma.coreTeamRotation.findUnique({ where: { id: 1 } })).next_team_number, 1);

  await setNextCoreTeam(5, 'Uji nomor tim terakhir roster lima tim', adminActor);
  const resizedDrafts = await Promise.all([1, 2].map(index => prisma.registration.create({ data: {
    registration_no: `TEST-CORE-RESIZED-${index}-${randomUUID()}`,
    publisher_id: publisher.id, service_type_id: serviceType.id,
    title: `Uji roster berubah ${index}`, status: 'DRAFT',
  } })));
  const resizedAssignments = [];
  for (const draft of resizedDrafts) resizedAssignments.push(await submitRegistration(draft.id, publisherActor));
  assert.deepEqual(resizedAssignments.map(item => item.core_team_number), [5, 1]);
  assert.equal((await prisma.coreTeamRotation.findUnique({ where: { id: 1 } })).next_team_number, 2);
  // Tombol cuti: akun nonaktif, kembali dari cuti aktif lagi. Hanya untuk anggota tim inti aktif.
  assert.equal((await setCoreTeamMemberLeave(verifiers[0], true, adminActor)).status, 'INACTIVE');
  assert.equal((await setCoreTeamMemberLeave(verifiers[0], false, adminActor)).status, 'ACTIVE');
  await assert.rejects(setCoreTeamMemberLeave(verifiers[8], true, adminActor), error => error.statusCode === 400);

  // Tim inti per tahun: tahun baru disiapkan tanpa mengubah rotasi berjalan, lalu diaktifkan / dinonaktifkan.
  const before = await getCoreTeamConfig(adminActor);
  const nextYear = before.active_year + 1;
  const newYearTeams = teams.slice(5, 8).map((team, index) => ({ ...team, team_number: index + 1 }));
  await configureCoreTeams(newYearTeams, 'Susun tim inti tahun depan', adminActor, null, nextYear);
  const drafted = await getCoreTeamConfig(adminActor, nextYear);
  assert.equal(drafted.active_version, before.active_version, 'menyusun tahun depan tidak mengubah rotasi aktif');
  assert.equal(drafted.selected_year, nextYear);
  assert.equal(drafted.rosters.length, 3);
  assert.deepEqual(drafted.periods.map(period => [period.year, period.is_active]).slice(-2), [[before.active_year, true], [nextYear, false]]);

  await activateCoreTeamPeriod(nextYear, adminActor);
  const newYearDraft = await prisma.registration.create({ data: {
    registration_no: `TEST-CORE-YEAR-${randomUUID()}`, publisher_id: publisher.id, service_type_id: serviceType.id,
    title: 'Uji tim inti tahun baru', status: 'DRAFT',
  } });
  const newYearReg = await submitRegistration(newYearDraft.id, publisherActor);
  const nextVersion = drafted.periods.find(period => period.year === nextYear).version;
  // Naskah tanpa verifikator dari roster tahun lain ikut dialokasikan ulang ke tahun yang diaktifkan.
  const stalePending = (version) => prisma.registration.count({ where: {
    status: 'READY_FOR_VERIFICATION', core_team_version: { not: null, notIn: [version] },
    verification_assignments: { none: { status: { not: 'REVOKED' } } },
  } });
  assert.equal(await stalePending(nextVersion), 0);
  assert.equal(newYearReg.core_team_version, nextVersion);
  assert.equal(newYearReg.core_verifier_id, newYearTeams[newYearReg.core_team_number - 1].verifier_id);

  await deactivateCoreTeamPeriod(nextYear, adminActor);
  const offDraft = await prisma.registration.create({ data: {
    registration_no: `TEST-CORE-OFF-${randomUUID()}`, publisher_id: publisher.id, service_type_id: serviceType.id,
    title: 'Uji tim inti nonaktif', status: 'DRAFT',
  } });
  assert.equal((await submitRegistration(offDraft.id, publisherActor)).core_team_number, null);
  // Tahun lama diaktifkan lagi: giliran lanjut setelah tim terakhir tahun itu (tim 1 -> tim 2), bukan reset ke tim 1,
  // dan naskah tanpa verifikator yang tadi memakai roster tahun depan kembali ikut rotasi tahun ini.
  const lastBefore = await prisma.auditLog.findFirst({ where: { action: 'ALLOCATE_CORE_TEAM' }, orderBy: { created_at: 'desc' } });
  await activateCoreTeamPeriod(before.active_year, adminActor);
  assert.equal(await stalePending(before.active_version), 0);
  const firstBack = await prisma.auditLog.findFirst({
    where: { action: 'ALLOCATE_CORE_TEAM', created_at: { gt: lastBefore.created_at } }, orderBy: { created_at: 'asc' },
  });
  assert.equal(firstBack.after_json.core_team_number, 2);
  console.log('Core team rotation: concurrency, active-member skip, manual overrides, dynamic roster, wrap, leave, and yearly periods passed.');
} finally {
  await prisma.$disconnect();
}
