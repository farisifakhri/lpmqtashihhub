import { z } from 'zod';
import { ALLOWED_IDLE_MINUTES } from '../services/session-policy.service.js';

const ROLES = [
  'SUPERADMIN', 'ADMIN_INTERNAL', 'PENERBIT', 'VERIFIKATOR', 'DISTRIBUTOR',
  'PENTASHIH', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'PENANDATANGAN', 'PEMARAF',
];

const idleMinutes = z.coerce.number().int().refine((value) => ALLOWED_IDLE_MINUTES.includes(value), {
  message: `Batas waktu diam harus salah satu dari ${ALLOWED_IDLE_MINUTES.join(', ')} menit.`,
});

export const setIdlePolicySchema = {
  body: z.object({
    // null / tidak dikirim = nilai umum untuk semua peran tanpa aturan sendiri.
    role: z.enum(ROLES).nullable().optional(),
    idle_minutes: idleMinutes,
  }).strict(),
};

export const idlePolicyRoleSchema = {
  params: z.object({ role: z.enum(ROLES, { errorMap: () => ({ message: 'Peran tidak dikenal.' }) }) }),
};
