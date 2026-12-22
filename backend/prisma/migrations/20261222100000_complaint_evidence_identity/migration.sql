-- Minta bukti ke pengadu, identitas pengadu terenkripsi di tabel terpisah, dan penanda temuan terbukti.
-- Data lama tidak diubah di sini: jalankan `npm run complaints:encrypt` setelah COMPLAINT_IDENTITY_KEY diisi.
ALTER TABLE `complaints` MODIFY `status` ENUM('MENUNGGU_VERIFIKASI', 'DITERIMA', 'DITOLAK', 'DALAM_PROSES', 'MENUNGGU_TINDAK_LANJUT', 'SELESAI', 'BUTUH_BUKTI') NOT NULL DEFAULT 'MENUNGGU_VERIFIKASI',
    MODIFY `reporter_name` VARCHAR(255) NULL,
    MODIFY `reporter_gender` ENUM('LAKI_LAKI', 'PEREMPUAN') NULL,
    MODIFY `reporter_age` INTEGER NULL,
    MODIFY `reporter_occupation` VARCHAR(120) NULL,
    MODIFY `address` TEXT NULL,
    MODIFY `postal_code` VARCHAR(10) NULL,
    MODIFY `phone` VARCHAR(30) NULL,
    MODIFY `email` VARCHAR(255) NULL;

ALTER TABLE `complaint_status_histories` MODIFY `status` ENUM('MENUNGGU_VERIFIKASI', 'DITERIMA', 'DITOLAK', 'DALAM_PROSES', 'MENUNGGU_TINDAK_LANJUT', 'SELESAI', 'BUTUH_BUKTI') NOT NULL;

ALTER TABLE `complaint_attachments` MODIFY `attachment_type` ENUM('SURAT_TANDA_TASHIH', 'COVER_MUSHAF', 'HALAMAN_SALAH', 'TINDAK_LANJUT', 'BUKTI_TAMBAHAN') NOT NULL;

ALTER TABLE `findings` ADD COLUMN `verified_at` DATETIME(3) NULL;

CREATE TABLE `complaint_reporters` (
    `complaint_id` VARCHAR(191) NOT NULL,
    `data` TEXT NOT NULL,

    PRIMARY KEY (`complaint_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `complaint_reporters` ADD CONSTRAINT `complaint_reporters_complaint_id_fkey` FOREIGN KEY (`complaint_id`) REFERENCES `complaints`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
