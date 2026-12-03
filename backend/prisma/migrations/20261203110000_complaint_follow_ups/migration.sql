-- Penindaklanjut pengaduan dan isi tindak lanjutnya (teks; kesalahan cetak boleh dilampiri PDF).

-- CreateTable
CREATE TABLE `complaint_follow_ups` (
    `id` VARCHAR(191) NOT NULL,
    `complaint_id` VARCHAR(191) NOT NULL,
    `note` TEXT NOT NULL,
    `user_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `complaint_follow_ups_created_idx`(`complaint_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable
ALTER TABLE `complaint_attachments`
    ADD COLUMN `follow_up_id` VARCHAR(191) NULL,
    MODIFY `attachment_type` ENUM('SURAT_TANDA_TASHIH', 'COVER_MUSHAF', 'HALAMAN_SALAH', 'TINDAK_LANJUT') NOT NULL;

-- AddForeignKey
ALTER TABLE `complaint_follow_ups` ADD CONSTRAINT `complaint_follow_ups_complaint_id_fkey` FOREIGN KEY (`complaint_id`) REFERENCES `complaints`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaint_follow_ups` ADD CONSTRAINT `complaint_follow_ups_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaint_attachments` ADD CONSTRAINT `complaint_attachments_follow_up_id_fkey` FOREIGN KEY (`follow_up_id`) REFERENCES `complaint_follow_ups`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE `complaint_assignees` (
    `complaint_id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `complaint_assignees_user_idx`(`user_id`),
    PRIMARY KEY (`complaint_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `complaint_assignees` ADD CONSTRAINT `complaint_assignees_complaint_id_fkey` FOREIGN KEY (`complaint_id`) REFERENCES `complaints`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `complaint_assignees` ADD CONSTRAINT `complaint_assignees_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Pengaduan yang sudah diterima kini langsung berada di tab Tindak Lanjut
INSERT INTO `complaint_status_histories` (`id`, `complaint_id`, `status`, `note`, `created_at`)
SELECT UUID(), `id`, 'MENUNGGU_TINDAK_LANJUT', 'Pengaduan diteruskan kepada petugas LPMQ untuk ditindaklanjuti.', UTC_TIMESTAMP(3)
FROM `complaints` WHERE `status` = 'DITERIMA';

UPDATE `complaints` SET `status` = 'MENUNGGU_TINDAK_LANJUT', `updated_at` = UTC_TIMESTAMP(3) WHERE `status` = 'DITERIMA';
