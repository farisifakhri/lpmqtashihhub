// Logika murni pembandingan surat unggahan dengan surat asli (tanpa pdfjs/canvas agar mudah dites).

const LINE_TOLERANCE = 2; // pt; item dengan selisih y sekecil ini dianggap satu baris
const PIXEL_THRESHOLD = 64; // selisih kanal warna minimal agar piksel dianggap berbeda (meredam anti-alias)
const MIN_PIXELS_PER_BLOCK = 3;
export const VISUAL_TOLERANCE = 0.002; // porsi blok berbeda yang masih dianggap sama (sisa render)

/** Menyusun item teks pdfjs (getTextContent().items) menjadi baris teks dari atas ke bawah. */
export const linesFromItems = (items) => {
  const words = items
    .filter((item) => item.str?.trim())
    .map((item) => ({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width || 0, height: item.height || 10 }))
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const rows = [];
  for (const word of words) {
    const row = rows.at(-1);
    if (row && Math.abs(row.y - word.y) <= LINE_TOLERANCE) row.words.push(word);
    else rows.push({ y: word.y, words: [word] });
  }

  return rows.map(({ words: parts }) => {
    parts.sort((a, b) => a.x - b.x);
    // Editor PDF sering memecah teks per huruf; spasi hanya disisipkan bila ada jarak nyata.
    return parts.reduce((line, part, index) => {
      if (index === 0) return part.text;
      const prev = parts[index - 1];
      const gap = part.x - (prev.x + prev.width);
      return line + (gap > Math.max(1, prev.height * 0.15) ? ' ' : '') + part.text;
    }, '').replace(/\s+/g, ' ').trim();
  }).filter(Boolean);
};

// Spasi diabaikan saat mencocokkan: editor PDF kerap mengubah spasi tanpa mengubah isi.
const keyOf = (line) => line.replace(/\s+/g, '').toLowerCase();

/** Diff berbasis baris (LCS). Hasil: daftar perubahan { type: changed|removed|added, before?, after? }. */
export const diffLines = (original, uploaded) => {
  const a = original.map(keyOf);
  const b = uploaded.map(keyOf);
  const n = a.length;
  const m = b.length;
  // shortcut: LCS O(n*m) cukup untuk surat (ratusan baris); dokumen sangat panjang perlu algoritma Myers.
  if (n * m > 4_000_000) throw new Error('Dokumen terlalu panjang untuk dibandingkan per baris.');

  const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const changes = [];
  let removed = [];
  let added = [];
  const flush = () => {
    const pairs = Math.min(removed.length, added.length);
    for (let k = 0; k < pairs; k += 1) changes.push({ type: 'changed', before: removed[k], after: added[k] });
    removed.slice(pairs).forEach((before) => changes.push({ type: 'removed', before }));
    added.slice(pairs).forEach((after) => changes.push({ type: 'added', after }));
    removed = [];
    added = [];
  };

  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      flush();
      i += 1;
      j += 1;
    } else if (j < m && (i === n || lcs[i][j + 1] >= lcs[i + 1][j])) {
      added.push(uploaded[j]);
      j += 1;
    } else {
      removed.push(original[i]);
      i += 1;
    }
  }
  flush();
  return changes;
};

/**
 * Membandingkan dua gambar RGBA berukuran sama per blok persegi.
 * Mengembalikan blok yang berbeda ([x, y] dalam piksel) dan jumlah blok total.
 */
export const diffBlocks = (dataA, dataB, width, height, block = 8) => {
  const changed = [];
  let total = 0;
  for (let by = 0; by < height; by += block) {
    for (let bx = 0; bx < width; bx += block) {
      total += 1;
      let differing = 0;
      for (let y = by; y < Math.min(by + block, height) && differing < MIN_PIXELS_PER_BLOCK; y += 1) {
        for (let x = bx; x < Math.min(bx + block, width); x += 1) {
          const p = (y * width + x) * 4;
          if (Math.abs(dataA[p] - dataB[p]) > PIXEL_THRESHOLD
            || Math.abs(dataA[p + 1] - dataB[p + 1]) > PIXEL_THRESHOLD
            || Math.abs(dataA[p + 2] - dataB[p + 2]) > PIXEL_THRESHOLD) {
            differing += 1;
            if (differing >= MIN_PIXELS_PER_BLOCK) break;
          }
        }
      }
      if (differing >= MIN_PIXELS_PER_BLOCK) changed.push([bx, by]);
    }
  }
  return { changed, total };
};

/** Kesimpulan pembandingan: same | visual | changed | scan. */
export const compareVerdict = ({ uploadedLines, changes, visualRatio, pageCountDiffers }) => {
  if (!uploadedLines.length) return 'scan';
  if (changes.length) return 'changed';
  if (pageCountDiffers || visualRatio > VISUAL_TOLERANCE) return 'visual';
  return 'same';
};
