import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { fail, audit } from './workflow-utils.js';

export const ACTIVE_PEMARAF = { status: 'ACTIVE', roles: { some: { role: { code: 'PEMARAF' } } } };
export const parafKey = (subject_type, subject_id) => ({ subject_type_subject_id: { subject_type, subject_id } });

export const listPemaraf = () => prisma.user.findMany({
  where: ACTIVE_PEMARAF, select: { id: true, name: true, nip: true }, orderBy: { name: 'asc' },
});

// Gerbang paraf hanya berlaku bila sudah ada akun Pemaraf aktif; tanpa itu alur lama tetap berjalan.
export const pemarafGateActive = async (tx) =>
  Boolean(tx.approvalParaf && tx.user?.count) && (await tx.user.count({ where: ACTIVE_PEMARAF })) > 0;

export const findParaf = (tx, type, id) => tx.approvalParaf.findUnique({ where: parafKey(type, id) });

// Paraf yang sudah dibubuhkan. Baris lama (sebelum paraf ganda) hanya punya satu pemaraf_id + signed_at.
export const parafSigners = (paraf) => (Array.isArray(paraf?.signers)
  ? paraf.signers
  : paraf?.signed_at && paraf?.pemaraf_id ? [{ id: paraf.pemaraf_id, signed_at: paraf.signed_at }] : []);

// Dispensasi Kepala/Super Admin dicatat di daftar paraf (bertanda `dispensation`) tetapi bukan paraf: pemeriksaan
// anti-tanda-tangan-sendiri mengabaikannya agar Kepala yang memberi dispensasi tetap dapat mengesahkan/menandatangani.
// Entri lama tanpa penanda dikenali dari nama "[DISPENSASI ...]".
export const isDispensation = (entry) => entry?.dispensation === true
  || String(entry?.name ?? entry?.signed_by?.name ?? '').startsWith('[DISPENSASI');

// Apakah user ini benar-benar membubuhkan paraf (bukan dispensasi). Entri approval: { id }, entri STT: { signed_by: { id } }.
export const hasParafedPersonally = (entries, userId) => Boolean(userId) && entries.some(entry => !isDispensation(entry)
  && [entry?.id, entry?.signed_by?.id, entry?.signer_user_id].includes(userId));

export function assertCanDispense(user) {
  const roles = [...(user?.roles || []), user?.role];
  if (!roles.some(role => ['KEPALA_LPMQ', 'SUPERADMIN'].includes(role)) || user?.isPemaraf) {
    fail(403, 'Hanya Kepala LPMQ (atau Super Admin) yang berhak memberikan dispensasi paraf darurat.');
  }
}

// Ringkasan untuk tampilan: siapa yang sudah memaraf, berapa yang wajib, dan apakah sudah lengkap.
export const parafProgress = (paraf) => {
  const signers = parafSigners(paraf);
  return {
    signers,
    required: paraf?.required_count ?? Math.max(signers.length, 1),
    complete: Boolean(paraf?.signed_at),
    assigned: assignedPemarafIds(paraf),
  };
};

// Pengaju menunjuk minimal 1 Pemaraf aktif yang berbeda (bukan dirinya sendiri). Tanpa akun Pemaraf aktif (gerbang mati) -> null.
export async function resolveDesignatedPemaraf(tx, ids, { excludeUserId } = {}) {
  if (!(await pemarafGateActive(tx))) return null;
  const list = Array.isArray(ids) ? ids : [];
  if (list.length < 1) fail(422, 'Pilih minimal 1 Pemaraf aktif sebelum mengajukan.');
  if (new Set(list).size !== list.length) fail(422, 'Pemaraf yang dipilih harus berbeda.');
  if (excludeUserId && list.includes(excludeUserId)) fail(422, 'Pengaju tidak dapat menunjuk dirinya sendiri sebagai Pemaraf.');
  const found = await tx.user.findMany({ where: { id: { in: list }, ...ACTIVE_PEMARAF }, select: { id: true, name: true } });
  if (found.length !== list.length) fail(422, 'Pemaraf yang dipilih harus akun aktif dengan peran Pemaraf.');
  return found;
}

// Status paraf untuk penunjukan: lengkap bila ada minimal 1 paraf dan setiap Pemaraf ditunjuk yang MASIH AKTIF sudah memaraf.
// Yang memaraf lalu dinonaktifkan tetap dihitung sudah memaraf, tetapi tidak menggantikan yang aktif dan belum memaraf.
// required = |(ditunjuk ∩ aktif) ∪ sudah memaraf|, done = |sudah memaraf ∩ ditunjuk|.
export async function designatedParafStatus(tx, assignedIds, signerIds) {
  const active = new Set((await tx.user.findMany({ where: { id: { in: assignedIds }, ...ACTIVE_PEMARAF }, select: { id: true } })).map(u => u.id));
  const signed = new Set(signerIds.filter(id => assignedIds.includes(id)));
  return {
    required: Math.max(new Set([...active, ...signed]).size, 1),
    done: signed.size,
    complete: signed.size >= 1 && [...active].every(id => signed.has(id)),
  };
}

