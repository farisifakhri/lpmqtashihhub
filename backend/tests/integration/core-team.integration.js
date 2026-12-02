import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma } from '../../src/config/database.js';
import { configureCoreTeams, setNextCoreTeam } from '../../src/services/core-team.service.js';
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

  const drafts = await Promise.all(Array.from({ length: 7 }, (_, index) => prisma.registration.create({
    data: {
      registration_no: `TEST-CORE-${index}-${randomUUID()}`,
      publisher_id: publisher.id, service_type_id: serviceType.id,
      title: `Uji rotasi ${index}`, status: 'DRAFT',
    },
  })));
  // Submit tidak lagi membagikan tim; tim ditetapkan saat Admin menugaskan verifikator.
  const submitted = [];
  for (const draft of drafts) submitted.push(await submitRegistration(draft.id, publisherActor));
  assert.ok(submitted.every(item => item.core_team_number === null));
  const pointer = async () => (await prisma.coreTeamRotation.findUnique({ where: { id: 1 } })).next_team_number;
  assert.equal(await pointer(), 4);
  await assert.rejects(submitRegistration(drafts[0].id, publisherActor), error => error.statusCode === 400);
  for (const draft of drafts) {
    await prisma.physicalMasterIntake.create({ data: {
      registration_id: draft.id, status: 'RECEIVED', receipt_no: `CORE-RECEIPT-${randomUUID()}`,
    } });
  }
  const assign = async (draft, verifierId) => {
    await createVerificationAssignment(draft.id, { nota_no: `CORE-NOTA-${randomUUID()}`, ...(verifierId ? { verifier_id: verifierId } : {}) }, adminActor);
    return prisma.registration.findUnique({ where: { id: draft.id } });
  };
  const sameRow = reg => {
    const team = teams[reg.core_team_number - 1];
    return reg.core_verifier_id === team.verifier_id && reg.core_distributor_id === team.distributor_id && reg.core_documenter_id === team.documenter_id;
  };

  // Tanpa pilihan admin: verifikator diambil berurutan dari pointer rotasi.
  const r0 = await assign(drafts[0]);
  const r1 = await assign(drafts[1]);
  assert.deepEqual([r0.core_team_number, r1.core_team_number], [4, 5]);
  assert.equal(await pointer(), 6);
  // Verifikator tim 6 cuti: admin memilih verifikator tim 7 -> seluruh tim 7 ikut, rotasi lanjut ke tim 8.
  const r2 = await assign(drafts[2], teams[6].verifier_id);
  assert.equal(r2.core_team_number, 7);
  assert.equal(await pointer(), 8);
  // Sampai tim 9 lalu kembali ke tim 1.
  const rest = [];
  for (const draft of drafts.slice(3, 6)) rest.push(await assign(draft));
  assert.deepEqual(rest.map(item => item.core_team_number), [8, 9, 1]);
  assert.equal(await pointer(), 2);
  assert.ok([r0, r1, r2, ...rest].every(sameRow), 'Verifikator, distributor, dan dokumentator harus satu baris roster.');
  // Verifikator di luar roster: hanya verifikator yang diganti, rotasi tidak bergerak.
  const outside = await assign(drafts[6], admin.id);
  assert.equal(outside.core_verifier_id, admin.id);
  assert.equal(outside.core_team_number, null);
  assert.equal(await pointer(), 2);
  console.log('Core team rotation: urut 4/5, pilihan admin melanjutkan 7->8, wrap 9/1, verifikator luar roster passed.');
} finally {
  await prisma.$disconnect();
}
