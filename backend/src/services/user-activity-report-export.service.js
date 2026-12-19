import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { finished } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { fail, requireRole } from './workflow-utils.js';
import { collectUserActivities, getUserActivitySummary } from './user-activity-report.service.js';
import { prisma } from '../config/database.js';

const REPORT_ACCESS = ['SUPERADMIN', 'ADMIN_INTERNAL', 'KEPALA_LPMQ'];
const GREEN_DARK = '1A3017';
const GREEN_ACCENT = '60960A';
const GREEN_LIGHT = 'F2F8E9';
const GREEN_BORDER = 'C8D9B3';
const PDF_FONT_PATH = fileURLToPath(new URL('../../assets/fonts/DejaVuSans.ttf', import.meta.url));

const DETAIL_COLUMNS = [
  ['No.', 'no', 'number'],
  ['Nama Pengguna', 'user_name', 'text'],
  ['Role', 'role', 'text'],
  ['Tanggal', 'action_at', 'date'],
  ['Jenis Aktivitas', 'activity_type', 'text'],
  ['Judul Aktivitas', 'activity_title', 'text'],
  ['Nomor Referensi', 'reference_number', 'text'],
  ['Pemberi Tugas', 'assigned_by', 'text'],
  ['Penerima Tugas', 'assigned_to', 'text'],
  ['Pelaksana Aktual', 'performed_by', 'text'],
  ['Pengubah Status', 'status_changed_by', 'text'],
  ['Penyelesai', 'completed_by', 'text'],
  ['Tanggal Penugasan', 'assigned_at', 'date'],
  ['Tanggal Mulai', 'started_at', 'date'],
  ['Tanggal Tindakan', 'action_at', 'date'],
  ['Tanggal Selesai', 'completed_at', 'date'],
  ['Status', 'normalized_status', 'text'],
  ['Hasil', 'result', 'text'],
  ['Catatan', 'notes', 'text'],
];

const formatDate = (value) => {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);
};

const ACTIVITY_TYPE_LABELS = {
  AUDIT_ACTION: 'Tindakan audit',
  VERIFICATION: 'Verifikasi naskah',
  VERIFICATION_DOCUMENT: 'Dokumen verifikasi',
  PHYSICAL_INTAKE: 'Penerimaan master fisik',
  PHYSICAL_HANDOVER: 'Serah terima fisik',
  DISTRIBUTOR_COMPARISON: 'Perbandingan distributor',
  PENTASHIH_ASSIGNMENT: 'Penugasan pentashihan',
  DOCUMENTATION: 'Dokumentasi',
  PARAF: 'Paraf',
  DOCUMENT_SIGNATURE: 'Tanda tangan dokumen',
  Kepala_LPMQ_APPROVAL: 'Persetujuan Kepala LPMQ',
};
const STATUS_LABELS = {
  COMPLETED: 'Selesai',
  IN_PROGRESS: 'Sedang diproses',
  NOT_COMPLETED: 'Belum selesai',
  CANCELLED: 'Dicabut/Dibatalkan',
};
const activityTypeLabel = (code) => ACTIVITY_TYPE_LABELS[code] || code || '-';
const statusLabel = (code) => STATUS_LABELS[code] || code || '-';
const formatDay = (value) => new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' }).format(new Date(`${value}T00:00:00+07:00`));

const valueFor = (activity, key, index) => {
  if (key === 'no') return index + 1;
  if (key === 'role') return roleLabel(activity.role);
  if (key === 'activity_type') return activityTypeLabel(activity.activity_type);
  if (key === 'normalized_status') return statusLabel(activity.normalized_status);
  const value = activity[key];
  if (value === null || value === undefined || value === '') return '-';
  if (key.endsWith('_at')) return formatDate(value);
  return String(value);
};

const roleLabel = (code) => ({
  SUPERADMIN: 'Super Admin',
  ADMIN_INTERNAL: 'Helper Admin',
  VERIFIKATOR: 'Verifikator Naskah',
  DISTRIBUTOR: 'Distributor Sidang',
  PENTASHIH: 'Pentashih',
  DOKUMENTATOR: 'Dokumentator',
  KEPALA_LPMQ: 'Kepala LPMQ',
  PEMARAF: 'Pemaraf',
}[code] || code || '-');

