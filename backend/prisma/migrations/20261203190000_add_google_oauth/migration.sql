-- AlterTable
ALTER TABLE `users`
    MODIFY `password_hash` VARCHAR(191) NULL,
    ADD COLUMN `google_id` VARCHAR(191) NULL,
    ADD COLUMN `auth_provider` VARCHAR(191) NOT NULL DEFAULT 'LOCAL';

-- CreateIndex
CREATE UNIQUE INDEX `users_google_id_key` ON `users`(`google_id`);
