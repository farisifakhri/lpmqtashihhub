-- Serah terima naskah fisik perbaikan/dumi ke Distributor tercatat sebagai tahap verifikasi ke distribusi,
-- sama dengan serah terima master fisik pertama. Nilai lama ADMIN_TO_DISTRIBUTOR tidak dipakai lagi.
UPDATE `physical_manuscript_handovers` SET `stage` = 'VERIFICATION_TO_DISTRIBUTION' WHERE `stage` = 'ADMIN_TO_DISTRIBUTOR';
