import { prisma } from '../config/database.js';
import { fail, audit } from './workflow-utils.js';
import { getNipSearchVariants, normalizeSearch } from '../utils/search.js';

// -------------------------------------------------------------
// 1. KATEGORI MUSHAF (MUSHAF CATEGORIES)
// -------------------------------------------------------------

export const getCategories = async (options = {}) => {
  const { include_inactive = false, status } = options;
  const where = {};
  if (status) {
    where.status = status;
  } else if (!include_inactive) {
    where.status = 'ACTIVE';
  }

  return await prisma.mushafCategory.findMany({
    where,
    orderBy: { display_order: 'asc' },
    include: {
      _count: {
        select: { service_types: true },
      },
    },
  });
};

export const getCategoryById = async (id) => {
  const category = await prisma.mushafCategory.findUnique({
    where: { id },
    include: {
      _count: {
        select: { service_types: true },
      },
    },
  });

  if (!category) {
    fail(404, 'Kategori naskah tidak ditemukan.');
  }

  return category;
};

export const createCategory = async (data) => {
  const existing = await prisma.mushafCategory.findUnique({
    where: { code: data.code.trim().toUpperCase() },
  });

  if (existing) {
    fail(409, `Kategori dengan kode "${data.code}" sudah ada.`);
  }

  return await prisma.mushafCategory.create({
    data: {
      code: data.code.trim().toUpperCase(),
      name: data.name.trim(),
      display_order: data.display_order ?? 0,
      status: data.status || 'ACTIVE',
    },
  });
};

export const updateCategory = async (id, data) => {
  const category = await prisma.mushafCategory.findUnique({ where: { id } });
  if (!category) {
    fail(404, 'Kategori naskah tidak ditemukan.');
  }

  if (data.code && data.code.trim().toUpperCase() !== category.code) {
    const existing = await prisma.mushafCategory.findUnique({
      where: { code: data.code.trim().toUpperCase() },
    });
    if (existing) {
      fail(409, `Kategori dengan kode "${data.code}" sudah digunakan.`);
    }
  }

  return await prisma.mushafCategory.update({
    where: { id },
    data: {
      ...(data.code && { code: data.code.trim().toUpperCase() }),
      ...(data.name && { name: data.name.trim() }),
      ...(data.display_order !== undefined && { display_order: data.display_order }),
      ...(data.status && { status: data.status }),
    },
  });
};

export const deleteCategory = async (id) => {
  const category = await prisma.mushafCategory.findUnique({ where: { id } });
  if (!category) {
    fail(404, 'Kategori naskah tidak ditemukan.');
  }

  const activeServices = await prisma.serviceType.count({
    where: { category_id: id, status: 'ACTIVE' },
  });

  if (activeServices > 0) {
    fail(400, `Kategori tidak dapat dinonaktifkan karena masih memiliki ${activeServices} jenis layanan aktif.`);
  }

  return await prisma.mushafCategory.update({
    where: { id },
    data: { status: 'INACTIVE' },
  });
};

// -------------------------------------------------------------
// 2. PROFIL LAYANAN & TARIF (SERVICE TYPES)
// -------------------------------------------------------------

export const getServiceTypes = async (filters = {}) => {
  let categoryId = typeof filters === 'string' ? filters : filters.category_id || filters.categoryId;
  const status = typeof filters === 'object' ? filters.status : null;
  const includeInactive = typeof filters === 'object' && (filters.include_inactive === true || filters.include_inactive === 'true');
  const search = typeof filters === 'object' ? normalizeSearch(filters.search) : '';
  const serviceKind = typeof filters === 'object' ? filters.service_kind : null;

  const where = {};
  if (status) {
    where.status = status;
  } else if (!includeInactive) {
    where.status = 'ACTIVE';
  }

  if (categoryId) {
    where.category_id = categoryId;
  }

  if (serviceKind) {
    where.service_kind = serviceKind;
  }

  if (search) {
    where.OR = [
      { name: { contains: search } },
      { description: { contains: search } },
      { category: { name: { contains: search } } },
    ];
  }

  return await prisma.serviceType.findMany({
    where,
    include: {
      category: {
        select: { id: true, code: true, name: true },
      },
    },
    orderBy: { name: 'asc' },
  });
};

export const getServiceTypeById = async (id) => {
  const serviceType = await prisma.serviceType.findUnique({
    where: { id },
    include: {
      category: {
        select: { id: true, code: true, name: true },
      },
    },
  });

  if (!serviceType) {
    fail(404, 'Jenis layanan pentashihan tidak ditemukan.');
  }

  return serviceType;
};

