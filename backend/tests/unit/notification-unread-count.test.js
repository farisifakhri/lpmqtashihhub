import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { countMyUnreadNotifications } from '../../src/services/notification.service.js';

test('jumlah notifikasi belum dibaca dibatasi pada user yang sedang masuk', async () => {
  const originalCount = prisma.notification.count;
  let captured;
  prisma.notification.count = async (args) => {
    captured = args;
    return 73;
  };

  try {
    assert.equal(await countMyUnreadNotifications({ id: 'user-current' }), 73);
    assert.deepEqual(captured.where, { user_id: 'user-current', read_at: null });
  } finally {
    prisma.notification.count = originalCount;
  }
});
