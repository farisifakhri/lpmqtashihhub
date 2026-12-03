import test from 'node:test';
import assert from 'node:assert/strict';
import { REMINDER_COOLDOWN_HOURS, reminderCooldownLeft } from '../../src/services/distribution.service.js';

// Jeda antar pengingat ke penerbit, ditegakkan di service agar berlaku untuk semua pemanggil.

test('belum pernah diingatkan berarti boleh langsung kirim', () => {
  assert.equal(reminderCooldownLeft(null), 0);
  assert.equal(reminderCooldownLeft(undefined), 0);
});

test('tanggal rusak tidak boleh mengunci tombol selamanya', () => {
  assert.equal(reminderCooldownLeft('bukan-tanggal'), 0);
});

test('pengingat baru saja dikirim masih dalam masa jeda', () => {
  const now = Date.now();
  const left = reminderCooldownLeft(new Date(now - 3600000).toISOString(), now);
  assert.equal(left, (REMINDER_COOLDOWN_HOURS - 1) * 3600000);
});

test('lewat batas jeda berarti boleh kirim lagi', () => {
  const now = Date.now();
  const past = new Date(now - (REMINDER_COOLDOWN_HOURS * 3600000 + 1000)).toISOString();
  assert.equal(reminderCooldownLeft(past, now), 0);
});

test('tepat di batas jeda sudah boleh kirim, bukan menunggu satu milidetik lagi', () => {
  const now = Date.now();
  const exact = new Date(now - REMINDER_COOLDOWN_HOURS * 3600000).toISOString();
  assert.equal(reminderCooldownLeft(exact, now), 0);
});