// Membuka (atau membuka ulang) permohonan paraf untuk Pemaraf yang ditunjuk; paraf lama dihapus.
export async function openParafRequest(tx, type, id, pemarafs, { requested_by_id = null, payload, notify } = {}) {
  const data = {
    assigned_ids: pemarafs.map(p => p.id), required_count: pemarafs.length, signers: [], signed_at: null,
    pemaraf_id: null, requested_by_id, head_approved_at: null, head_approved_by_id: null,
    ...(payload !== undefined ? { payload } : {}),
  };
  await tx.approvalParaf.upsert({ where: parafKey(type, id), create: { subject_type: type, subject_id: id, ...data }, update: data });
  if (notify) {
    await tx.notification.createMany({ data: pemarafs.map(p => ({ user_id: p.id, type: 'PARAF_REQUIRED', ...notify })) });
  }
}

// Keputusan distributor yang masih berjalan: menunggu paraf, atau paraf lengkap tapi belum disahkan Kepala.
// Baris lama tanpa penunjukan (assigned_ids null) yang sudah lengkap sudah langsung dijalankan dahulu.
export const OPEN_DISTRIBUTION_PARAF = {
  subject_type: 'DISTRIBUTOR_REVIEW',
  head_approved_at: null,
  OR: [{ signed_at: null }, { assigned_ids: { not: Prisma.DbNull } }],
};

export const assignedPemarafIds = (paraf) => (Array.isArray(paraf?.assigned_ids) ? paraf.assigned_ids : null);

// Status paraf sebuah baris: dengan penunjukan -> set Pemaraf ditunjuk yang aktif; baris lama tanpa penunjukan -> kuorum jumlah.
async function parafStatusOf(tx, paraf, signerIds = parafSigners(paraf).map(s => s.id)) {
  const assigned = assignedPemarafIds(paraf);
  if (assigned?.length) return designatedParafStatus(tx, assigned, signerIds);
  const active = Math.max(await tx.user.count({ where: ACTIVE_PEMARAF }), 1);
  const required = paraf?.required_count ? Math.min(paraf.required_count, active) : active;
  return { required, done: signerIds.length, complete: signerIds.length >= required };
}

// Mengevaluasi paraf berpenunjukan terhadap Pemaraf aktif saat ini dan MENYIMPAN hasilnya: required_count mengikuti target
// terkini, dan signed_at terisi bila sudah lengkap (mis. Pemaraf yang belum memaraf dinonaktifkan). Baris lama tanpa penunjukan
// hanya dievaluasi. Mengembalikan true bila paraf lengkap.
export async function settleParaf(tx, paraf) {
  if (!paraf) return false;
  if (paraf.signed_at) return true;
  const assigned = assignedPemarafIds(paraf);
  if (!assigned?.length) return (await parafStatusOf(tx, paraf)).complete;
  const status = await designatedParafStatus(tx, assigned, parafSigners(paraf).map(s => s.id));
  if (status.complete || status.required !== paraf.required_count) {
    const data = { required_count: status.required, ...(status.complete ? { signed_at: new Date() } : {}) };
    await tx.approvalParaf.update({ where: { id: paraf.id }, data });
    Object.assign(paraf, data);
  }
  return status.complete;
}

// Dipanggil setelah akun Pemaraf berubah status/peran: menyegarkan target paraf baris terbuka yang menunjuknya dan,
// bila kini lengkap, menyimpannya serta memberi tahu Kepala LPMQ (keputusan distributor).
export async function reconcileApprovalParafs(tx, userId) {
  const rows = (await tx.approvalParaf.findMany({ where: { signed_at: null, assigned_ids: { not: Prisma.DbNull } } }))
    .filter(row => assignedPemarafIds(row)?.includes(userId));
  for (const row of rows) {
    if (!(await settleParaf(tx, row)) || row.subject_type !== 'DISTRIBUTOR_REVIEW') continue;
    const reg = await tx.registration.findUnique({ where: { id: row.subject_id } });
    const heads = await tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'KEPALA_LPMQ' } } } }, select: { id: true } });
    await tx.notification.createMany({ data: heads.map(head => ({
      user_id: head.id, registration_id: row.subject_id, type: 'APPROVAL_REQUEST',
      title: `Keputusan sidang menunggu pengesahan Anda: ${reg?.registration_no || reg?.title || row.subject_id}`,
      payload: { link: `/internal/distributions/monitoring?review=${row.subject_id}` },
    })) });
  }
}

