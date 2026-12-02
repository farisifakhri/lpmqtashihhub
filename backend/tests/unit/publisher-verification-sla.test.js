import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// getDetail memetakan ulang verification_assignments sebelum dikirim ke penerbit; field SLA
// (due_at/completed_at/sla_outcome/sla_working_days_used) wajib ikut agar penerbit dapat melihat
// ketepatan waktu telaah. Tanpa ini datanya ada di DB tetapi tidak pernah sampai ke klien.
const source = await readFile(new URL('../../src/services/registration.service.js', import.meta.url), 'utf8');

test('getDetail meneruskan field SLA verifikasi pada pemetaan verification_assignments', () => {
  const start = source.indexOf('reg.verification_assignments = reg.verification_assignments.map');
  assert.ok(start > 0, 'Pemetaan verification_assignments tidak ditemukan.');
  const block = source.slice(start, source.indexOf('}));', start));

  for (const field of ['due_at', 'completed_at', 'sla_outcome', 'sla_working_days_used']) {
    assert.match(block, new RegExp(`${field}:\\s*a\\.${field}`), `Field SLA "${field}" tidak diteruskan ke penerbit.`);
  }
});

test('pemetaan tidak membocorkan jam kerja internal verifikator ke penerbit', () => {
  const start = source.indexOf('reg.verification_assignments = reg.verification_assignments.map');
  const block = source.slice(start, source.indexOf('}));', start));
  // started_at = ritme kerja internal; penerbit cukup tahu batas, selesai, dan hasilnya.
  assert.doesNotMatch(block, /started_at:/, 'started_at tidak perlu dikirim ke penerbit.');
});
