import { inflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';

// pdf-lib tidak punya ekstraktor teks; baca stream konten semua halaman dan ambil argumen operator Tj.
export async function pdfTextLines(bytes) {
  const pdf = await PDFDocument.load(bytes);
  const raw = pdf
    .getPages()
    .flatMap((page) => page.node.normalizedEntries().Contents.asArray())
    .map((ref) => {
      const content = Buffer.from(pdf.context.lookup(ref).getContents());
      // pdf-lib menulis stream halaman terkompresi Flate.
      try {
        return inflateSync(content).toString('latin1');
      } catch {
        return content.toString('latin1');
      }
    })
    .join('\n');
  // pdf-lib menulis teks sebagai string heksadesimal satu byte per huruf: <50656e...> Tj
  return [...raw.matchAll(/<([0-9A-Fa-f\s]*)>\s*Tj/g)].map((match) =>
    Buffer.from(match[1].replace(/\s+/g, ''), 'hex').toString('latin1'),
  );
}
