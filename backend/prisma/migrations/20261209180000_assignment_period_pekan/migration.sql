-- Pekan sidang yang dipilih distributor saat menugaskan pentashih ("YYYY-M-W"), untuk mengelompokkan anggota sidang per pekan.
ALTER TABLE `assignments` ADD COLUMN `period` VARCHAR(10) NULL;
