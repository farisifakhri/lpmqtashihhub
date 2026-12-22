-- Pembinaan pentashihan & pengawasan mushaf: kegiatan, tim, peserta, materi, instrumen, pemeriksaan, temuan, sanksi.
-- CreateTable
CREATE TABLE `supervision_activities` (
    `id` VARCHAR(191) NOT NULL,
    `activity_no` VARCHAR(60) NOT NULL,
    `kind` ENUM('PEMBINAAN', 'PENGAWASAN') NOT NULL,
    `title` VARCHAR(255) NOT NULL,
    `scale` VARCHAR(20) NOT NULL,
    `province` VARCHAR(120) NULL,
    `location` VARCHAR(255) NULL,
    `starts_on` DATE NOT NULL,
    `ends_on` DATE NOT NULL,
    `objective` TEXT NULL,
    `status` ENUM('DRAF', 'DIAJUKAN', 'DIKEMBALIKAN', 'DISETUJUI', 'BERLANGSUNG', 'MENUNGGU_LAPORAN', 'SELESAI', 'DIBATALKAN') NOT NULL DEFAULT 'DRAF',
    `coaching_type` VARCHAR(40) NULL,
    `method` VARCHAR(20) NULL,
    `object_type` VARCHAR(40) NULL,
    `instrument_id` VARCHAR(191) NULL,
    `assignment_letter_no` VARCHAR(80) NULL,
    `letter_snapshot` JSON NULL,
    `decision_note` TEXT NULL,
    `report_summary` TEXT NULL,
    `recommendation` TEXT NULL,
    `report_snapshot` JSON NULL,
    `reminded_on` DATE NULL,
    `created_by_id` VARCHAR(191) NOT NULL,
    `approved_by_id` VARCHAR(191) NULL,
    `approved_at` DATETIME(3) NULL,
    `ratified_by_id` VARCHAR(191) NULL,
    `ratified_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `supervision_activities_activity_no_key`(`activity_no`),
    UNIQUE INDEX `supervision_activities_assignment_letter_no_key`(`assignment_letter_no`),
    INDEX `supervision_activities_kind_status_starts_on_idx`(`kind`, `status`, `starts_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supervision_members` (
    `id` VARCHAR(191) NOT NULL,
    `activity_id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `role` VARCHAR(10) NOT NULL,

    UNIQUE INDEX `supervision_members_activity_id_user_id_key`(`activity_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supervision_participants` (
    `id` VARCHAR(191) NOT NULL,
    `activity_id` VARCHAR(191) NOT NULL,
    `publisher_id` VARCHAR(191) NULL,
    `user_id` VARCHAR(191) NULL,
    `name` VARCHAR(255) NOT NULL,
    `attendance` VARCHAR(20) NOT NULL DEFAULT 'DIUNDANG',
    `confirmed_at` DATETIME(3) NULL,
    `pre_score` INTEGER NULL,
    `post_score` INTEGER NULL,
    `feedback` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `supervision_participants_activity_id_publisher_id_key`(`activity_id`, `publisher_id`),
    UNIQUE INDEX `supervision_participants_activity_id_user_id_key`(`activity_id`, `user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `coaching_materials` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(255) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `file_id` VARCHAR(191) NOT NULL,
    `valid_from` DATE NOT NULL,
    `valid_until` DATE NULL,
    `status` ENUM('USULAN', 'BERLAKU', 'DITARIK') NOT NULL DEFAULT 'BERLAKU',
    `created_by_id` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `coaching_materials_title_version_key`(`title`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supervision_materials` (
    `activity_id` VARCHAR(191) NOT NULL,
    `material_id` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`activity_id`, `material_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inspection_instruments` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `status` ENUM('USULAN', 'BERLAKU', 'DITARIK') NOT NULL DEFAULT 'USULAN',
    `created_by_id` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `inspection_instruments_name_version_key`(`name`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inspection_instrument_items` (
    `id` VARCHAR(191) NOT NULL,
    `instrument_id` VARCHAR(191) NOT NULL,
    `position` INTEGER NOT NULL,
    `question` VARCHAR(500) NOT NULL,
    `answer_type` VARCHAR(20) NOT NULL,
    `required` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `inspection_instrument_items_instrument_id_position_key`(`instrument_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mushaf_inventory` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(255) NOT NULL,
    `publisher_id` VARCHAR(191) NULL,
    `publisher_name` VARCHAR(255) NOT NULL,
    `stt_document_id` VARCHAR(191) NULL,
    `stt_number` VARCHAR(191) NULL,
    `origin` VARCHAR(20) NOT NULL,
    `format` VARCHAR(120) NULL,
    `print_year` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `mushaf_inventory_title_idx`(`title`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inspections` (
    `id` VARCHAR(191) NOT NULL,
    `activity_id` VARCHAR(191) NOT NULL,
    `mushaf_id` VARCHAR(191) NOT NULL,
    `inspector_id` VARCHAR(191) NOT NULL,
    `client_key` VARCHAR(64) NOT NULL,
    `inspected_at` DATETIME(3) NOT NULL,
    `place` VARCHAR(255) NOT NULL,
    `province` VARCHAR(120) NULL,
    `latitude` DOUBLE NULL,
    `longitude` DOUBLE NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `inspections_client_key_key`(`client_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inspection_answers` (
    `id` VARCHAR(191) NOT NULL,
    `inspection_id` VARCHAR(191) NOT NULL,
    `item_id` VARCHAR(191) NOT NULL,
    `answer` VARCHAR(1000) NOT NULL,
    `note` VARCHAR(1000) NULL,

    UNIQUE INDEX `inspection_answers_inspection_id_item_id_key`(`inspection_id`, `item_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `findings` (
    `id` VARCHAR(191) NOT NULL,
    `finding_no` VARCHAR(60) NOT NULL,
    `inspection_id` VARCHAR(191) NULL,
    `mushaf_id` VARCHAR(191) NOT NULL,
    `publisher_id` VARCHAR(191) NULL,
    `error_type` VARCHAR(120) NOT NULL,
    `severity` ENUM('KRITIS', 'MAYOR', 'MINOR') NOT NULL,
    `surah` INTEGER NULL,
    `ayah` INTEGER NULL,
    `page` VARCHAR(60) NULL,
    `description` TEXT NOT NULL,
    `status` ENUM('BARU', 'TERVERIFIKASI', 'MENUNGGU_PENERBIT', 'DIPERIKSA_ULANG', 'DITUTUP') NOT NULL DEFAULT 'BARU',
    `due_on` DATE NULL,
    `no_response` BOOLEAN NOT NULL DEFAULT false,
    `sent_at` DATETIME(3) NULL,
    `reminded_on` DATE NULL,
    `closing_note` TEXT NULL,
    `closed_at` DATETIME(3) NULL,
    `verifier_id` VARCHAR(191) NULL,
    `recorded_by_id` VARCHAR(191) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `findings_finding_no_key`(`finding_no`),
    INDEX `findings_status_due_on_idx`(`status`, `due_on`),
    INDEX `findings_publisher_id_status_idx`(`publisher_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `finding_complaints` (
    `complaint_id` VARCHAR(191) NOT NULL,
    `finding_id` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`complaint_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `finding_responses` (
    `id` VARCHAR(191) NOT NULL,
    `finding_id` VARCHAR(191) NOT NULL,
    `content` TEXT NOT NULL,
    `sent_by_id` VARCHAR(191) NOT NULL,
    `sent_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `recheck_result` TEXT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `finding_coachings` (
    `finding_id` VARCHAR(191) NOT NULL,
    `activity_id` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`finding_id`, `activity_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sanction_recommendations` (
    `id` VARCHAR(191) NOT NULL,
    `finding_id` VARCHAR(191) NOT NULL,
    `form` VARCHAR(40) NOT NULL,
    `reason` TEXT NOT NULL,
    `decision` VARCHAR(20) NOT NULL DEFAULT 'MENUNGGU',
    `decision_note` TEXT NULL,
    `proposed_by_id` VARCHAR(191) NOT NULL,
    `decided_by_id` VARCHAR(191) NULL,
    `decided_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `supervision_files` (
    `id` VARCHAR(191) NOT NULL,
    `file_id` VARCHAR(191) NOT NULL,
    `activity_id` VARCHAR(191) NULL,
    `inspection_id` VARCHAR(191) NULL,
    `finding_id` VARCHAR(191) NULL,
    `response_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `audit_logs_subject_type_subject_id_idx` ON `audit_logs`(`subject_type`, `subject_id`);

-- AddForeignKey
ALTER TABLE `supervision_activities` ADD CONSTRAINT `supervision_activities_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_activities` ADD CONSTRAINT `supervision_activities_approved_by_id_fkey` FOREIGN KEY (`approved_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_activities` ADD CONSTRAINT `supervision_activities_ratified_by_id_fkey` FOREIGN KEY (`ratified_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_activities` ADD CONSTRAINT `supervision_activities_instrument_id_fkey` FOREIGN KEY (`instrument_id`) REFERENCES `inspection_instruments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_members` ADD CONSTRAINT `supervision_members_activity_id_fkey` FOREIGN KEY (`activity_id`) REFERENCES `supervision_activities`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_members` ADD CONSTRAINT `supervision_members_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_participants` ADD CONSTRAINT `supervision_participants_activity_id_fkey` FOREIGN KEY (`activity_id`) REFERENCES `supervision_activities`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_participants` ADD CONSTRAINT `supervision_participants_publisher_id_fkey` FOREIGN KEY (`publisher_id`) REFERENCES `publishers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_participants` ADD CONSTRAINT `supervision_participants_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `coaching_materials` ADD CONSTRAINT `coaching_materials_file_id_fkey` FOREIGN KEY (`file_id`) REFERENCES `stored_files`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `coaching_materials` ADD CONSTRAINT `coaching_materials_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_materials` ADD CONSTRAINT `supervision_materials_activity_id_fkey` FOREIGN KEY (`activity_id`) REFERENCES `supervision_activities`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_materials` ADD CONSTRAINT `supervision_materials_material_id_fkey` FOREIGN KEY (`material_id`) REFERENCES `coaching_materials`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inspection_instruments` ADD CONSTRAINT `inspection_instruments_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inspection_instrument_items` ADD CONSTRAINT `inspection_instrument_items_instrument_id_fkey` FOREIGN KEY (`instrument_id`) REFERENCES `inspection_instruments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mushaf_inventory` ADD CONSTRAINT `mushaf_inventory_publisher_id_fkey` FOREIGN KEY (`publisher_id`) REFERENCES `publishers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mushaf_inventory` ADD CONSTRAINT `mushaf_inventory_stt_document_id_fkey` FOREIGN KEY (`stt_document_id`) REFERENCES `official_documents`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inspections` ADD CONSTRAINT `inspections_activity_id_fkey` FOREIGN KEY (`activity_id`) REFERENCES `supervision_activities`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inspections` ADD CONSTRAINT `inspections_mushaf_id_fkey` FOREIGN KEY (`mushaf_id`) REFERENCES `mushaf_inventory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inspections` ADD CONSTRAINT `inspections_inspector_id_fkey` FOREIGN KEY (`inspector_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inspection_answers` ADD CONSTRAINT `inspection_answers_inspection_id_fkey` FOREIGN KEY (`inspection_id`) REFERENCES `inspections`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inspection_answers` ADD CONSTRAINT `inspection_answers_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `inspection_instrument_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `findings` ADD CONSTRAINT `findings_inspection_id_fkey` FOREIGN KEY (`inspection_id`) REFERENCES `inspections`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `findings` ADD CONSTRAINT `findings_mushaf_id_fkey` FOREIGN KEY (`mushaf_id`) REFERENCES `mushaf_inventory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `findings` ADD CONSTRAINT `findings_publisher_id_fkey` FOREIGN KEY (`publisher_id`) REFERENCES `publishers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `findings` ADD CONSTRAINT `findings_verifier_id_fkey` FOREIGN KEY (`verifier_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `findings` ADD CONSTRAINT `findings_recorded_by_id_fkey` FOREIGN KEY (`recorded_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `finding_complaints` ADD CONSTRAINT `finding_complaints_complaint_id_fkey` FOREIGN KEY (`complaint_id`) REFERENCES `complaints`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `finding_complaints` ADD CONSTRAINT `finding_complaints_finding_id_fkey` FOREIGN KEY (`finding_id`) REFERENCES `findings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `finding_responses` ADD CONSTRAINT `finding_responses_finding_id_fkey` FOREIGN KEY (`finding_id`) REFERENCES `findings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `finding_responses` ADD CONSTRAINT `finding_responses_sent_by_id_fkey` FOREIGN KEY (`sent_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `finding_coachings` ADD CONSTRAINT `finding_coachings_finding_id_fkey` FOREIGN KEY (`finding_id`) REFERENCES `findings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `finding_coachings` ADD CONSTRAINT `finding_coachings_activity_id_fkey` FOREIGN KEY (`activity_id`) REFERENCES `supervision_activities`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sanction_recommendations` ADD CONSTRAINT `sanction_recommendations_finding_id_fkey` FOREIGN KEY (`finding_id`) REFERENCES `findings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sanction_recommendations` ADD CONSTRAINT `sanction_recommendations_proposed_by_id_fkey` FOREIGN KEY (`proposed_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sanction_recommendations` ADD CONSTRAINT `sanction_recommendations_decided_by_id_fkey` FOREIGN KEY (`decided_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_files` ADD CONSTRAINT `supervision_files_file_id_fkey` FOREIGN KEY (`file_id`) REFERENCES `stored_files`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_files` ADD CONSTRAINT `supervision_files_activity_id_fkey` FOREIGN KEY (`activity_id`) REFERENCES `supervision_activities`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_files` ADD CONSTRAINT `supervision_files_inspection_id_fkey` FOREIGN KEY (`inspection_id`) REFERENCES `inspections`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_files` ADD CONSTRAINT `supervision_files_finding_id_fkey` FOREIGN KEY (`finding_id`) REFERENCES `findings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supervision_files` ADD CONSTRAINT `supervision_files_response_id_fkey` FOREIGN KEY (`response_id`) REFERENCES `finding_responses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

