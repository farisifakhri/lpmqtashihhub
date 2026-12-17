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
  const pointerNow = async () => (await prisma.coreTeamRotation.findUnique({ where: { id: 1 } })).next_team_number;
  // Tim inti dipilih saat verifikator ditugaskan (bukan saat dikirim), urut giliran sesuai urutan penugasan.
  const assign = async (regId, verifierId) => {
    await prisma.physicalMasterIntake.create({ data: {
      registration_id: regId, status: 'RECEIVED', receipt_no: `CORE-RECEIPT-${randomUUID()}`,
    } });
    const result = await createVerificationAssignment(regId, {
      nota_no: `CORE-NOTA-${randomUUID()}`, ...(verifierId ? { verifier_id: verifierId } : {}),
    }, adminActor);
    return { assignment: result.assignment, reg: await prisma.registration.findUnique({ where: { id: regId } }) };
  };
  const sameTeam = reg => {
    const team = teams[reg.core_team_number - 1];
    return reg.core_verifier_id === team.verifier_id && reg.core_distributor_id === team.distributor_id && reg.core_documenter_id === team.documenter_id;
  };

  const firstTwo = await Promise.all(drafts.slice(0, 2).map(draft => submitRegistration(draft.id, publisherActor)));
  const rest = [];
  for (const draft of drafts.slice(2)) rest.push(await submitRegistration(draft.id, publisherActor));
  assert.ok([...firstTwo, ...rest].every(item => item.core_team_number === null), 'naskah yang dikirim belum diberi tim');
  assert.equal(await pointerNow(), 4, 'pengiriman tidak menggeser giliran tim');
  const seq = item => Number(/^REG-\d{6}-(\d{4,})$/.exec(item.registration_no)?.[1]);
  const pairSeqs = firstTwo.map(seq).sort((a, b) => a - b);
  assert.ok(pairSeqs.every(Number.isInteger), 'pengiriman bersamaan tetap mendapat nomor REG-YYYYMM-NNNN');
  assert.equal(pairSeqs[1], pairSeqs[0] + 1, 'dua pengiriman bersamaan mendapat nomor berbeda yang berurutan');
  assert.deepEqual(rest.map(seq), rest.map((_, i) => pairSeqs[1] + 1 + i), 'nomor mengikuti urutan pengiriman tanpa bolong');
  await assert.rejects(submitRegistration(drafts[0].id, publisherActor), error => error.statusCode === 400);

  // Penugasan pertama memakai tim pada giliran (tim 4) dengan verifikator default tim itu.
  const first = await assign(drafts[0].id);
  assert.equal(first.reg.core_team_number, 4);
  assert.ok(sameTeam(first.reg));
  assert.equal(first.assignment.verifier_id, teams[3].verifier_id);
  assert.equal(await pointerNow(), 5);

  // Issue #21: Admin boleh memilih verifikator tim lain; seluruh tim ikut pindah, giliran tetap maju satu (urut).
  const otherVerifierId = teams[5].verifier_id;
  const overridden = await assign(drafts[1].id, otherVerifierId);
  assert.equal(overridden.assignment.verifier_id, otherVerifierId);
  assert.equal(overridden.reg.core_team_number, 6);
  assert.ok(sameTeam(overridden.reg));
  assert.equal(await pointerNow(), 6);

  // Urutan tim mengikuti urutan penugasan, bukan urutan pengiriman: naskah terakhir dikirim, ditugaskan duluan.
  const outOfOrder = [];
  for (const draft of [drafts[6], drafts[3], drafts[5]]) outOfOrder.push((await assign(draft.id)).reg);
  assert.deepEqual(outOfOrder.map(reg => reg.core_team_number), [6, 7, 8], 'tim urut tanpa loncat');
  assert.ok(outOfOrder.every(sameTeam));
  assert.equal(await pointerNow(), 9);
  const wrapped = await assign(drafts[2].id);
  assert.equal(wrapped.reg.core_team_number, 9);
  assert.equal(await pointerNow(), 1, 'berputar ke tim 1 setelah tim terakhir');
  assert.equal((await prisma.verificationAssignment.findUnique({ where: { id: first.assignment.id } })).verifier_id, teams[3].verifier_id);

  await configureCoreTeams(teams.slice(0, 5), 'Uji pengurangan jumlah tim inti', adminActor);
  await setNextCoreTeam(5, 'Uji putaran roster lima tim', adminActor);
  const inactiveReg = await submitRegistration((await prisma.registration.create({ data: {
    registration_no: `TEST-CORE-INACTIVE-${randomUUID()}`,
    publisher_id: publisher.id, service_type_id: serviceType.id,
    title: 'Uji anggota tim tidak aktif', status: 'DRAFT',
  } })).id, publisherActor);
  await prisma.user.update({ where: { id: verifiers[4] }, data: { status: 'INACTIVE' } });
  let skippedInactive;
  try {
    skippedInactive = (await assign(inactiveReg.id)).reg;
  } finally {
    await prisma.user.update({ where: { id: verifiers[4] }, data: { status: 'ACTIVE' } });
  }
  // Verifikator tim 5 nonaktif (cuti): tim 5 tetap dipakai, posisi verifikatornya diisi verifikator tim berikutnya
  // (berputar ke tim 1); distributor & dokumentator tetap tim 5.
  assert.equal(skippedInactive.core_team_number, 5);
  assert.equal(skippedInactive.core_verifier_id, teams[0].verifier_id);
  assert.equal(skippedInactive.core_distributor_id, teams[4].distributor_id);
  assert.equal(skippedInactive.core_documenter_id, teams[4].documenter_id);
  assert.equal(await pointerNow(), 1);

  await setNextCoreTeam(5, 'Uji nomor tim terakhir roster lima tim', adminActor);
  const resizedAssignments = [];
  for (const index of [1, 2]) {
    const submitted = await submitRegistration((await prisma.registration.create({ data: {
      registration_no: `TEST-CORE-RESIZED-${index}-${randomUUID()}`,
      publisher_id: publisher.id, service_type_id: serviceType.id,
      title: `Uji roster berubah ${index}`, status: 'DRAFT',
    } })).id, publisherActor);
    resizedAssignments.push((await assign(submitted.id)).reg);
  }
  assert.deepEqual(resizedAssignments.map(item => item.core_team_number), [5, 1]);
  assert.equal(await pointerNow(), 2);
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
  const newYearSubmitted = await submitRegistration((await prisma.registration.create({ data: {
    registration_no: `TEST-CORE-YEAR-${randomUUID()}`, publisher_id: publisher.id, service_type_id: serviceType.id,
    title: 'Uji tim inti tahun baru', status: 'DRAFT',
  } })).id, publisherActor);
  const newYearReg = (await assign(newYearSubmitted.id)).reg;
  const nextVersion = drafted.periods.find(period => period.year === nextYear).version;
  // Naskah tanpa verifikator yang masih memegang tim tahun lain dilepas; timnya dipilih saat ditugaskan.
  const stalePending = (version) => prisma.registration.count({ where: {
    status: 'READY_FOR_VERIFICATION', core_team_version: { not: null, notIn: [version] },
    verification_assignments: { none: { status: { not: 'REVOKED' } } },
  } });
  assert.equal(await stalePending(nextVersion), 0);
  assert.equal(newYearReg.core_team_version, nextVersion);
  assert.equal(newYearReg.core_verifier_id, newYearTeams[newYearReg.core_team_number - 1].verifier_id);

  await deactivateCoreTeamPeriod(nextYear, adminActor);
  const offReg = await submitRegistration((await prisma.registration.create({ data: {
    registration_no: `TEST-CORE-OFF-${randomUUID()}`, publisher_id: publisher.id, service_type_id: serviceType.id,
    title: 'Uji tim inti nonaktif', status: 'DRAFT',
  } })).id, publisherActor);
  assert.equal(offReg.core_team_number, null);
  // Tim inti nonaktif: penugasan wajib memilih verifikator dan naskah tidak diberi tim.
  await prisma.physicalMasterIntake.create({ data: {
    registration_id: offReg.id, status: 'RECEIVED', receipt_no: `CORE-RECEIPT-${randomUUID()}`,
  } });
  await assert.rejects(createVerificationAssignment(offReg.id, { nota_no: `CORE-NOTA-${randomUUID()}` }, adminActor), error => error.statusCode === 400);
  // Tahun lama diaktifkan lagi: giliran lanjut setelah tim terakhir tahun itu (tim 1 -> tim 2), bukan reset ke tim 1.
  await activateCoreTeamPeriod(before.active_year, adminActor);
  assert.equal(await stalePending(before.active_version), 0);
  assert.equal(await pointerNow(), 2);
  console.log('Core team rotation: concurrency, active-member skip, manual overrides, dynamic roster, wrap, leave, and yearly periods passed.');
} finally {
  await prisma.$disconnect();
}
