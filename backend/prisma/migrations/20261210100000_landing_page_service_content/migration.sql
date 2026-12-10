CREATE TABLE `landing_page_service_content` (
  `id` VARCHAR(40) NOT NULL DEFAULT 'maklumat-pelayanan',
  `title` VARCHAR(150) NOT NULL,
  `statement` TEXT NOT NULL,
  `vision_title` VARCHAR(100) NOT NULL,
  `vision_content` TEXT NOT NULL,
  `mission_title` VARCHAR(100) NOT NULL,
  `mission_content` TEXT NOT NULL,
  `motto_title` VARCHAR(100) NOT NULL,
  `motto_content` TEXT NOT NULL,
  `is_published` BOOLEAN NOT NULL DEFAULT true,
  `updated_by_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `landing_page_service_content_updated_by_id_idx` (`updated_by_id`),
  CONSTRAINT `landing_page_service_content_updated_by_id_fkey`
    FOREIGN KEY (`updated_by_id`) REFERENCES `users`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `landing_page_service_content` (
  `id`, `title`, `statement`, `vision_title`, `vision_content`,
  `mission_title`, `mission_content`, `motto_title`, `motto_content`,
  `is_published`, `created_at`, `updated_at`
) VALUES (
  'maklumat-pelayanan',
  'Maklumat Pelayanan',
  'Dengan ini kami menyatakan sanggup menyelenggarakan pelayanan sesuai standar pelayanan yang telah ditetapkan. Apabila terdapat janji layanan (memberikan pelayanan secara profesional dan sepenuh hati) tegurlah dan laporkan ke unit pengaduan.',
  'Visi',
  'Terwujudnya mushaf Al-Qur''an yang sahih dan mudah dibaca.',
  'Misi',
  'Menjaga kesahihan mushaf Al-Qur''an.',
  'Motto',
  'Sahih Melayani.',
  true,
  CURRENT_TIMESTAMP(3),
  CURRENT_TIMESTAMP(3)
);
