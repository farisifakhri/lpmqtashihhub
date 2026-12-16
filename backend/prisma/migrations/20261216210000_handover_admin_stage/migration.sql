-- Serah terima naskah perbaikan/dumi dari Admin Internal (BAST-ADM-DIST) dulu tercatat sebagai VERIFICATION_TO_DISTRIBUTION.
UPDATE `physical_manuscript_handovers` SET `stage` = 'ADMIN_TO_DISTRIBUTION' WHERE `receipt_no` LIKE 'BAST-ADM-DIST-%' AND `stage` = 'VERIFICATION_TO_DISTRIBUTION';
