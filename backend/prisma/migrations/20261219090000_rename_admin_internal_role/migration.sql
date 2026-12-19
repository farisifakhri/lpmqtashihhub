-- Nama peran ADMIN_INTERNAL diseragamkan menjadi Helper Admin di seluruh UI, pesan, dan dokumen.
UPDATE `roles` SET `name` = 'Helper Admin' WHERE `code` = 'ADMIN_INTERNAL';
