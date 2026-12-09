-- Nomor registrasi diberikan saat pengajuan dikirim, bukan saat draf dibuat.
ALTER TABLE `registrations` MODIFY `registration_no` VARCHAR(191) NULL;

-- Draf yang belum pernah dikirim tidak lagi memegang nomor; nomornya terbit saat dikirim.
UPDATE `registrations` SET `registration_no` = NULL WHERE `status` = 'DRAFT';
