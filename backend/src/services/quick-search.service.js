import { prisma } from '../config/database.js';
import { appendSearchFilter, normalizeSearch } from '../utils/search.js';
import { fail } from './workflow-utils.js';

const INTERNAL_FULL_ROLES = new Set(['ADMIN_INTERNAL', 'SUPERADMIN', 'KEPALA_LPMQ', 'PEMARAF']);
const ALLOWED_SEARCH_ROLES = new Set([
  'PENERBIT',
  'VERIFIKATOR',
  'PENTASHIH',
  'DISTRIBUTOR',
  'DOKUMENTATOR',
  'KEPALA_LPMQ',
  'PEMARAF',
  'ADMIN_INTERNAL',
  'SUPERADMIN',
]);

/**
 * Menyusun klausa `where` Prisma untuk quick-search registrasi sesuai peran yang SEDANG AKTIF (`activeRole`),
 * bukan gabungan seluruh peran pada akun multi-role.
 */
export function buildQuickSearchWhere(activeRole, user, query) {
  if (!ALLOWED_SEARCH_ROLES.has(activeRole)) {
    fail(403, 'Peran aktif Anda tidak memiliki akses pencarian naskah.');
  }

  let where = {};
  if (activeRole === 'PENERBIT') {
    if (!user?.publisherId) {
      fail(403, 'Akun Anda belum terhubung ke penerbit. Hubungi pengelola layanan.');
    }
    where = { publisher_id: user.publisherId };
  } else if (activeRole === 'VERIFIKATOR') {
    where = {
      OR: [
        { core_verifier_id: user.id },
        { verification_assignments: { some: { verifier_id: user.id } } },
      ],
    };
  } else if (activeRole === 'PENTASHIH') {
    where = {
      assignments: { some: { assignee_id: user.id } },
    };
  } else if (activeRole === 'DISTRIBUTOR') {
    where = {
      OR: [
        { core_distributor_id: user.id },
        { physical_handovers: { some: { to_user_id: user.id } } },
      ],
    };
  } else if (activeRole === 'DOKUMENTATOR') {
    where = { core_documenter_id: user.id };
  } else if (INTERNAL_FULL_ROLES.has(activeRole)) {
    where = {};
  }

  const isPublisher = activeRole === 'PENERBIT';
  appendSearchFilter(where, query, (cleanQ) => [
    { registration_no: { contains: cleanQ } },
    { title: { contains: cleanQ } },
    ...(!isPublisher ? [{ publisher: { legal_name: { contains: cleanQ } } }] : []),
    { service_type: { name: { contains: cleanQ } } },
  ]);

  return where;
}

/**
 * Menentukan rute tujuan yang valid dan bebas 403/404 berdasarkan peran aktif serta status naskah.
 */
