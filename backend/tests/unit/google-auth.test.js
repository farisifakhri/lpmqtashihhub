import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { prisma } from '../../src/config/database.js';
import { ENV } from '../../src/config/env.js';
import { googleLoginSchema } from '../../src/validators/auth.validator.js';
import { createPublisherRegistrationSchema } from '../../src/validators/publisher-registration.validator.js';
import authController from '../../src/controllers/auth.controller.js';
import authService, { googleOAuthClient } from '../../src/services/auth.service.js';

const withGoogleMocks = async (stubs, fn) => {
  const prevEnvClientId = ENV.GOOGLE_CLIENT_ID;
  const prevProcessClientId = process.env.GOOGLE_CLIENT_ID;
  const origVerifyIdToken = googleOAuthClient.verifyIdToken;
  const origFindFirst = prisma.user.findFirst;
  const origUserUpdate = prisma.user.update;
  const origRegFindFirst = prisma.publisherRegistration.findFirst;
  const origAuditCreate = prisma.auditLog.create;

  ENV.GOOGLE_CLIENT_ID = stubs.clientId ?? 'test-google-client-id.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_ID = ENV.GOOGLE_CLIENT_ID;
  if (stubs.verifyIdToken) googleOAuthClient.verifyIdToken = stubs.verifyIdToken;
  if (stubs.userFindFirst) prisma.user.findFirst = stubs.userFindFirst;
  if (stubs.userUpdate) prisma.user.update = stubs.userUpdate;
  prisma.publisherRegistration.findFirst = stubs.regFindFirst || (async () => null);
  prisma.auditLog.create = stubs.auditCreate || (async (args) => ({ id: 'audit-1', ...args.data }));

  try {
    return await fn();
  } finally {
    ENV.GOOGLE_CLIENT_ID = prevEnvClientId;
    if (prevProcessClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = prevProcessClientId;
    googleOAuthClient.verifyIdToken = origVerifyIdToken;
    prisma.user.findFirst = origFindFirst;
    prisma.user.update = origUserUpdate;
    prisma.publisherRegistration.findFirst = origRegFindFirst;
    prisma.auditLog.create = origAuditCreate;
  }
};

test('googleLoginSchema menolak payload tanpa credential dan menerima credential valid', () => {
  const emptyResult = googleLoginSchema.body.safeParse({ credential: '   ' });
  assert.equal(emptyResult.success, false);

  const validResult = googleLoginSchema.body.safeParse({ credential: 'header.payload.signature' });
  assert.equal(validResult.success, true);
  assert.equal(validResult.data.credential, 'header.payload.signature');
});

test('createPublisherRegistrationSchema mewajibkan password untuk daftar manual dan membolehkan opsional saat ada googleOnboardingToken', () => {
  const basePayload = {
    nama_penerbit: 'PT Cahaya Tashih',
    jenis_penerbit: 'PERUSAHAAN',
    alamat_lengkap: 'Jl. Percetakan Mushaf No. 12 Jakarta',
    nama_penanggung_jawab: 'Ahmad Fauzi',
    telepon_penanggung_jawab: '081234567890',
    email: 'google@cahaya.co.id',
    npwp: '01.234.567.8-901.000',
    nib: '9120001234567',
  };

  const manualNoPass = createPublisherRegistrationSchema.body.safeParse(basePayload);
  assert.equal(manualNoPass.success, false);

  const googleNoPass = createPublisherRegistrationSchema.body.safeParse({
    ...basePayload,
    googleOnboardingToken: 'valid-onboarding-jwt',
  });
  assert.equal(googleNoPass.success, true);
});

test('POST /api/v1/auth/google berhasil masuk untuk akun yang sudah terdaftar aktif & disetujui serta menautkan google_id', async () => {
  let updatedArgs = null;
  let capturedVerifyOpts = null;
  const existingUser = {
    id: 'user-internal-1',
    name: 'Verifikator LPMQ',
    email: 'verifikator@lpmq.kemenag.go.id',
    nip: '198901012015031001',
    profile_image_file_id: null,
    google_id: null,
    status: 'ACTIVE',
    roles: [{ role: { code: 'VERIFIKATOR' } }],
    publisher: null,
    publisher_registration: null,
  };

  await withGoogleMocks(
    {
      verifyIdToken: async (opts) => {
        capturedVerifyOpts = opts;
        return {
          getPayload: () => ({
            sub: 'google-sub-123',
            email: 'VERIFIKATOR@LPMQ.KEMENAG.GO.ID',
            email_verified: true,
            name: 'Verifikator LPMQ',
          }),
        };
      },
      userFindFirst: async () => existingUser,
      userUpdate: async (args) => {
        updatedArgs = args;
        return { ...existingUser, google_id: args.data.google_id };
      },
    },
    async () => {
      const res = {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
      };

      let nextError = null;
      await authController.loginWithGoogle(
        { body: { credential: 'valid-google-jwt' }, headers: {}, ip: '127.0.0.1' },
        res,
        (err) => { nextError = err; }
      );

      assert.equal(nextError, null);
      assert.equal(capturedVerifyOpts.audience, 'test-google-client-id.apps.googleusercontent.com');
      assert.equal(updatedArgs.where.id, 'user-internal-1');
      assert.equal(updatedArgs.data.google_id, 'google-sub-123');
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.message, 'Login berhasil.');
      assert.equal(res.body.data.user.email, 'verifikator@lpmq.kemenag.go.id');
      assert.deepEqual(res.body.data.user.roles, ['VERIFIKATOR']);
      const decoded = jwt.verify(res.body.data.token, ENV.JWT_SECRET);
      assert.equal(decoded.userId, 'user-internal-1');
      assert.deepEqual(decoded.roles, ['VERIFIKATOR']);
    }
  );
});

