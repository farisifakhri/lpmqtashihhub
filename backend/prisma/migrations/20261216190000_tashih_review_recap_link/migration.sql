-- Rekapan hasil telaah internal boleh berupa tautan (mis. Google Drive) selain berkas.
ALTER TABLE `tashih_reviews` ADD COLUMN `recap_link` VARCHAR(1000) NULL;