export const resolveCategory = async (categoryIdOrName) => {
  if (!categoryIdOrName) return null;
  let category = await prisma.mushafCategory.findFirst({
    where: {
      OR: [
        { id: categoryIdOrName },
        { code: categoryIdOrName },
        { name: categoryIdOrName },
      ],
    },
  });
  return category;
};

export const createServiceType = async (data) => {
  const categoryIdentifier = data.category_id || data.category;
  const category = await resolveCategory(categoryIdentifier);

  if (!category) {
    fail(404, 'Kategori naskah tidak ditemukan.');
  }

  const existing = await prisma.serviceType.findFirst({
    where: {
      category_id: category.id,
      name: data.name.trim(),
      status: 'ACTIVE',
    },
  });

  if (existing) {
    fail(409, `Jenis layanan "${data.name}" sudah terdaftar aktif pada kategori ini.`);
  }

  let serviceKind = data.service_kind || 'CETAK';
  if (!data.service_kind) {
    if (category.code === 'MAV' || category.name.toLowerCase().includes('audio')) {
      serviceKind = 'AUDIO_VISUAL';
    } else if (category.code === 'MD' || category.name.toLowerCase().includes('digital')) {
      serviceKind = 'DIGITAL';
    } else if (data.name.toLowerCase().includes('braille')) {
      serviceKind = 'BRAILLE';
    }
  }

  const baseFee = data.base_fee !== undefined ? data.base_fee : (data.baseCost ?? 0);
  const feeUnit = data.fee_unit || data.unitLabel || 'PER_STT';
  const durationInitial = data.duration_initial !== undefined ? data.duration_initial : (data.baseDurationDays ?? 15);
  const durationRevision = data.duration_revision !== undefined ? data.duration_revision : (data.revisionDurationDays ?? 7);
  const durationDummy = data.duration_dummy !== undefined ? data.duration_dummy : (data.dummyDurationDays ?? 3);

  return await prisma.serviceType.create({
    data: {
      category_id: category.id,
      name: data.name.trim(),
      service_kind: serviceKind,
      base_fee: baseFee,
      fee_unit: feeUnit,
      duration_initial: durationInitial,
      duration_revision: durationRevision,
      duration_dummy: durationDummy,
      status: data.status || 'ACTIVE',
    },
    include: {
      category: {
        select: { id: true, code: true, name: true },
      },
    },
  });
};

export const updateServiceType = async (id, data) => {
  const current = await prisma.serviceType.findUnique({ where: { id } });
  if (!current) {
    fail(404, 'Jenis layanan pentashihan tidak ditemukan.');
  }

  let categoryId = current.category_id;
  if (data.category_id || data.category) {
    const category = await resolveCategory(data.category_id || data.category);
    if (!category) {
      fail(404, 'Kategori naskah tidak ditemukan.');
    }
    categoryId = category.id;
  }

  const baseFee = data.base_fee !== undefined ? data.base_fee : data.baseCost;
  const feeUnit = data.fee_unit || data.unitLabel;
  const durationInitial = data.duration_initial !== undefined ? data.duration_initial : data.baseDurationDays;
  const durationRevision = data.duration_revision !== undefined ? data.duration_revision : data.revisionDurationDays;
  const durationDummy = data.duration_dummy !== undefined ? data.duration_dummy : data.dummyDurationDays;

  return await prisma.serviceType.update({
    where: { id },
    data: {
      ...(categoryId && { category_id: categoryId }),
      ...(data.name && { name: data.name.trim() }),
      ...(data.service_kind && { service_kind: data.service_kind }),
      ...(baseFee !== undefined && { base_fee: baseFee }),
      ...(feeUnit && { fee_unit: feeUnit }),
      ...(durationInitial !== undefined && { duration_initial: durationInitial }),
      ...(durationRevision !== undefined && { duration_revision: durationRevision }),
      ...(durationDummy !== undefined && { duration_dummy: durationDummy }),
      ...(data.status && { status: data.status }),
    },
    include: {
      category: {
        select: { id: true, code: true, name: true },
      },
    },
  });
};

export const deleteServiceType = async (id) => {
  const current = await prisma.serviceType.findUnique({ where: { id } });
  if (!current) {
    fail(404, 'Jenis layanan pentashihan tidak ditemukan.');
  }

  return await prisma.serviceType.update({
    where: { id },
    data: { status: 'INACTIVE' },
    include: {
      category: {
        select: { id: true, code: true, name: true },
      },
    },
  });
};

