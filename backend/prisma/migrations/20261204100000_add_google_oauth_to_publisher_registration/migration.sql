-- AlterTable
ALTER TABLE `publisher_registrations`
    ADD COLUMN `google_id` VARCHAR(191) NULL,
    ADD COLUMN `auth_provider` VARCHAR(191) NOT NULL DEFAULT 'LOCAL';
