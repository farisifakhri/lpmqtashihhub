-- Login via Google dihapus dari sistem. Kolom provider tidak lagi dipakai kode mana pun.
-- Akun yang dulu mendaftar lewat Google tetap ada; yang belum punya kata sandi harus
-- memakai fitur Lupa Kata Sandi untuk dapat masuk kembali.
DROP INDEX `users_google_id_key` ON `users`;

ALTER TABLE `users`
  DROP COLUMN `google_id`,
  DROP COLUMN `auth_provider`;

ALTER TABLE `publisher_registrations`
  DROP COLUMN `google_id`,
  DROP COLUMN `auth_provider`;
