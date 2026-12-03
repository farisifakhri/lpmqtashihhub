CREATE TABLE `landing_page_quick_links` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `description` VARCHAR(255) NOT NULL,
    `href` VARCHAR(500) NOT NULL,
    `icon` VARCHAR(60) NOT NULL,
    `open_new_tab` BOOLEAN NOT NULL DEFAULT false,
    `display_order` INTEGER NOT NULL DEFAULT 0,
    `is_published` BOOLEAN NOT NULL DEFAULT true,
    `created_by_id` VARCHAR(191) NULL,
    `updated_by_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `landing_page_quick_links_display_order_idx`(`display_order`),
    INDEX `landing_page_quick_links_is_published_idx`(`is_published`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `landing_page_quick_links`
    ADD CONSTRAINT `landing_page_quick_links_created_by_id_fkey`
    FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `landing_page_quick_links`
    ADD CONSTRAINT `landing_page_quick_links_updated_by_id_fkey`
    FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Enam pintasan yang sebelumnya ditulis langsung di LandingPage.jsx, agar
-- landing page tampil sama persis sebelum admin menyentuh pengaturannya.
INSERT INTO `landing_page_quick_links`
    (`id`, `title`, `description`, `href`, `icon`, `open_new_tab`, `display_order`, `is_published`, `created_at`, `updated_at`)
VALUES
    (UUID(), 'Login Penerbit', 'Masuk ke portal akun resmi penerbit mushaf', '/login', 'LogIn', false, 0, true, NOW(3), NOW(3)),
    (UUID(), 'Pendaftaran Penerbit', 'Registrasi akun perorangan atau lembaga penerbit', '/register', 'UserPlus', false, 1, true, NOW(3), NOW(3)),
    (UUID(), 'Alur Pelayanan', 'Panduan 6 tahapan proses penerbitan STT resmi', '#informasi-pelayanan', 'Clock', false, 2, true, NOW(3), NOW(3)),
    (UUID(), 'Prosedur Pelayanan', 'Tata cara dan SOP pengajuan naskah Al-Qur''an', '#informasi-pelayanan', 'BookOpen', false, 3, true, NOW(3), NOW(3)),
    (UUID(), 'Standar Pelayanan', 'Maklumat mutu, jangka waktu SLA, dan tarif PNBP', '#informasi-pelayanan', 'ShieldCheck', false, 4, true, NOW(3), NOW(3)),
    (UUID(), 'Cek Keaslian STT', 'Unggah PDF STT untuk dicocokkan dengan arsip resmi LPMQ', '/cek-tanda-tashih', 'FileSearch', true, 5, true, NOW(3), NOW(3));
