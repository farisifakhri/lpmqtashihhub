-- Jenis survei (IKM/IPAK) dihapus: survei dan unsur tidak lagi dikelompokkan per jenis.
-- Penanda "tampil di landing page" pindah dari jenis ke masing-masing survei.

ALTER TABLE `surveys` ADD COLUMN `show_landing` BOOLEAN NOT NULL DEFAULT false;

-- Warisi penanda landing page dari jenis survei supaya halaman depan tidak mendadak kosong.
-- Satu survei per jenis, mengikuti perilaku lama (yang terbaru menurut sort_order lalu created_at).
UPDATE `surveys` s
JOIN (
  SELECT MIN(x.id) AS id FROM (
    SELECT s2.id, s2.kind,
           ROW_NUMBER() OVER (PARTITION BY s2.kind ORDER BY s2.sort_order ASC, s2.created_at DESC) AS rn
    FROM `surveys` s2
    JOIN `survey_kinds` k ON k.`code` = s2.`kind`
    WHERE k.`show_landing` = true AND k.`is_archived` = false AND s2.`status` IN ('AKTIF', 'NONAKTIF')
  ) x WHERE x.rn = 1 GROUP BY x.kind
) pick ON pick.id = s.id
SET s.`show_landing` = true;

-- Label mutu jenis (mis. IPAK "Bersih dari korupsi") diturunkan ke survei yang belum punya label sendiri,
-- agar hasil survei tetap memakai istilah yang sama setelah jenisnya hilang.
UPDATE `surveys` s
JOIN `survey_kinds` k ON k.`code` = s.`kind`
SET s.`mutu_labels` = k.`mutu_labels`
WHERE k.`mutu_labels` IS NOT NULL AND s.`mutu_labels` IS NULL;

DROP INDEX `survey_unsur_kind_idx` ON `survey_unsur`;

ALTER TABLE `survey_unsur` DROP COLUMN `kind`;
ALTER TABLE `surveys` DROP COLUMN `kind`;

DROP TABLE `survey_kinds`;
