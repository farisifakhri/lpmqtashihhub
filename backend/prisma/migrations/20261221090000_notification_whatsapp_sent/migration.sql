-- Penanda kiriman WhatsApp per notifikasi; notifikasi lama ditandai terkirim agar tidak dikirim massal.
ALTER TABLE `notifications` ADD COLUMN `wa_sent_at` DATETIME(3) NULL;
UPDATE `notifications` SET `wa_sent_at` = CURRENT_TIMESTAMP(3);
CREATE INDEX `notifications_wa_sent_at_idx` ON `notifications`(`wa_sent_at`);
