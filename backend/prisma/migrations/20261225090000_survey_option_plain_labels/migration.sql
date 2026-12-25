-- Buang singkatan skala di belakang label opsi, mis. "Sangat Setuju (SS)" menjadi "Sangat Setuju".
-- Hanya teks label yang berubah; id, nilai, dan jawaban responden tetap.
UPDATE `survey_options`
SET `label` = REGEXP_REPLACE(`label`, '[[:space:]]*[(](SS|S|N|R|RR|KS|CS|AS|TS|STS|SB|B|CB|KB|TB|STB)[)][[:space:]]*$', '')
WHERE `label` REGEXP '[^[:space:]][[:space:]]*[(](SS|S|N|R|RR|KS|CS|AS|TS|STS|SB|B|CB|KB|TB|STB)[)][[:space:]]*$';
