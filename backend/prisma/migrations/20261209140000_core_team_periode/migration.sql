-- Tim inti per tahun (mis. 2026, 2027). Roster yang sudah ada dianggap Tim Inti 2026.
ALTER TABLE `core_team_rosters` ADD COLUMN `year` INTEGER NOT NULL DEFAULT 2026;

-- Rotasi bisa dinonaktifkan: naskah baru tidak mendapat tim otomatis sampai ada tim inti yang diaktifkan lagi.
ALTER TABLE `core_team_rotations` ADD COLUMN `enabled` BOOLEAN NOT NULL DEFAULT true;
