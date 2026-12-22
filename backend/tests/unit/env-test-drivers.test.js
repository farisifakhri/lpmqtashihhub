import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const script = `
  const { ENV } = await import('./src/config/env.js');
  console.log('DRIVERS=' + ENV.MAIL_DRIVER + ',' + ENV.WHATSAPP_DRIVER);
`;

function loadDrivers(testContext) {
  const env = {
    ...process.env,
    MAIL_DRIVER: 'smtp',
    SMTP_HOST: 'smtp.invalid',
    SMTP_USER: 'user',
    SMTP_PASS: 'pass',
    WHATSAPP_DRIVER: 'qontak',
  };
  delete env.NODE_TEST_CONTEXT;
  if (testContext) env.NODE_TEST_CONTEXT = testContext;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { env, encoding: 'utf8' });
  return out.match(/DRIVERS=(\S+)/)[1];
}

test('tes selalu memakai driver tiruan walau .env memakai SMTP dan Qontak asli', () => {
  assert.equal(loadDrivers('child-v8'), 'internal,mock');
});

test('di luar tes, driver dari environment tetap dipakai', () => {
  assert.equal(loadDrivers(null), 'smtp,qontak');
});

test('proses node --test ini sendiri ditandai NODE_TEST_CONTEXT', () => {
  assert.ok(process.env.NODE_TEST_CONTEXT);
});
