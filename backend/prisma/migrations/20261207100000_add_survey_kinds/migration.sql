CREATE TABLE `survey_kinds` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `description` TEXT NULL,
    `mutu_labels` JSON NULL,
    `show_landing` BOOLEAN NOT NULL DEFAULT false,
    `is_standard` BOOLEAN NOT NULL DEFAULT false,
    `is_archived` BOOLEAN NOT NULL DEFAULT false,
    `sort_order` INTEGER NOT NULL DEFAULT 100,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `survey_kinds_code_key`(`code`),
    INDEX `survey_kinds_is_archived_sort_order_idx`(`is_archived`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Jenis baku: nilai `kind` yang sudah dipakai data lama, supaya survei lama tetap cocok.
INSERT INTO `survey_kinds` (`id`, `code`, `name`, `description`, `mutu_labels`, `show_landing`, `is_standard`, `sort_order`, `created_at`, `updated_at`) VALUES
  (UUID(), 'IKM', 'Indeks Kepuasan Masyarakat', 'Survei kepuasan pengguna layanan menurut Pedoman Menteri PANRB No. 9 Tahun 2024.', NULL, true, true, 1, NOW(3), NOW(3)),
  (UUID(), 'IPAK', 'Indeks Persepsi Anti Korupsi', 'Survei persepsi anti korupsi; label mutu mengikuti kategori IPAK BPS.', '{"A":"Bersih dari korupsi","B":"Cukup bersih dari korupsi","C":"Kurang bersih dari korupsi","D":"Tidak bersih dari korupsi"}', true, true, 2, NOW(3), NOW(3)),
  (UUID(), 'LAINNYA', 'Lainnya', 'Survei di luar IKM dan IPAK.', NULL, false, true, 3, NOW(3), NOW(3));

-- Jenis lain yang terlanjur ada di data (mis. hasil impor) ikut didaftarkan agar tidak hilang dari daftar.
INSERT INTO `survey_kinds` (`id`, `code`, `name`, `is_standard`, `sort_order`, `created_at`, `updated_at`)
SELECT UUID(), s.`kind`, s.`kind`, false, 100, NOW(3), NOW(3)
FROM (SELECT DISTINCT `kind` FROM `surveys` WHERE `kind` IS NOT NULL AND `kind` <> '') s
WHERE NOT EXISTS (SELECT 1 FROM `survey_kinds` k WHERE k.`code` = s.`kind`);
