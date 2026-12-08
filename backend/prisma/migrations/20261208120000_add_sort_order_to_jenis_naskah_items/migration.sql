-- Tambahkan urutan per kategori untuk master item jenis naskah.
ALTER TABLE `jenis_naskah_items`
  ADD COLUMN `sort_order` INTEGER NOT NULL DEFAULT 0;
CREATE INDEX `jenis_naskah_items_group_number_sort_order_idx`
  ON `jenis_naskah_items` (`group_number`, `sort_order`);

-- Inisialisasi urutan deterministik berdasarkan urutan lama (group, id).
UPDATE `jenis_naskah_items` AS target
JOIN (
  SELECT
    `id`,
    ROW_NUMBER() OVER (
      PARTITION BY `group_number`
      ORDER BY `id` ASC
    ) - 1 AS `new_sort_order`
  FROM `jenis_naskah_items`
) AS sorted
  ON sorted.`id` = target.`id`
SET target.`sort_order` = sorted.`new_sort_order`;
