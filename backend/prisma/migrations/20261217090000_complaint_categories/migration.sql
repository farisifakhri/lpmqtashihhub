-- Kategori pengaduan dapat dikelola admin (CRUD). Pengaduan pelayanan kini menyimpan teks nama kategori
-- (sama seperti error_type pada kesalahan cetak), bukan kode enum.

-- CreateTable
CREATE TABLE `complaint_categories` (
    `id` VARCHAR(191) NOT NULL,
    `type` ENUM('KESALAHAN_CETAK', 'PELAYANAN') NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `complaint_categories_type_name_key`(`type`, `name`),
    INDEX `complaint_categories_type_order_idx`(`type`, `sort_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Kode enum lama -> teks nama kategori
ALTER TABLE `complaints` MODIFY `service_category` VARCHAR(120) NULL;
UPDATE `complaints` SET `service_category` = 'Kesalahan penetapan biaya PNBP layanan tashih' WHERE `service_category` = 'BIAYA_PNBP';
UPDATE `complaints` SET `service_category` = 'Keterlambatan proses pentashihan master mushaf' WHERE `service_category` = 'KETERLAMBATAN_PENTASHIHAN';
UPDATE `complaints` SET `service_category` = 'Pengaduan Lainnya' WHERE `service_category` = 'LAINNYA';

-- Data awal = daftar yang sebelumnya tertanam di kode
INSERT INTO `complaint_categories` (`id`, `type`, `name`, `sort_order`, `updated_at`) VALUES
    (UUID(), 'PELAYANAN', 'Kesalahan penetapan biaya PNBP layanan tashih', 1, CURRENT_TIMESTAMP(3)),
    (UUID(), 'PELAYANAN', 'Keterlambatan proses pentashihan master mushaf', 2, CURRENT_TIMESTAMP(3)),
    (UUID(), 'PELAYANAN', 'Pengaduan Lainnya', 3, CURRENT_TIMESTAMP(3)),
    (UUID(), 'KESALAHAN_CETAK', 'Kesalahan huruf', 1, CURRENT_TIMESTAMP(3)),
    (UUID(), 'KESALAHAN_CETAK', 'Kesalahan harakat atau tanda baca', 2, CURRENT_TIMESTAMP(3)),
    (UUID(), 'KESALAHAN_CETAK', 'Kesalahan tanda waqaf', 3, CURRENT_TIMESTAMP(3)),
    (UUID(), 'KESALAHAN_CETAK', 'Kata atau ayat hilang', 4, CURRENT_TIMESTAMP(3)),
    (UUID(), 'KESALAHAN_CETAK', 'Kata atau ayat berulang', 5, CURRENT_TIMESTAMP(3)),
    (UUID(), 'KESALAHAN_CETAK', 'Urutan halaman/ayat tidak sesuai', 6, CURRENT_TIMESTAMP(3)),
    (UUID(), 'KESALAHAN_CETAK', 'Halaman hilang, rusak, atau tidak terbaca', 7, CURRENT_TIMESTAMP(3)),
    (UUID(), 'KESALAHAN_CETAK', 'Kesalahan penomoran ayat/surah/juz', 8, CURRENT_TIMESTAMP(3)),
    (UUID(), 'KESALAHAN_CETAK', 'Lainnya', 9, CURRENT_TIMESTAMP(3));
