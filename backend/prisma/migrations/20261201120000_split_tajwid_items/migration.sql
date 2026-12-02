-- Pisahkan item "Tajwid Warna / Kode Tajwid" menjadi dua item tambahan mandiri (tarif & SLA sama per item).
-- Item TAJWID lama dinonaktifkan (bukan dihapus) agar pengajuan lama yang merujuknya tetap utuh.

INSERT INTO `jenis_naskah_items`
  (`id`, `code`, `name`, `group_number`, `role`, `service_kind`, `unit_fee_rate`, `fee_per_unit`, `duration_initial`, `duration_revision`, `duration_dummy`, `covers_item_code`, `status`, `created_at`, `updated_at`)
SELECT UUID(), 'TAJWID_WARNA', 'Tajwid Warna', 3, 'TAMBAHAN', 'CETAK', 1, 500000.00, 7, 5, 4, NULL, 'ACTIVE', NOW(3), NOW(3)
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `jenis_naskah_items` WHERE `code` = 'TAJWID_WARNA');

INSERT INTO `jenis_naskah_items`
  (`id`, `code`, `name`, `group_number`, `role`, `service_kind`, `unit_fee_rate`, `fee_per_unit`, `duration_initial`, `duration_revision`, `duration_dummy`, `covers_item_code`, `status`, `created_at`, `updated_at`)
SELECT UUID(), 'TAJWID_KODE', 'Kode Tajwid', 3, 'TAMBAHAN', 'CETAK', 1, 500000.00, 7, 5, 4, NULL, 'ACTIVE', NOW(3), NOW(3)
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `jenis_naskah_items` WHERE `code` = 'TAJWID_KODE');

UPDATE `jenis_naskah_items` SET `status` = 'INACTIVE', `updated_at` = NOW(3) WHERE `code` = 'TAJWID';
