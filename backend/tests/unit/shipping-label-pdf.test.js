import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { renderShippingLabelPdf } from '../../src/services/registration-receipt-pdf.service.js';

const baseReg = {
  registration_no: 'REG-2026-0099',
  title: "Mushaf Al-Qur'an Standar Indonesia",
  publisher: {
    legal_name: 'PT Percetakan Menara Kudus',
    address: 'Jl. Menara No. 25, Kauman, Kudus, Jawa Tengah',
    phone: '081234567890',
  },
  physical_master_intake: { volume_count: 30 },
  foreign_metadata: {
    penanggung_jawab_produk: 'H. Ahmad Fauzi',
    penanggung_jawab_wa: '081234567890',
  },
};

// pdf-lib tidak punya ekstraktor teks; baca stream konten halaman dan ambil argumen operator Tj.
async function labelTextLines(bytes) {
  const pdf = await PDFDocument.load(bytes);
  const contents = pdf.getPage(0).node.normalizedEntries().Contents;
  const raw = contents
    .asArray()
    .map((ref) => {
      const bytes = Buffer.from(pdf.context.lookup(ref).getContents());
      // pdf-lib menulis stream halaman terkompresi Flate.
      try {
        return inflateSync(bytes).toString('latin1');
      } catch {
        return bytes.toString('latin1');
      }
    })
    .join('\n');
  // pdf-lib menulis teks sebagai string heksadesimal satu byte per huruf: <50656e...> Tj
  return [...raw.matchAll(/<([0-9A-Fa-f\s]*)>\s*Tj/g)].map((match) =>
    Buffer.from(match[1].replace(/\s+/g, ''), 'hex').toString('latin1'),
  );
}

const indexOfLine = (lines, needle) => lines.findIndex((line) => line.includes(needle));
// Judul 'Pengiriman Naskah ...' juga memuat 'Pengirim', jadi label baris dicocokkan persis.
const indexOfLabel = (lines, label) => lines.indexOf(label);

test('renderShippingLabelPdf generates authentic A4 PDF shipping label with correct data', async () => {
  const bytes = await renderShippingLabelPdf({
    registration_no: 'REG-2026-0099',
    title: 'Mushaf Al-Qur\'an Standar Indonesia',
    publisher: {
      legal_name: 'PT Percetakan Menara Kudus',
      address: 'Jl. Menara No. 25, Kauman, Kudus, Jawa Tengah',
      phone: '081234567890',
    },
    physical_master_intake: {
      volume_count: 30,
    },
    service_type: {
      name: 'Mushaf Standar Usmani',
      category: {
        name: 'Tanda Tashih Baru',
      },
    },
    foreign_metadata: {
      penanggung_jawab_produk: 'H. Ahmad Fauzi',
      penanggung_jawab_wa: '081234567890',
    },
  });

  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 1);
  assert.deepEqual(pdf.getPage(0).getSize(), { width: 595, height: 842 });
});


test('label naskah perbaikan memulangkan paket: pengirim LPMQ, penerima penerbit', async () => {
  const bytes = await renderShippingLabelPdf({ ...baseReg, status: 'REVISION_REQUIRED' }, { variant: 'perbaikan' });
  const lines = await labelTextLines(bytes);

  const penerima = indexOfLabel(lines, 'Penerima');
  const pengirim = indexOfLabel(lines, 'Pengirim');
  const penerbit = indexOfLine(lines, 'PT PERCETAKAN MENARA KUDUS');
  const lpmq = indexOfLine(lines, 'Lajnah Pentashihan Mushaf');

  assert.ok(penerima >= 0 && pengirim > penerima, 'baris Penerima dan Pengirim harus ada berurutan');
  assert.ok(penerbit > penerima && penerbit < pengirim, 'penerbit harus berada di blok Penerima');
  assert.ok(lpmq > pengirim, 'LPMQ harus berada di blok Pengirim');
});

test('label dumi memakai arah yang sama dengan label perbaikan', async () => {
  const bytes = await renderShippingLabelPdf(baseReg, { variant: 'dumi' });
  const lines = await labelTextLines(bytes);

  const pengirim = indexOfLabel(lines, 'Pengirim');
  assert.ok(indexOfLine(lines, 'PT PERCETAKAN MENARA KUDUS') < pengirim);
  assert.ok(indexOfLine(lines, 'Lajnah Pentashihan Mushaf') > pengirim);
});

test('label pendaftaran perdana tetap penerbit mengirim ke LPMQ', async () => {
  const bytes = await renderShippingLabelPdf(baseReg, { variant: 'perdana' });
  const lines = await labelTextLines(bytes);

  const pengirim = indexOfLabel(lines, 'Pengirim');
  assert.ok(indexOfLine(lines, 'Lajnah Pentashihan Mushaf') < pengirim, 'LPMQ di blok Penerima');
  assert.ok(indexOfLine(lines, 'PT PERCETAKAN MENARA KUDUS') > pengirim, 'penerbit di blok Pengirim');
});

test('alamat yang diisi petugas dipakai pada label tanpa mengubah data penerbit', async () => {
  const reg = { ...baseReg, publisher: { legal_name: 'PT Percetakan Menara Kudus' } };
  const bytes = await renderShippingLabelPdf(reg, {
    variant: 'perbaikan',
    publisherAddress: 'Jl. Menara No. 25, Kauman, Kudus',
  });
  const lines = await labelTextLines(bytes);

  assert.ok(indexOfLine(lines, 'Jl. Menara No. 25') >= 0, 'alamat manual harus tercetak');
  assert.equal(indexOfLine(lines, 'ALAMAT PENERBIT BELUM TERDATA'), -1);
  assert.equal(reg.publisher.address, undefined, 'data penerbit tidak boleh ikut diubah');
});

test('alamat penerbit kosong ditandai agar petugas mengisinya manual', async () => {
  const bytes = await renderShippingLabelPdf(
    { ...baseReg, publisher: { legal_name: 'PT Percetakan Menara Kudus' } },
    { variant: 'perbaikan' },
  );
  const lines = await labelTextLines(bytes);

  assert.ok(indexOfLine(lines, 'ALAMAT PENERBIT BELUM TERDATA') >= 0);
});

test('label perbaikan yang diunduh penerbit (toPublisher=false) dialamatkan ke LPMQ', async () => {
  const bytes = await renderShippingLabelPdf({ ...baseReg, status: 'REVISION_REQUIRED' }, { variant: 'perbaikan', toPublisher: false });
  const lines = await labelTextLines(bytes);

  const pengirim = indexOfLabel(lines, 'Pengirim');
  assert.ok(indexOfLine(lines, 'Lajnah Pentashihan Mushaf') < pengirim, 'LPMQ di blok Penerima');
  assert.ok(indexOfLine(lines, 'PT PERCETAKAN MENARA KUDUS') > pengirim, 'penerbit di blok Pengirim');
});