// -------------------------------------------------------------
// 3. LAYANAN TAMBAHAN (SERVICE ADDONS)
// -------------------------------------------------------------

export const getAddons = async (options = {}) => {
  const { include_inactive = false, status } = options;
  const where = {};
  if (status) {
    where.status = status;
  } else if (!include_inactive) {
    where.status = 'ACTIVE';
  }

  return await prisma.serviceAddon.findMany({
    where,
    orderBy: { code: 'asc' },
  });
};

export const getAddonById = async (id) => {
  const addon = await prisma.serviceAddon.findUnique({ where: { id } });
  if (!addon) {
    fail(404, 'Layanan tambahan (addon) tidak ditemukan.');
  }
  return addon;
};

export const createAddon = async (data) => {
  const existing = await prisma.serviceAddon.findUnique({
    where: { code: data.code.trim().toUpperCase() },
  });

  if (existing) {
    fail(409, `Addon dengan kode "${data.code}" sudah terdaftar.`);
  }

  return await prisma.serviceAddon.create({
    data: {
      code: data.code.trim().toUpperCase(),
      name: data.name.trim(),
      fee: data.fee ?? 0,
      status: data.status || 'ACTIVE',
    },
  });
};

export const updateAddon = async (id, data) => {
  const current = await prisma.serviceAddon.findUnique({ where: { id } });
  if (!current) {
    fail(404, 'Layanan tambahan (addon) tidak ditemukan.');
  }

  if (data.code && data.code.trim().toUpperCase() !== current.code) {
    const existing = await prisma.serviceAddon.findUnique({
      where: { code: data.code.trim().toUpperCase() },
    });
    if (existing) {
      fail(409, `Addon dengan kode "${data.code}" sudah digunakan.`);
    }
  }

  return await prisma.serviceAddon.update({
    where: { id },
    data: {
      ...(data.code && { code: data.code.trim().toUpperCase() }),
      ...(data.name && { name: data.name.trim() }),
      ...(data.fee !== undefined && { fee: data.fee }),
      ...(data.status && { status: data.status }),
    },
  });
};

export const deleteAddon = async (id) => {
  const current = await prisma.serviceAddon.findUnique({ where: { id } });
  if (!current) {
    fail(404, 'Layanan tambahan (addon) tidak ditemukan.');
  }

  return await prisma.serviceAddon.update({
    where: { id },
    data: { status: 'INACTIVE' },
  });
};

// -------------------------------------------------------------
// 4. TIM DISTRIBUSI (DISTRIBUTION TEAMS)
// -------------------------------------------------------------

export const getDistributionTeams = async ({ include_inactive } = {}) => {
  return await prisma.distributionTeam.findMany({
    where: include_inactive === 'true' ? {} : { status: 'ACTIVE' },
    include: {
      leader: { select: { id: true, name: true, nip: true } },
      members: {
        where: { status: 'ACTIVE' },
        include: {
          user: { select: { id: true, name: true, nip: true, status: true, roles: { select: { role: { select: { code: true } } } } } },
        },
      },
    },
    orderBy: [{ year: 'desc' }, { name: 'asc' }],
  });
};

// Anggota kelompok wajib akun aktif berperan PENTASHIH (sama dengan syarat di penugasan).
const assertPentashihUsers = async (tx, ids) => {
  if (!ids.length) return;
  const count = await tx.user.count({
    where: { id: { in: ids }, status: 'ACTIVE', roles: { some: { role: { code: 'PENTASHIH' } } } },
  });
  if (count !== ids.length) fail(422, 'Anggota kelompok harus akun aktif dengan peran PENTASHIH.');
};

// Anggota yang dikeluarkan dinonaktifkan (bukan dihapus) agar riwayat keanggotaan tetap ada.
const syncTeamMembers = async (tx, teamId, memberIds) => {
  await tx.teamMember.updateMany({
    where: { team_id: teamId, user_id: { notIn: memberIds } },
    data: { status: 'INACTIVE' },
  });
  for (const user_id of memberIds) {
    await tx.teamMember.upsert({
      where: { team_id_user_id: { team_id: teamId, user_id } },
      update: { status: 'ACTIVE' },
      create: { team_id: teamId, user_id, role_in_team: 'PENTASHIH' },
    });
  }
};

const teamFields = (data) => {
  const out = {};
  for (const key of ['name', 'decree_no', 'year', 'leader_user_id', 'active_from', 'active_to', 'status']) {
    if (data[key] !== undefined) out[key] = data[key];
  }
  return out;
};

