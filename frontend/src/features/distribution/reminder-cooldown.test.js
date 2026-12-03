import { describe, it, expect } from 'vitest';
import { reminderState, cooldownLabel, REMINDER_COOLDOWN_MS } from './reminder-cooldown';
import { waitingDays } from './components/RevisionInPublisherPanel';

describe('reminderState', () => {
  it('belum pernah diingatkan berarti tombol aktif', () => {
    expect(reminderState({ foreign_metadata: {} })).toEqual({ count: 0, lastAt: null, msLeft: 0 });
  });

  it('metadata kosong atau bukan objek tidak merusak tombol', () => {
    expect(reminderState({}).msLeft).toBe(0);
    expect(reminderState({ foreign_metadata: null }).msLeft).toBe(0);
  });

  it('pengingat satu jam lalu masih mengunci tombol', () => {
    const now = Date.now();
    const state = reminderState(
      { foreign_metadata: { last_reminder_at: new Date(now - 3600000).toISOString(), reminder_count: 2 } },
      now,
    );
    expect(state.count).toBe(2);
    expect(state.msLeft).toBe(REMINDER_COOLDOWN_MS - 3600000);
  });

  it('lewat masa jeda membuka tombol kembali', () => {
    const now = Date.now();
    const state = reminderState(
      { foreign_metadata: { last_reminder_at: new Date(now - REMINDER_COOLDOWN_MS - 1).toISOString() } },
      now,
    );
    expect(state.msLeft).toBe(0);
  });
});

describe('cooldownLabel', () => {
  it('menyebut jam bila sisa jeda lebih dari satu jam', () => {
    expect(cooldownLabel(5 * 3600000)).toBe('5 jam lagi');
  });

  it('menyebut menit bila sisa jeda kurang dari satu jam', () => {
    expect(cooldownLabel(10 * 60000)).toBe('10 menit lagi');
  });

  it('sisa beberapa detik dibulatkan ke 1 menit, bukan 0 menit', () => {
    expect(cooldownLabel(5000)).toBe('1 menit lagi');
  });
});

describe('waitingDays', () => {
  it('naskah yang dikembalikan kemarin sore terhitung 1 hari, bukan 0', () => {
    const now = new Date('2026-12-03T09:00:00').getTime();
    const entered = new Date('2026-12-02T17:00:00').toISOString();
    expect(waitingDays({ stage_entered_at: entered }, now)).toBe(1);
  });

  it('dikembalikan hari ini terhitung 0 hari', () => {
    const now = new Date('2026-12-03T23:00:00').getTime();
    const entered = new Date('2026-12-03T01:00:00').toISOString();
    expect(waitingDays({ stage_entered_at: entered }, now)).toBe(0);
  });

  it('tanpa tanggal masuk tahap, hitungan tidak meledak', () => {
    expect(waitingDays({})).toBe(0);
  });
});
