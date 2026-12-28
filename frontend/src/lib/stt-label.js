// Mengenali dan memeriksa PDF label tashih (QR + kode STT) yang dibuat renderSttLabelPdf di backend.
import { sttTokenFromText } from './stt-token';

const LABEL_RATIOS = [22 / 32, 42 / 22]; // portrait & landscape; rasio tetap walau label diperbesar percetakan
const OFFICIAL_HOST = /(^|\.)(lpmqkemenag\.id|kemenag\.go\.id)$/;

export const isLabelPage = ({ width, height, lines }) => lines.length <= 2
  && LABEL_RATIOS.some((ratio) => Math.abs(width / height / ratio - 1) < 0.01);

// Token yang benar pada domain lain tetap palsu: pemindai QR akan dibawa ke situs peniru.
const officialToken = (qr) => {
  try {
    const { protocol, hostname } = new URL(qr);
    const official = hostname === globalThis.location?.hostname || (protocol === 'https:' && OFFICIAL_HOST.test(hostname));
    return official ? sttTokenFromText(qr) : null;
  } catch {
    return null;
  }
};

const problemOf = ({ qr, code }, { token, codes }) => {
  const qrToken = qr && officialToken(qr);
  if (qr && !qrToken) return { danger: true, problem: 'QR bukan tautan verifikasi resmi LPMQ.' };
  if (qr && qrToken !== token) return { danger: true, problem: 'QR menunjuk ke STT lain.' };
  if (code && !codes.includes(code)) return { danger: true, problem: 'Kode tidak terdaftar pada STT ini.' };
  if (!qr) return { danger: false, problem: 'QR tidak terbaca.' };
  if (!code) return { danger: false, problem: 'Kode tidak terbaca.' };
  return { danger: false, problem: null };
};

/** Memeriksa tiap label terhadap satu STT: { verdict: same|changed|unreadable, items: [{ code, image, problem, danger }] }. */
export const checkLabel = (pages, stt) => {
  const items = pages.map(({ qr, lines, image }) => {
    const code = lines.join('').replace(/\s+/g, '');
    return { code, image, ...problemOf({ qr, code }, { ...stt, codes: stt.codes.map((item) => item.replace(/\s+/g, '')) }) };
  });
  const verdict = items.some((item) => item.danger) ? 'changed' : items.some((item) => item.problem) ? 'unreadable' : 'same';
  return { verdict, items };
};
