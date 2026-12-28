-- Verifikasi dua langkah (TOTP) per akun. Hanya menambah tabel; akun lama tidak berubah.
CREATE TABLE `user_two_factors` (
    `user_id` VARCHAR(191) NOT NULL,
    `secret` TEXT NOT NULL,
    `enabled_at` DATETIME(3) NULL,
    `last_step` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `user_two_factors` ADD CONSTRAINT `user_two_factors_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