export const createDistributionTeam = async (data, user, req = null) => prisma.$transaction(async (tx) => {
  const memberIds = [...new Set(data.member_ids || [])];
  await assertPentashihUsers(tx, memberIds);
  const team = await tx.distributionTeam.create({ data: teamFields(data) });
  await syncTeamMembers(tx, team.id, memberIds);
  await audit(tx, user, 'CREATE_DISTRIBUTION_TEAM', 'DistributionTeam', team.id, { ...team, member_ids: memberIds }, req, null);
  return team;
});

export const updateDistributionTeam = async (id, data, user, req = null) => prisma.$transaction(async (tx) => {
  const current = await tx.distributionTeam.findUnique({ where: { id }, include: { members: { where: { status: 'ACTIVE' } } } });
  if (!current) fail(404, 'Kelompok tim pentashih tidak ditemukan.');
  const team = await tx.distributionTeam.update({ where: { id }, data: teamFields(data) });
  let memberIds = current.members.map(m => m.user_id);
  if (data.member_ids) {
    memberIds = [...new Set(data.member_ids)];
    await assertPentashihUsers(tx, memberIds);
    await syncTeamMembers(tx, id, memberIds);
  }
  await audit(tx, user, 'UPDATE_DISTRIBUTION_TEAM', 'DistributionTeam', id, { ...team, member_ids: memberIds }, req,
    { ...current, members: undefined, member_ids: current.members.map(m => m.user_id) });
  return team;
});

// Hanya kelompok Nonaktif yang boleh dihapus agar kelompok yang sedang dipakai distributor tidak hilang.
// Penugasan lama tetap ada; team_id-nya di-set null oleh relasi onDelete: SetNull.
export const deleteDistributionTeam = async (id, user, req = null) => prisma.$transaction(async (tx) => {
  const current = await tx.distributionTeam.findUnique({ where: { id }, include: { _count: { select: { assignments: true } } } });
  if (!current) fail(404, 'Kelompok tim pentashih tidak ditemukan.');
  if (current.status === 'ACTIVE') fail(422, 'Nonaktifkan kelompok terlebih dahulu sebelum menghapus.');
  await tx.distributionTeam.delete({ where: { id } });
  await audit(tx, user, 'DELETE_DISTRIBUTION_TEAM', 'DistributionTeam', id, { assignments_detached: current._count.assignments }, req,
    { ...current, _count: undefined });
  return { id };
});

export const getPentashihCandidates = async ({ search, team_id } = {}) => {
  const where = {
    status: 'ACTIVE',
    roles: {
      some: {
        role: { code: 'PENTASHIH' },
      },
    },
  };

  const q = normalizeSearch(search);
  if (q) {
    where.OR = [
      { name: { contains: q } },
      ...getNipSearchVariants(q).map((variant) => ({ nip: { contains: variant } })),
      { email: { contains: q } },
      { team_memberships: { some: { team: { name: { contains: q } } } } },
    ];
  }

  if (team_id) {
    where.team_memberships = {
      some: {
        team_id,
        status: 'ACTIVE',
      },
    };
  }

  const users = await prisma.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      nip: true,
      email: true,
      status: true,
      team_memberships: {
        where: { status: 'ACTIVE' },
        select: {
          role_in_team: true,
          team: {
            select: {
              id: true,
              name: true,
              decree_no: true,
            },
          },
        },
      },
      assignments: {
        where: {
          status: { in: ['ASSIGNED', 'IN_PROGRESS', 'OVERDUE'] },
        },
        select: { id: true, registration_id: true, registration: { select: { registration_no: true, title: true } } },
      },
    },
    orderBy: { name: 'asc' },
  });

  return users.map(u => ({
    id: u.id,
    name: u.name,
    nip: u.nip,
    email: u.email,
    status: u.status,
    active_assignments_count: u.assignments ? u.assignments.length : 0,
    // Naskah yang sedang ditashih; dialog penugasan mengabaikan naskah yang sedang dibuka.
    active_registrations: [...new Map((u.assignments || []).map(a => [a.registration_id, { id: a.registration_id, registration_no: a.registration?.registration_no || `"${a.registration?.title || 'naskah lain'}"` }])).values()],
    teams: (u.team_memberships || []).map(tm => ({
      id: tm.team.id,
      name: tm.team.name,
      decree_no: tm.team.decree_no,
      role_in_team: tm.role_in_team,
    })),
  }));
};

