import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchPhysicalSchema } from '../../src/validators/registration.validator.js';

test('antar langsung tanpa keterangan tercatat "-"; kurir tetap wajib resi', () => {
  assert.equal(dispatchPhysicalSchema.body.parse({ courier: 'LOKET_LPMQ' }).tracking_no, '-');
  assert.equal(dispatchPhysicalSchema.body.parse({ courier: 'LOKET_LPMQ', tracking_no: 'Diserahkan staf' }).tracking_no, 'Diserahkan staf');
  assert.throws(() => dispatchPhysicalSchema.body.parse({ courier: 'JNE', tracking_no: ' ' }));
});
