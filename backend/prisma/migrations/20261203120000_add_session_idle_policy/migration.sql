CREATE TABLE `session_idle_policies` (
    `id` VARCHAR(191) NOT NULL,
    `role` ENUM('SUPERADMIN', 'ADMIN_INTERNAL', 'PENERBIT', 'VERIFIKATOR', 'DISTRIBUTOR', 'PENTASHIH', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'PENANDATANGAN', 'PEMARAF') NULL,
    `idle_minutes` INTEGER NOT NULL,
    `updated_by_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `session_idle_policies_role_key`(`role`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `session_idle_policies`
    ADD CONSTRAINT `session_idle_policies_updated_by_id_fkey`
    FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Nilai umum awal: 60 menit, sesuai permintaan. Peran tanpa baris sendiri memakai nilai ini.
INSERT INTO `session_idle_policies` (`id`, `role`, `idle_minutes`, `created_at`, `updated_at`)
VALUES (UUID(), NULL, 60, NOW(3), NOW(3));
