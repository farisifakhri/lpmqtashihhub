-- Media penerbitan (kelompok 2) tidak bertarif & tidak ber-SLA; tarif lama yang tersisa tidak pernah dihitung.
-- Disamakan dengan aturan di halaman parameter admin agar isi Data Induk sesuai dengan nominal yang keluar.
UPDATE `jenis_naskah_items` SET `fee_per_unit` = 0 WHERE `group_number` = 2 AND `fee_per_unit` <> 0;
