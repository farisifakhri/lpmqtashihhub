import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatMasterRequestAddress,
  pickPublisherAddress,
  resolvePublisherShippingAddress,
} from '../../src/services/publisher-address.service.js';

// Alamat label pengiriman ke penerbit diisi otomatis dari data penerbit yang sudah ada.

test('profil penerbit menjadi sumber utama alamat', () => {
  const result = pickPublisherAddress({
    publisher: { address: '  Jl. Menara No. 25, Kudus ' },
    submission: { address: 'Alamat pendaftaran' },
  });
  assert.deepEqual(result, { address: 'Jl. Menara No. 25, Kudus', source: 'PROFIL_PENERBIT', source_label: 'Profil penerbit' });
});

test('profil kosong: pakai alamat formulir pendaftaran penerbit', () => {
  const result = pickPublisherAddress({ publisher: { address: '' }, submission: { address: 'Jl. Medan Merdeka Barat No. 7, Jakarta' } });
  assert.equal(result.address, 'Jl. Medan Merdeka Barat No. 7, Jakarta');
  assert.equal(result.source, 'PENDAFTARAN_PENERBIT');
});

test('permohonan master dilengkapi wilayah dan kode pos tanpa pengulangan', () => {
  assert.equal(
    formatMasterRequestAddress({ address: 'Jl. Kauman No. 3, Kudus', district_name: 'Kota Kudus', regency_name: 'Kudus', province_name: 'Jawa Tengah', postal_code: '59315' }),
    'Jl. Kauman No. 3, Kudus, Kota Kudus, Jawa Tengah 59315',
  );
  const result = pickPublisherAddress({ publisher: {}, masterRequest: { address: 'Jl. Kauman No. 3', regency_name: 'Kudus', postal_code: '' } });
  assert.equal(result.address, 'Jl. Kauman No. 3, Kudus');
  assert.equal(result.source, 'PERMOHONAN_MASTER');
});

test('terakhir memakai alamat dari data pengajuan, lalu kosong bila tidak ada sama sekali', () => {
  assert.equal(pickPublisherAddress({ metadata: { alamat_penerbit: 'Jl. Lama No. 1' } }).source, 'DATA_PENGAJUAN');
  assert.deepEqual(pickPublisherAddress({}), { address: '', source: null, source_label: null });
});

test('resolve hanya menanyakan sumber lain bila profil penerbit kosong', async () => {
  let queried = 0;
  const db = {
    publisherRegistration: { findUnique: async () => { queried += 1; return { address: 'Jl. Pendaftaran No. 9' }; } },
    masterMushafRequest: { findFirst: async () => { queried += 1; return null; } },
  };
  const full = await resolvePublisherShippingAddress({ publisher_id: 'p1', publisher: { address: 'Jl. Profil' } }, db);
  assert.equal(full.address, 'Jl. Profil');
  assert.equal(queried, 0);

  const empty = await resolvePublisherShippingAddress({ publisher_id: 'p1', publisher: { address: null } }, db);
  assert.equal(empty.address, 'Jl. Pendaftaran No. 9');
  assert.equal(empty.source, 'PENDAFTARAN_PENERBIT');
});