export const listJenisNaskahItems = async (options = {}) => {
  const includeInactive = options.include_inactive === true || options.include_inactive === 'true';
  const status = options.status;
  const where = {};
  if (status) where.status = status;
  else if (!includeInactive) where.status = 'ACTIVE';
  return await prisma.jenisNaskahItem.findMany({
    where,
    orderBy: [{ group_number: 'asc' }, { sort_order: 'asc' }, { id: 'asc' }],
  });
};

// Peran item mengikuti kategorinya: jenis naskah (1) & media (2) = DASAR, fitur tambahan (3) = TAMBAHAN.
// Media penerbitan tidak bertarif dan tidak ber-SLA, jadi tarifnya selalu disimpan 0.
const JENIS_NASKAH_MEDIA_GROUP = 2;
const roleForGroup = (groupNumber) => (Number(groupNumber) === 3 ? 'TAMBAHAN' : 'DASAR');
const requiresDasarSla = (groupNumber) => roleForGroup(groupNumber) === 'DASAR' && Number(groupNumber) !== JENIS_NASKAH_MEDIA_GROUP;

export const createJenisNaskahItem = async (data, user = null, req = null) => {
  const groupNumber = data.group_number ?? data.category ?? 1;
  const role = roleForGroup(groupNumber);
  const isMedia = Number(groupNumber) === JENIS_NASKAH_MEDIA_GROUP;
  const lastInGroup = await prisma.jenisNaskahItem.findFirst({
    where: { group_number: groupNumber },
    orderBy: [{ sort_order: 'desc' }, { id: 'desc' }],
    select: { sort_order: true },
  });
  const baseCode = data.code?.trim().toUpperCase() ||
    data.name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Z0-9]+/gi, '_').replace(/^_+|_+$/g, '').toUpperCase();
  if (!baseCode) {
    fail(422, 'Kode item jenis naskah tidak dapat dibuat.');
  }
  const existing = await prisma.jenisNaskahItem.findUnique({ where: { code: baseCode } });
  if (existing) {
    fail(409, `Kode item "${baseCode}" sudah digunakan.`);
  }
  if (requiresDasarSla(groupNumber) && [data.duration_initial, data.duration_revision, data.duration_dummy].some(value => value === 0)) {
    fail(422, 'SLA item dasar minimal 1 hari kerja.');
  }
  return prisma.$transaction(async (tx) => {
    const item = await tx.jenisNaskahItem.create({
      data: {
        code: baseCode,
        name: data.name.trim(),
        group_number: groupNumber,
        sort_order: data.sort_order ?? ((lastInGroup?.sort_order ?? -1) + 1),
        role,
        service_kind: data.service_kind || 'CETAK',
        unit_fee_rate: data.unit_fee_rate ?? 1,
        fee_per_unit: isMedia ? 0 : (data.fee_per_unit ?? 0),
        duration_initial: data.duration_initial ?? 15,
        duration_revision: data.duration_revision ?? 7,
        duration_dummy: data.duration_dummy ?? 3,
        status: data.status || 'ACTIVE',
      },
    });
    await audit(tx, user, 'CREATE_JENIS_NASKAH_ITEM', 'JenisNaskahItem', item.id, item, req, null);
    return item;
  });
};

export const updateJenisNaskahItem = async (id, data, user = null, req = null) => {
  const current = await prisma.jenisNaskahItem.findUnique({ where: { id } });
  if (!current) {
    fail(404, 'Item jenis naskah tidak ditemukan.');
  }
  // SLA item dasar adalah durasi mutlak, jadi tidak boleh 0 hari kerja (kecuali media yang tidak ber-SLA).
  const effectiveGroup = data.group_number ?? data.category ?? current.group_number;
  const effectiveRole = roleForGroup(effectiveGroup);
  const isMedia = Number(effectiveGroup) === JENIS_NASKAH_MEDIA_GROUP;
  if (requiresDasarSla(effectiveGroup) && ['duration_initial', 'duration_revision', 'duration_dummy'].some(key => data[key] === 0)) {
    fail(422, 'SLA item dasar minimal 1 hari kerja.');
  }
  if (data.code && data.code.trim().toUpperCase() !== current.code) {
    const existing = await prisma.jenisNaskahItem.findUnique({ where: { code: data.code.trim().toUpperCase() } });
    if (existing) fail(409, `Kode item "${data.code.trim().toUpperCase()}" sudah digunakan.`);
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.jenisNaskahItem.update({
      where: { id },
      data: {
        ...(data.code && { code: data.code.trim().toUpperCase() }),
        ...(data.name && { name: data.name.trim() }),
        ...((data.group_number !== undefined || data.category !== undefined) && {
          group_number: data.group_number ?? data.category,
        }),
        ...(data.sort_order !== undefined && { sort_order: data.sort_order }),
        ...(effectiveRole !== current.role || data.role ? { role: effectiveRole } : {}),
        ...(data.service_kind && { service_kind: data.service_kind }),
        ...(data.unit_fee_rate !== undefined && { unit_fee_rate: data.unit_fee_rate }),
        ...(isMedia ? { fee_per_unit: 0 } : data.fee_per_unit !== undefined ? { fee_per_unit: data.fee_per_unit } : {}),
        ...(data.duration_initial !== undefined && { duration_initial: data.duration_initial }),
        ...(data.duration_revision !== undefined && { duration_revision: data.duration_revision }),
        ...(data.duration_dummy !== undefined && { duration_dummy: data.duration_dummy }),
        ...(data.status && { status: data.status }),
      },
    });
    await audit(tx, user, 'UPDATE_JENIS_NASKAH_ITEM', 'JenisNaskahItem', id, updated, req, current);
    return updated;
  });
};