test('POST /api/v1/auth/google untuk email baru mengembalikan NEEDS_REGISTRATION + onboardingToken tanpa membuat User aktif', async () => {
  const origUserCreate = prisma.user.create;
  let userCreateCalled = false;
  prisma.user.create = async () => {
    userCreateCalled = true;
    throw new Error('Tidak boleh membuat user sebelum mengisi formulir pendaftaran');
  };

  try {
    await withGoogleMocks(
      {
        verifyIdToken: async () => ({
          getPayload: () => ({
            sub: 'google-new-999',
            email: 'penerbit.baru@example.com',
            email_verified: true,
            name: 'Penerbit Al-Hidayah',
            picture: 'https://lh3.googleusercontent.com/avatar.jpg',
          }),
        }),
        userFindFirst: async () => null,
        regFindFirst: async () => null,
      },
      async () => {
        const result = await authService.loginWithGoogle({
          credential: 'valid-new-user-jwt',
          req: { headers: {}, ip: '127.0.0.1' },
        });

        assert.equal(userCreateCalled, false);
        assert.equal(result.status, 'NEEDS_REGISTRATION');
        assert.equal(result.token, undefined);
        assert.deepEqual(result.profile, {
          email: 'penerbit.baru@example.com',
          name: 'Penerbit Al-Hidayah',
          picture: 'https://lh3.googleusercontent.com/avatar.jpg',
        });

        const decoded = jwt.verify(result.onboardingToken, ENV.JWT_SECRET);
        assert.equal(decoded.purpose, 'google-publisher-onboarding');
        assert.equal(decoded.email, 'penerbit.baru@example.com');
        assert.equal(decoded.googleId, 'google-new-999');
        assert.equal(decoded.name, 'Penerbit Al-Hidayah');
      }
    );
  } finally {
    prisma.user.create = origUserCreate;
  }
});

test('POST /api/v1/auth/google untuk email yang sedang DIAJUKAN / PERLU_PERBAIKAN / DITOLAK mengembalikan REGISTRATION_STATUS tanpa token login', async () => {
  for (const regStatus of ['DIAJUKAN', 'PERLU_PERBAIKAN', 'DITOLAK']) {
    await withGoogleMocks(
      {
        verifyIdToken: async () => ({
          getPayload: () => ({
            sub: 'google-pending-1',
            email: 'calon@penerbit.co.id',
            email_verified: true,
            name: 'Calon Penerbit',
          }),
        }),
        userFindFirst: async () => ({
          id: 'user-pending-1',
          name: 'Calon Penerbit',
          email: 'calon@penerbit.co.id',
          google_id: 'google-pending-1',
          status: 'INACTIVE',
          roles: [{ role: { code: 'PENERBIT' } }],
          publisher: null,
          publisher_registration: {
            registration_code: 'REG-PUB-ABCD1234',
            status: regStatus,
            reason: regStatus === 'DIAJUKAN' ? null : 'Berkas akta kurang jelas.',
          },
        }),
      },
      async () => {
        const result = await authService.loginWithGoogle({
          credential: 'pending-user-jwt',
          req: { headers: {}, ip: '127.0.0.1' },
        });

        assert.equal(result.status, 'REGISTRATION_STATUS');
        assert.equal(result.registrationStatus, regStatus);
        assert.equal(result.registrationCode, 'REG-PUB-ABCD1234');
        assert.equal(result.email, 'calon@penerbit.co.id');
        assert.equal(result.token, undefined);
      }
    );
  }
});

test('POST /api/v1/auth/google menolak token tidak valid, email belum terverifikasi, dan akun aktif yang dinonaktifkan Admin', async () => {
  await withGoogleMocks(
    {
      verifyIdToken: async () => {
        throw new Error('Wrong number of segments in token');
      },
    },
    async () => {
      await assert.rejects(
        () => authService.loginWithGoogle({ credential: 'bad-token' }),
        (err) => err.statusCode === 401 && /tidak valid/i.test(err.message)
      );
    }
  );

  await withGoogleMocks(
    {
      verifyIdToken: async () => ({
        getPayload: () => ({
          sub: 'google-unverified',
          email: 'unverified@example.com',
          email_verified: false,
          name: 'Belum Verifikasi',
        }),
      }),
    },
    async () => {
      await assert.rejects(
        () => authService.loginWithGoogle({ credential: 'unverified-email-token' }),
        (err) => err.statusCode === 401 && /belum terverifikasi/i.test(err.message)
      );
    }
  );

  await withGoogleMocks(
    {
      verifyIdToken: async () => ({
        getPayload: () => ({
          sub: 'google-disabled-user',
          email: 'nonaktif@example.com',
          email_verified: true,
          name: 'Akun Nonaktif',
        }),
      }),
      userFindFirst: async () => ({
        id: 'user-inactive-1',
        name: 'Akun Nonaktif',
        email: 'nonaktif@example.com',
        google_id: 'google-disabled-user',
        status: 'INACTIVE',
        roles: [{ role: { code: 'PENERBIT' } }],
        publisher: { id: 'pub-1', verification_status: 'VERIFIED' },
        publisher_registration: { registration_code: 'REG-PUB-APPROVED', status: 'DISETUJUI', reason: null },
      }),
    },
    async () => {
      await assert.rejects(
        () => authService.loginWithGoogle({ credential: 'disabled-account-token' }),
        (err) => err.statusCode === 403 && /dinonaktifkan/i.test(err.message)
      );
    }
  );
});
