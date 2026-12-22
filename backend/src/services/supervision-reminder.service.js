// Proses terjadwal pembinaan & pengawasan. Aman dijalankan berulang: tiap pengingat ditandai per hari atau per ambang.
import { prisma } from '../config/database.js';
import { dayOf, notify, toDate, todayWib } from './supervision-shared.js';
import { verifierIds } from './supervision-finding.service.js';
import { audit } from './workflow-utils.js';

const DAY = 86_400_000;
const SYSTEM = { id: null };
const FINDING_REMINDER_DAYS = 3;
export const STT_THRESHOLDS = [7, 30, 90];

/** Ambang peringatan terdekat (7/30/90) untuk sisa hari masa berlaku; null bila belum perlu atau sudah habis. */
export const sttThreshold = (validUntil, now) => {
  const days = Math.ceil((new Date(validUntil).getTime() - now.getTime()) / DAY);
  return days <= 0 ? null : STT_THRESHOLDS.find(limit => days <= limit) ?? null;
};

async function processFindings(today) {
  const findings = await prisma.finding.findMany({
    where: { status: 'MENUNGGU_PENERBIT', due_on: { lte: new Date(today.getTime() + FINDING_REMINDER_DAYS * DAY) } },
    include: { publisher: { select: { user_id: true } }, inspection: { select: { activity: { select: { members: true } } } } },
  });
  for (const finding of findings) {
    const late = finding.due_on < today;
    await prisma.$transaction(async tx => {
      const { count } = await tx.finding.updateMany({
        where: { id: finding.id, status: 'MENUNGGU_PENERBIT', due_on: finding.due_on, ...(!late && { OR: [{ reminded_on: null }, { reminded_on: { lt: today } }] }) },
        data: late ? { status: 'DIPERIKSA_ULANG', no_response: true } : { reminded_on: today },
      });
      if (!count) return;
      if (late) {
        await audit(tx, SYSTEM, 'STATUS_TRANSITION', 'Finding', finding.id, { status: 'DIPERIKSA_ULANG', action: 'tenggat_terlewat', note: 'Tanpa tanggapan penerbit' }, null, { status: 'MENUNGGU_PENERBIT' });
        await notify(tx, verifierIds(finding), 'FINDING_NO_RESPONSE', `Tenggat tanggapan terlewat: ${finding.finding_no}`, `/internal/temuan/${finding.id}`, 'Penerbit belum menanggapi. Temuan perlu diperiksa ulang.');
      } else {
        await notify(tx, [finding.publisher?.user_id], 'FINDING_REMINDER', `Tanggapan temuan ${finding.finding_no} segera jatuh tempo`, '/publisher/temuan', `Tenggat ${dayOf(finding.due_on)}.`);
      }
    });
  }
}

async function remindReports(today) {
  const activities = await prisma.supervisionActivity.findMany({
    where: { status: { in: ['BERLANGSUNG', 'MENUNGGU_LAPORAN'] }, ends_on: { lt: today }, OR: [{ reminded_on: null }, { reminded_on: { lt: today } }] },
    include: { members: { where: { role: 'KETUA' } } },
  });
  for (const activity of activities) {
    await prisma.$transaction(async tx => {
      const { count } = await tx.supervisionActivity.updateMany({ where: { id: activity.id, OR: [{ reminded_on: null }, { reminded_on: { lt: today } }] }, data: { reminded_on: today } });
      if (count) {
        await notify(tx, activity.members.map(member => member.user_id), 'SUPERVISION_REPORT_LATE', `Laporan belum selesai: ${activity.title}`,
          `/internal/${activity.kind.toLowerCase()}/${activity.id}`, `Kegiatan berakhir ${dayOf(activity.ends_on)}. Lengkapi laporan.`);
      }
    });
  }
}

async function remindSttExpiry(now) {
  const documents = await prisma.officialDocument.findMany({
    where: { document_type: 'SURAT_TANDA_TASHIH', status: 'ISSUED', valid_until: { gt: now, lte: new Date(now.getTime() + 90 * DAY) } },
    select: { document_no: true, valid_until: true, registration_id: true, registration: { select: { title: true, publisher: { select: { user_id: true } } } } },
  });
  for (const document of documents) {
    const userId = document.registration.publisher.user_id;
    const type = `STT_EXPIRY_${sttThreshold(document.valid_until, now)}`;
    if (!userId || await prisma.notification.count({ where: { user_id: userId, registration_id: document.registration_id, type } })) continue;
    await prisma.notification.create({ data: {
      user_id: userId, registration_id: document.registration_id, type, title: `Masa berlaku STT hampir habis: ${document.registration.title}`.slice(0, 191),
      payload: { link: '/publisher/documents', notes: `STT ${document.document_no} berlaku sampai ${todayWib(document.valid_until)}. Ajukan perpanjangan sebelum tanggal itu.` },
    } });
  }
}

export async function runSupervisionReminders(now = new Date()) {
  const today = toDate(todayWib(now));
  await processFindings(today);
  await remindReports(today);
  await remindSttExpiry(now);
}