const normalizedPeriod = (query) => query.from && query.to
  ? `${formatDay(query.from)} sampai ${formatDay(query.to)}`
  : 'Semua waktu';

const setHeaders = (response, query, format) => {
  const mime = format === 'xlsx'
    ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : 'application/pdf';
  const date = new Date().toISOString().slice(0, 10);
  response.status(200);
  response.set({
    'Content-Type': mime,
    'Content-Disposition': `attachment; filename="laporan-aktivitas-pengguna-${date}.${format}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.flushHeaders();
};

export const writeExcel = async (response, query, summary, activities, generatedAt) => {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: response,
    useStyles: true,
    useSharedStrings: false,
  });
  workbook.creator = "Lajnah Pentashihan Mushaf Al-Qur'an";

  const summarySheet = workbook.addWorksheet('Ringkasan', {
    properties: { defaultRowHeight: 18 },
  });
  summarySheet.columns = [{ width: 28 }, { width: 20 }, { width: 42 }];
  summarySheet.addRow(["Lajnah Pentashihan Mushaf Al-Qur'an"]);
  summarySheet.addRow(['Laporan Aktivitas Pengguna']);
  summarySheet.addRow([`Diekspor: ${formatDate(generatedAt)} WIB`]);
  summarySheet.addRow([`Periode: ${normalizedPeriod(query)}`]);
  summarySheet.addRow([`Role: ${query.role ? roleLabel(query.role) : 'Semua role terizinkan'}`]);
  summarySheet.addRow([`Pengguna: ${query.user_name || (query.user_id ? 'Pengguna terpilih' : 'Semua pengguna pada role')}`]);
  summarySheet.addRow([`Jenis aktivitas: ${query.activity_type ? activityTypeLabel(query.activity_type) : 'Semua'}`]);
  summarySheet.addRow([`Status: ${query.status ? statusLabel(query.status) : 'Semua'}`]);
  summarySheet.addRow([`Pencarian: ${query.search || '-'}`]);
  summarySheet.addRow([]);
  const summaryHeader = summarySheet.addRow(['Ringkasan', 'Jumlah', 'Keterangan']);
  summaryHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  summaryHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${GREEN_DARK}` } };

  for (const [label, key, description] of [
    ['Total aktivitas', 'total', 'Seluruh aktivitas yang cocok dengan filter'],
    ['Selesai', 'completed', 'Memiliki bukti penyelesaian'],
    ['Sedang diproses', 'in_progress', 'Memiliki status proses aktif'],
    ['Belum selesai', 'not_completed', 'Status belum memiliki bukti selesai'],
    ['Dicabut/dibatalkan', 'cancelled', 'Status pembatalan atau pencabutan'],
  ]) {
    summarySheet.addRow([label, summary[key], description]);
  }
  summarySheet.addRow([]);
  summarySheet.addRow(['Jenis Aktivitas', 'Jumlah', '']);
  for (const item of summary.by_type || []) {
    summarySheet.addRow([activityTypeLabel(item.activity_type), item.count, '']);
  }

  for (let rowNumber = 1; rowNumber <= summarySheet.rowCount; rowNumber += 1) {
    summarySheet.getRow(rowNumber).alignment = { vertical: 'top', wrapText: true };
  }

  const detailSheet = workbook.addWorksheet('Detail Aktivitas', {
    properties: { defaultRowHeight: 18 },
    views: [{ state: 'frozen', ySplit: 6 }],
  });
  detailSheet.columns = DETAIL_COLUMNS.map(([label, key, type]) => ({
    header: label,
    width: key === 'no' ? 6 : Math.min(28, Math.max(12, label.length + 4)),
  }));
  detailSheet.addRow(["Lajnah Pentashihan Mushaf Al-Qur'an"]);
  detailSheet.addRow(['Laporan Aktivitas Pengguna']);
  detailSheet.addRow([`Periode: ${normalizedPeriod(query)}`]);
  detailSheet.addRow([`Role: ${query.role ? roleLabel(query.role) : 'Semua role terizinkan'}`]);
  detailSheet.addRow([`Pengguna: ${query.user_name || (query.user_id ? 'Pengguna terpilih' : 'Semua pengguna pada role')}`]);
  const header = detailSheet.addRow(DETAIL_COLUMNS.map(([label]) => label));
  header.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${GREEN_DARK}` } };
  header.alignment = { vertical: 'middle', wrapText: true };
  header.eachCell((cell) => {
    cell.border = { bottom: { style: 'medium', color: { argb: `FF${GREEN_ACCENT}` } } };
  });

  if (activities.length === 0) {
    detailSheet.addRow(['Tidak ada aktivitas pada periode dan filter ini']);
  } else {
    activities.forEach((activity, index) => {
      const row = detailSheet.addRow(DETAIL_COLUMNS.map(([, key]) => valueFor(activity, key, index)));
      row.alignment = { vertical: 'top', wrapText: true };
      if ((index + 1) % 2 === 0) {
        row.eachCell((cell) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${GREEN_LIGHT}` } };
        });
      }
      row.eachCell((cell) => {
        cell.border = { bottom: { style: 'hair', color: { argb: `FF${GREEN_BORDER}` } } };
      });
    });
  }

  detailSheet.autoFilter = { from: { row: 6, column: 1 }, to: { row: 6, column: DETAIL_COLUMNS.length } };
  await workbook.commit();
};

