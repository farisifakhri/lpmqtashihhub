import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { fileAsJson } from '../../src/middlewares/file-as-json.middleware.js';

test('fileAsJson: PDF menjadi JSON hanya bila diminta; galat dan JSON biasa tidak berubah', async (t) => {
  const pdf = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x00, 0xff, 0x80]);
  const app = express();
  app.use(fileAsJson);
  app.get('/pdf', (req, res) => {
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="a.pdf"', 'Content-Length': pdf.length });
    res.status(200).send(pdf);
  });
  app.get('/galat', (req, res) => res.status(403).json({ success: false, message: 'Ditolak' }));
  const server = app.listen(0);
  t.after(() => server.close());
  const get = (path, headers) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers });

  const biasa = await get('/pdf');
  assert.equal(biasa.headers.get('content-type'), 'application/pdf');
  assert.ok(Buffer.from(await biasa.arrayBuffer()).equals(pdf));

  const json = await get('/pdf', { 'X-File-As-Json': '1' });
  assert.match(json.headers.get('content-type'), /^application\/json/);
  assert.equal(json.headers.get('content-disposition'), null);
  const { data } = await json.json();
  assert.equal(data.mime_type, 'application/pdf');
  assert.ok(Buffer.from(data.file_base64, 'base64').equals(pdf));

  const galat = await get('/galat', { 'X-File-As-Json': '1' });
  assert.equal(galat.status, 403);
  assert.equal((await galat.json()).message, 'Ditolak');
});