export async function requireParaf(tx, type, id, signingUser = null) {
  if (!(await pemarafGateActive(tx))) return;
  const paraf = await findParaf(tx, type, id);
  const signers = parafSigners(paraf);
  const status = await parafStatusOf(tx, paraf);
  const targetRequired = status.required;
  const isComplete = Boolean(paraf?.signed_at) || status.complete;
  if (isComplete && !paraf?.signed_at) await settleParaf(tx, paraf);

  if (!isComplete) {
    fail(409, `Dokumen ini belum diparaf seluruh Pemaraf yang ditunjuk (${status.done}/${targetRequired}). Persetujuan Kepala LPMQ baru dapat dilakukan setelah seluruh Pemaraf yang ditunjuk membubuhkan paraf.`);
  }

  if (signingUser && hasParafedPersonally(signers, signingUser.id)) {
    fail(403, 'Kepala LPMQ yang menandatangani tidak boleh merupakan Pemaraf yang telah memaraf dokumen ini.');
  }
}

// Satu Pemaraf membubuhkan parafnya. Seluruh Pemaraf yang ditunjuk (dan masih aktif) wajib memaraf dengan urutan bebas,
// masing-masing sekali; signed_at baru terisi saat paraf terakhir masuk sehingga barulah dokumen ke Kepala LPMQ.
export async function addPemarafSignature(tx, type, id, user, req, { create = {} } = {}) {
  if (!user?.isPemaraf) fail(403, 'Hanya akun dengan peran Pemaraf yang dapat membubuhkan paraf.');
  const existing = await findParaf(tx, type, id);
  if (existing?.signed_at || existing?.head_approved_at) fail(409, 'Paraf seluruh Pemaraf sudah lengkap. Dokumen sedang menunggu proses berikutnya.');
  if (existing?.requested_by_id && existing.requested_by_id === user.id) fail(403, 'Pengaju tidak dapat memaraf pengajuannya sendiri.');
  const assigned = assignedPemarafIds(existing);
  if (assigned && !assigned.includes(user.id)) fail(403, 'Anda tidak ditunjuk sebagai Pemaraf untuk dokumen ini.');
  const signers = parafSigners(existing);
  if (signers.some(signer => signer.id === user.id)) {
    fail(409, 'Anda sudah membubuhkan paraf. Menunggu paraf Pemaraf lainnya.');
  }

  // Hitung ulang target paraf berdasarkan Pemaraf yang ditunjuk dan masih aktif saat ini
  const now = new Date();
  const nextSigners = [...signers, { id: user.id, name: user.name, signed_at: now.toISOString() }];
  const { required, complete } = await parafStatusOf(tx, existing, nextSigners.map(s => s.id));
  const data = { signers: nextSigners, required_count: required, pemaraf_id: user.id, signed_at: complete ? now : null };
  const paraf = existing
    ? await tx.approvalParaf.update({ where: { id: existing.id }, data })
    : await tx.approvalParaf.create({ data: { subject_type: type, subject_id: id, ...create, ...data } });
  await audit(tx, user, 'PARAF_APPROVAL', type, id, { pemaraf: user.name, paraf_ke: nextSigners.length, wajib: required }, req);
  return { paraf, complete, signers: nextSigners, required };
}

export async function recordParaf(tx, type, id, user, req) {
  return (await addPemarafSignature(tx, type, id, user, req)).paraf;
}

// Jalur darurat operasional: Kepala LPMQ (sebagai pengesah utama) atau Super Admin dapat memberikan dispensasi paraf bila ada kendala operasional
export async function overrideParafByAdmin(tx, type, id, adminUser, reason, req) {
  assertCanDispense(adminUser);
  if (!reason || reason.trim().length < 10) {
    fail(400, 'Alasan penimpaan paraf darurat wajib diisi (minimal 10 karakter).');
  }
  const now = new Date();
  const existing = await findParaf(tx, type, id);
  const signers = parafSigners(existing);
  const actorRoleLabel = adminUser?.roles?.includes('KEPALA_LPMQ') ? 'KEPALA LPMQ' : 'SUPERADMIN';
  const nextSigners = [
    ...signers,
    {
      id: adminUser.id,
      name: `[DISPENSASI ${actorRoleLabel}] ${adminUser.name}`,
      signed_at: now.toISOString(),
      reason: reason.trim(),
      dispensation: true,
    },
  ];
  const data = {
    signers: nextSigners,
    required_count: nextSigners.length,
    pemaraf_id: adminUser.id,
    signed_at: now,
  };
  const paraf = existing
    ? await tx.approvalParaf.update({ where: { id: existing.id }, data })
    : await tx.approvalParaf.create({ data: { subject_type: type, subject_id: id, ...data } });
  await audit(tx, adminUser, 'OVERRIDE_PARAF_EMERGENCY', type, id, {
    reason: reason.trim(),
    paraf_sebelumnya: signers.length,
  }, req);
  return { paraf, complete: true, signers: nextSigners, required: nextSigners.length };
}

// Dokumen yang dikembalikan/diubah harus diparaf ulang.
export const clearParaf = async (tx, type, id) => {
  if (tx.approvalParaf) await tx.approvalParaf.deleteMany({ where: { subject_type: type, subject_id: id } });
};