export function resolveQuickSearchTargetPath(activeRole, reg, user) {
  const searchKey = reg.registration_no || reg.title || reg.id;
  const encodedSearch = encodeURIComponent(searchKey);
  const latestVerification = reg.verification_assignments?.[0] || null;
  const latestTashih = reg.assignments?.[0] || null;

  if (activeRole === 'PENERBIT') {
    return `/publisher/registrations/${reg.id}`;
  }

  if (activeRole === 'VERIFIKATOR') {
    if (latestVerification?.id && (latestVerification.verifier_id === user?.id || reg.core_verifier_id === user?.id)) {
      return `/internal/verifications/${latestVerification.id}`;
    }
    return `/internal/verifications?search=${encodedSearch}`;
  }

  if (activeRole === 'PENTASHIH') {
    let tabParam = '';
    if (latestTashih?.status === 'COMPLETED') {
      tabParam = '&tab=COMPLETED';
    } else if (['REVISION', 'DUMMY'].includes(latestTashih?.stage)) {
      tabParam = '&tab=REVISION';
    }
    return `/internal/tashih?search=${encodedSearch}${tabParam}`;
  }

  if (activeRole === 'DISTRIBUTOR') {
    if (reg.status === 'WAITING_DISTRIBUTOR_RECEIPT') {
      return `/internal/distributions?stage=HANDOVER&search=${encodedSearch}`;
    }
    if (reg.status === 'READY_FOR_STT') {
      return `/internal/distributions?stage=STT_LIFECYCLE&search=${encodedSearch}`;
    }
    if (['DOCUMENTATION_IN_PROGRESS', 'COMPLETED'].includes(reg.status)) {
      return `/internal/archive?id=${reg.id}`;
    }
    return `/internal/distributions?stage=MONITORING&search=${encodedSearch}`;
  }

  if (activeRole === 'DOKUMENTATOR') {
    return `/internal/documents?id=${reg.id}`;
  }

  if (activeRole === 'KEPALA_LPMQ' || activeRole === 'PEMARAF') {
    if (reg.status === 'WAITING_VERIFICATION_APPROVAL' && latestVerification?.id) {
      return `/internal/verifications/${latestVerification.id}`;
    }
    return `/internal/archive?id=${reg.id}`;
  }

  if (activeRole === 'ADMIN_INTERNAL') {
    if (reg.status === 'READY_FOR_VERIFICATION') {
      return reg.physical_master_intake?.status === 'RECEIVED'
        ? `/internal/verifications?tab=NEED_ASSIGNMENT&search=${encodedSearch}`
        : `/internal/master-intake?search=${encodedSearch}`;
    }
    if (
      latestVerification?.id &&
      ['VERIFICATION_ASSIGNED', 'IN_VERIFICATION', 'WAITING_VERIFICATION_APPROVAL', 'VERIFICATION_APPROVED'].includes(reg.status)
    ) {
      return `/internal/verifications/${latestVerification.id}`;
    }
    return `/internal/archive?id=${reg.id}`;
  }

  // SUPERADMIN
  if (reg.status === 'READY_FOR_VERIFICATION') {
    return reg.physical_master_intake?.status === 'RECEIVED'
      ? `/internal/verifications?tab=NEED_ASSIGNMENT&search=${encodedSearch}`
      : `/internal/master-intake?search=${encodedSearch}`;
  }
  if (
    latestVerification?.id &&
    ['VERIFICATION_ASSIGNED', 'IN_VERIFICATION', 'WAITING_VERIFICATION_APPROVAL', 'VERIFICATION_APPROVED'].includes(reg.status)
  ) {
    return `/internal/verifications/${latestVerification.id}`;
  }
  if (['AWAITING_PAYMENT', 'PAYMENT_VERIFICATION'].includes(reg.status)) {
    return `/internal/payments?search=${encodedSearch}`;
  }
  return `/internal/archive?id=${reg.id}`;
}

export async function quickSearchRegistrations({ user, activeRole, query, limit = 8 }) {
  const cleanQ = normalizeSearch(query);
  if (cleanQ.length < 2) {
    return [];
  }

  const resolvedRole = activeRole || user?.activeRole || user?.roles?.[0] || '';
  const where = buildQuickSearchWhere(resolvedRole, user, cleanQ);
  const take = Math.min(20, Math.max(1, Number(limit) || 8));

  const includeVerification = ['VERIFIKATOR', 'ADMIN_INTERNAL', 'SUPERADMIN', 'KEPALA_LPMQ', 'PEMARAF'].includes(resolvedRole);
  const includeIntake = ['ADMIN_INTERNAL', 'SUPERADMIN'].includes(resolvedRole);
  const includeTashih = resolvedRole === 'PENTASHIH';

  const items = await prisma.registration.findMany({
    where,
    take,
    orderBy: [{ updated_at: 'desc' }, { created_at: 'desc' }],
    select: {
      id: true,
      registration_no: true,
      title: true,
      status: true,
      core_verifier_id: true,
      publisher: { select: { id: true, legal_name: true } },
      ...(includeVerification ? {
        verification_assignments: {
          take: 1,
          orderBy: { assigned_at: 'desc' },
          select: { id: true, verifier_id: true, status: true },
        },
      } : {}),
      ...(includeIntake ? {
        physical_master_intake: { select: { status: true } },
      } : {}),
      ...(includeTashih ? {
        assignments: {
          where: { assignee_id: user.id },
          take: 1,
          orderBy: { created_at: 'desc' },
          select: { id: true, stage: true, status: true },
        },
      } : {}),
    },
  });

  const isPublisher = resolvedRole === 'PENERBIT';
  return items.map((reg) => ({
    id: reg.id,
    registration_no: reg.registration_no,
    title: reg.title,
    status: reg.status,
    publisher_name: isPublisher ? null : (reg.publisher?.legal_name || null),
    target_path: resolveQuickSearchTargetPath(resolvedRole, reg, user),
  }));
}
