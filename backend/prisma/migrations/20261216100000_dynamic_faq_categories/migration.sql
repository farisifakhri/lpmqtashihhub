CREATE TABLE `landing_page_faq_categories` (
    `code` VARCHAR(64) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    UNIQUE INDEX `landing_page_faq_categories_name_key`(`name`),
    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `landing_page_faq_categories` (`code`, `name`, `created_at`, `updated_at`) VALUES
    ('LAYANAN_TASHIH_ONLINE', 'Layanan Tashih Online', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
    ('MUSHAF_STANDAR_INDONESIA', 'Mushaf Standar Indonesia', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
    ('REGULASI', 'Regulasi', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3));

ALTER TABLE `landing_page_faqs`
    MODIFY `category` VARCHAR(64) NOT NULL;

ALTER TABLE `landing_page_faqs`
    ADD CONSTRAINT `landing_page_faqs_category_fkey`
    FOREIGN KEY (`category`) REFERENCES `landing_page_faq_categories`(`code`)
    ON DELETE RESTRICT ON UPDATE CASCADE;
