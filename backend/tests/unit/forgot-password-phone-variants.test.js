import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { forgotPassword } from '../../src/services/auth.service.js';

test('forgotPassword via WhatsApp mencocokkan nomor tersimpan format 08, 62, dan +62', async () => {
  const original = prisma.user.findFirst;
  const seen = [];
  prisma.user.findFirst = async (args) => { seen.push(args.where.whatsapp_number.in); return null; };
  try {
    for (const phone of ['085273875479', '6285273875479', '+62 852-7387-5479']) {
      await forgotPassword({ phone, method: 'whatsapp' });
    }
    for (const variants of seen) {
      assert.deepEqual([...variants].sort(), ['+6285273875479', '085273875479', '6285273875479']);
    }
    assert.equal(seen.length, 3);
  } finally { prisma.user.findFirst = original; }
});

test('forgotPassword via WhatsApp memakai pesan generik khusus nomor WhatsApp', async () => {
  const original = prisma.user.findFirst;
  prisma.user.findFirst = async () => null;
  try {
    const res = await forgotPassword({ phone: '085273875479', method: 'whatsapp' });
    assert.equal(res.message, 'Jika nomor WhatsApp terdaftar, kode verifikasi telah dikirim ke WhatsApp tersebut.');
  } finally { prisma.user.findFirst = original; }
});