export const writePdf = async (response, query, summary, activities, generatedAt) => {
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: { top: 24, right: 24, bottom: 40, left: 24 },
  });
  doc.registerFont('LpmqUnicode', PDF_FONT_PATH);
  const responseDone = finished(response);
  doc.pipe(response);
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  let y = 24;

  doc.fillColor(`#${GREEN_ACCENT}`).font('LpmqUnicode').fontSize(8)
    .text("Lajnah Pentashihan Mushaf Al-Qur'an", left, y, { width });
  y += 18;
  doc.fillColor(`#${GREEN_DARK}`).font('LpmqUnicode').fontSize(15)
    .text('Laporan Aktivitas Pengguna', left, y, { width });
  y += 24;
  doc.fillColor('#526476').font('LpmqUnicode').fontSize(8)
    .text(`Diekspor: ${formatDate(generatedAt)} WIB`, left, y, { width });
  y += 12;
  doc.text(`Periode: ${normalizedPeriod(query)}`, left, y, { width });
  y += 12;
  doc.text(`Role: ${query.role ? roleLabel(query.role) : 'Semua role terizinkan'} | Pengguna: ${query.user_name || (query.user_id ? 'Pengguna terpilih' : 'Semua pengguna pada role')}`, left, y, { width });
  y += 12;
  doc.text(`Jenis aktivitas: ${query.activity_type ? activityTypeLabel(query.activity_type) : 'Semua'} | Status: ${query.status ? statusLabel(query.status) : 'Semua'} | Pencarian: ${query.search || '-'}`, left, y, { width });
  y += 16;
  doc.strokeColor(`#${GREEN_ACCENT}`).lineWidth(1).moveTo(left, y).lineTo(left + width, y).stroke();
  y += 10;

  doc.fillColor(`#${GREEN_DARK}`).font('LpmqUnicode').fontSize(9)
    .text(`Ringkasan: Total ${summary.total} | Selesai ${summary.completed} | Sedang diproses ${summary.in_progress} | Belum selesai ${summary.not_completed} | Dibatalkan/dicabut ${summary.cancelled}`, left, y, { width });
  y += 18;

  const columns = [
    ['No.', 26],
    ['Nama', 72],
    ['Role', 58],
    ['Tanggal', 72],
    ['Jenis', 85],
    ['Judul', 104],
    ['Referensi', 72],
    ['Pelaksana', 72],
    ['Status', 58],
    ['Hasil', 46],
    ['Catatan', 100],
  ];
  const totalWidth = columns.reduce((sum, [, colWidth]) => sum + colWidth, 0);
  const scale = Math.min(1, (width - 4) / totalWidth);
  const widths = columns.map(([, colWidth]) => colWidth * scale);

  const drawHeader = () => {
    let x = left;
    columns.forEach(([label], index) => {
      doc.rect(x, y, widths[index], 22).fillAndStroke(`#${GREEN_DARK}`, `#${GREEN_ACCENT}`);
      doc.fillColor('#FFFFFF').font('LpmqUnicode').fontSize(7)
        .text(label, x + 3, y + 6, { width: widths[index] - 6, height: 14, align: 'left' });
      x += widths[index];
    });
    y += 22;
  };
  drawHeader();

  const getPdfValue = (activity, key, index) => {
    if (key === 'no') return index + 1;
    if (key === 'action_at') return formatDate(activity.action_at || activity.assigned_at);
    if (['role', 'activity_type', 'normalized_status'].includes(key)) return valueFor(activity, key, index);
    return activity[key] === null || activity[key] === undefined || activity[key] === '' ? '-' : String(activity[key]);
  };

  for (let index = 0; index < activities.length; index += 1) {
    const activity = activities[index];
    const keys = ['no', 'user_name', 'role', 'action_at', 'activity_type', 'activity_title', 'reference_number', 'performed_by', 'normalized_status', 'result', 'notes'];
    const values = keys.map((key) => getPdfValue(activity, key, index));
    const heights = values.map((value, columnIndex) => doc.heightOfString(value, {
      width: widths[columnIndex] - 6,
      font: 'LpmqUnicode',
      fontSize: 7,
    }));
    const rowHeight = Math.max(18, ...heights.map((height) => height + 8));

    if (y + rowHeight > doc.page.height - doc.page.margins.bottom) {
      doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: 24, right: 24, bottom: 40, left: 24 } });
      y = 24;
      drawHeader();
    }

    let x = left;
    values.forEach((value, columnIndex) => {
      const fill = index % 2 === 1 ? `#${GREEN_LIGHT}` : '#FFFFFF';
      doc.rect(x, y, widths[columnIndex], rowHeight).fillAndStroke(fill, `#${GREEN_BORDER}`);
      doc.fillColor('#243746').font('LpmqUnicode').fontSize(7)
        .text(value, x + 3, y + 4, { width: widths[columnIndex] - 6, height: rowHeight - 8 });
      x += widths[columnIndex];
    });
    y += rowHeight;
  }

  if (activities.length === 0) {
    doc.fillColor('#526476').font('LpmqUnicode').fontSize(9)
      .text('Tidak ada aktivitas pada periode dan filter ini.', left, y + 8, { width });
  }

  const pageCount = doc.bufferedPageRange();
  for (let pageIndex = 0; pageIndex < pageCount.count; pageIndex += 1) {
    doc.switchToPage(pageIndex);
    doc.fillColor('#526476').font('LpmqUnicode').fontSize(7)
      .text(`Halaman ${pageIndex + 1} dari ${pageCount.count} · ${formatDate(generatedAt)} WIB`, left, doc.page.height - 24, { width, align: 'center' });
  }
  doc.end();
  await responseDone;
};

export async function exportUserActivityReport(query, user, response) {
  requireRole(user, REPORT_ACCESS);
  if (!['xlsx', 'pdf'].includes(query.format)) fail(400, 'Format ekspor tidak didukung.');
  if (query.user_id) {
    const selectedUser = await prisma.user.findUnique({
      where: { id: query.user_id },
      select: { id: true, name: true },
    });
    if (!selectedUser) fail(404, 'Pengguna tidak ditemukan.');
    query.user_name = selectedUser.name;
  }
  const { activities } = await collectUserActivities(prisma, query, user);
  const summary = await getUserActivitySummary(query, user, prisma);
  const generatedAt = new Date();
  setHeaders(response, query, query.format);
  if (query.format === 'xlsx') {
    await writeExcel(response, query, summary, activities, generatedAt);
    return;
  }
  await writePdf(response, query, summary, activities, generatedAt);
}
