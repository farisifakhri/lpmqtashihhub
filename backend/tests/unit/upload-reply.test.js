import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { replyAfterUploadBody } from '../../src/middlewares/upload-reply.middleware.js';

const fakeReq = (length) => Object.assign(new PassThrough(), { get: () => String(length) });
const fakeRes = () => { const res = { ended: false }; res.end = () => { res.ended = true; return res; }; return res; };

test('penolakan dini menunggu isi berkas habis dibaca, agar browser menerima pesannya', async () => {
  const req = fakeReq(10); const res = fakeRes();
  replyAfterUploadBody(req, res, () => {});
  res.end('{"message":"melebihi 2 MB"}');
  assert.equal(res.ended, false, 'belum dikirim selagi isi berkas masih mengalir');
  req.end(Buffer.alloc(10));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(res.ended, true);
});

test('berkas jauh di atas batas langsung dijawab tanpa dibaca', () => {
  const req = fakeReq(100 * 1024 * 1024); const res = fakeRes();
  replyAfterUploadBody(req, res, () => {});
  res.end();
  assert.equal(res.ended, true);
});