export const deleteJenisNaskahItem = async (id, user = null, req = null) => {
  const current = await prisma.jenisNaskahItem.findUnique({ where: { id } });
  if (!current) fail(404, 'Item jenis naskah tidak ditemukan.');
  return prisma.$transaction(async (tx) => {
    const item = await tx.jenisNaskahItem.update({
      where: { id },
      data: { status: 'INACTIVE' },
    });
    await audit(tx, user, 'DEACTIVATE_JENIS_NASKAH_ITEM', 'JenisNaskahItem', id, item, req, current);
    return item;
  });
};

// Hapus permanen hanya untuk item yang belum pernah dipakai naskah; yang sudah dipakai cukup dinonaktifkan agar riwayat tarif tetap utuh.
export const removeJenisNaskahItem = async (id, user = null, req = null) => {
  const current = await prisma.jenisNaskahItem.findUnique({ where: { id } });
  if (!current) fail(404, 'Item jenis naskah tidak ditemukan.');
  return prisma.$transaction(async (tx) => {
    const used = await tx.manuscriptItem.count({ where: { item_id: id } });
    if (used > 0) {
      fail(409, `${current.name} sudah dipakai pada ${used} naskah sehingga tidak dapat dihapus. Gunakan Nonaktifkan.`);
    }
    await tx.jenisNaskahItem.delete({ where: { id } });
    await audit(tx, user, 'DELETE_JENIS_NASKAH_ITEM', 'JenisNaskahItem', id, null, req, current);
    return current;
  });
};

export const reorderJenisNaskahItems = async (orderedIds, user = null, req = null) => {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    fail(422, 'Daftar urutan item wajib diisi.');
  }

  return prisma.$transaction(async (tx) => {
    const items = await tx.jenisNaskahItem.findMany({
      where: { id: { in: orderedIds } },
      select: { id: true, group_number: true, sort_order: true },
    });
    if (items.length !== orderedIds.length) {
      fail(404, 'Ada item jenis naskah yang tidak ditemukan.');
    }

    const groupNumbers = new Set(items.map((item) => item.group_number));
    if (groupNumbers.size !== 1) {
      fail(422, 'Urutan hanya boleh diubah dalam satu kategori.');
    }

    await Promise.all(orderedIds.map((id, index) =>
      tx.jenisNaskahItem.update({
        where: { id },
        data: { sort_order: index },
      })
    ));

    const groupNumber = [...groupNumbers][0];
    const updated = await tx.jenisNaskahItem.findMany({
      where: { group_number: groupNumber },
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
    });
    await audit(tx, user, 'REORDER_JENIS_NASKAH_ITEMS', 'JenisNaskahItem', String(groupNumber), {
      ordered_ids: orderedIds,
    }, req, null);
    return updated;
  });
};

export default {
  getCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
  getServiceTypes,
  getServiceTypeById,
  createServiceType,
  updateServiceType,
  deleteServiceType,
  getAddons,
  getAddonById,
  createAddon,
  updateAddon,
  deleteAddon,
  getDistributionTeams,
  createDistributionTeam,
  updateDistributionTeam,
  deleteDistributionTeam,
  getPentashihCandidates,
  listJenisNaskahItems,
  createJenisNaskahItem,
  updateJenisNaskahItem,
  deleteJenisNaskahItem,
  reorderJenisNaskahItems,
};
