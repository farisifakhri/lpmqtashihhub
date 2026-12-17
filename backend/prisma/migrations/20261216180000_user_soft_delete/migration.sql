-- Akun yang dihapus Super Admin tetapi punya riwayat aktivitas: disembunyikan, riwayat tetap.
ALTER TABLE `users` ADD COLUMN `deleted_at` DATETIME(3) NULL;
