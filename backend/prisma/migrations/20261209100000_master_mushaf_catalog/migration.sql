-- Katalog master mushaf dikelola admin (tab "Kelola Master" pada menu Permohonan Master),
-- menggantikan daftar tetap MASTER_MUSHAF_TYPES di kode.

-- AlterTable: master di surat dibekukan per permohonan; jumlah kode pilihan kini mengikuti katalog
ALTER TABLE `master_mushaf_requests` ADD COLUMN `letter_items` JSON NULL,
    MODIFY `mushaf_type` TEXT NOT NULL;

-- CreateTable
CREATE TABLE `master_mushaf_catalog_items` (
    `id` VARCHAR(191) NOT NULL,
    `code` VARCHAR(60) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `category` VARCHAR(20) NOT NULL DEFAULT 'LAINNYA',
    `download_url` VARCHAR(1000) NULL,
    `display_order` INTEGER NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `master_catalog_code_key`(`code`),
    INDEX `master_catalog_active_order_idx`(`is_active`, `display_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 13 master yang sebelumnya ditulis langsung di kode, dengan kode yang sama agar permohonan
-- lama tetap cocok. Urutan dan kategori mengikuti pengelompokan formulir sebelumnya.
-- Tautan unduh masih kosong: diisi admin melalui tab "Kelola Master".
INSERT INTO `master_mushaf_catalog_items`
    (`id`, `code`, `name`, `category`, `download_url`, `display_order`, `is_active`, `created_at`, `updated_at`)
VALUES
    (UUID(), 'MUSHAF_30_JUZ_USMAN_TOHA', 'Mushaf 30 Juz Khat Usman Toha', 'MUSHAF', NULL, 0, true, NOW(3), NOW(3)),
    (UUID(), 'MUSHAF_30_JUZ_ISEP_MISBAH', 'Mushaf 30 Juz Khat Isep Misbah', 'MUSHAF', NULL, 1, true, NOW(3), NOW(3)),
    (UUID(), 'MUSHAF_30_JUZ_ISEP_MISBAH_TAJWID', 'Mushaf 30 Juz Khat Isep Misbah Tajwid Warna', 'MUSHAF', NULL, 2, true, NOW(3), NOW(3)),
    (UUID(), 'MUSHAF_TERJEMAH_ISEP_MISBAH', 'Mushaf Terjemah Khat Isep Misbah', 'MUSHAF', NULL, 3, true, NOW(3), NOW(3)),
    (UUID(), 'YASIN_TAHLIL', 'Yasin dan Tahlil', 'MUSHAF', NULL, 4, true, NOW(3), NOW(3)),
    (UUID(), 'MUSHAF_ISYARAT_30_JUZ_KITABAH', 'Mushaf Al-Qur''an Isyarat 30 Juz Metode Kitabah', 'ISYARAT', NULL, 5, true, NOW(3), NOW(3)),
    (UUID(), 'MUSHAF_ISYARAT_30_JUZ_TILAWAH', 'Mushaf Al-Qur''an Isyarat 30 Juz Metode Tilawah', 'ISYARAT', NULL, 6, true, NOW(3), NOW(3)),
    (UUID(), 'JUZ_AMMA_ISYARAT_KITABAH', 'Juz Amma Isyarat Metode Kitabah', 'ISYARAT', NULL, 7, true, NOW(3), NOW(3)),
    (UUID(), 'JUZ_AMMA_ISYARAT_TILAWAH', 'Juz Amma Isyarat Metode Tilawah', 'ISYARAT', NULL, 8, true, NOW(3), NOW(3)),
    (UUID(), 'PANDUAN_BELAJAR_ISYARAT', 'Panduan Belajar Membaca Mushaf Al-Qur''an Isyarat', 'ISYARAT', NULL, 9, true, NOW(3), NOW(3)),
    (UUID(), 'PEDOMAN_ISYARAT_PDSRW', 'Pedoman Membaca Mushaf Al-Qur''an Isyarat bagi PDSRW', 'ISYARAT', NULL, 10, true, NOW(3), NOW(3)),
    (UUID(), 'MUSHAF_BRAILLE_TERJEMAH', 'Mushaf Al-Qur''an dalam Huruf Arab Braille dan Terjemahnya', 'BRAILLE', NULL, 11, true, NOW(3), NOW(3)),
    (UUID(), 'PEDOMAN_BRAILLE', 'Pedoman Membaca dan Menulis Al-Qur''an Braille', 'BRAILLE', NULL, 12, true, NOW(3), NOW(3));
