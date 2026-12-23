# Cadangan otomatis

`scripts/backup.sh` mencadangkan database dan berkas unggahan (`backend/storage`) ke `~/backup-lpmq/<tanggal>_<jam>/`. Yang disimpan 14 cadangan terakhir. Berkas yang tidak berubah tidak memakan ruang lagi.

Tidak ikut dicadangkan: `backend/.env`. Simpan `COMPLAINT_IDENTITY_KEY` dan `JWT_SECRET` di tempat rahasia di luar server. Tanpa kunci itu, identitas pengadu tidak dapat dibaca lagi walaupun database pulih.

## Memasang jadwal

Jalankan sekali secara manual, pastikan muncul `✅ Backup selesai`:

```bash
bash /home/tashihv2/apps/lpmqtashihhub/scripts/backup.sh
```

Lalu pasang jadwal setiap pukul 01.00 WIB. Jam server memakai UTC, jadi ditulis pukul 18:

```bash
( crontab -l 2>/dev/null | grep -v scripts/backup.sh; echo "0 18 * * * PATH=$(dirname "$(command -v node)"):/usr/bin:/bin bash /home/tashihv2/apps/lpmqtashihhub/scripts/backup.sh >> $HOME/backup-lpmq/backup.log 2>&1" ) | crontab -
crontab -l
```

## Memeriksa

```bash
tail -n 3 ~/backup-lpmq/backup.log; ls ~/backup-lpmq
```

## Uji pemulihan

Memakai database terpisah, jadi data asli tidak tersentuh. Baris `CREATE DATABASE` dan `USE` **wajib** dibuang; tanpa itu isi cadangan menimpa database asli.

```bash
B=$(ls -d ~/backup-lpmq/20* | tail -n 1)
sudo mysql -e "CREATE DATABASE lpmq_uji_pulih"
zcat "$B"/*.sql.gz | sed -E '/^(CREATE DATABASE|USE) /d' | sudo mysql lpmq_uji_pulih
sudo mysql -e "SELECT COUNT(*) FROM lpmq_uji_pulih.registrations; SELECT COUNT(*) FROM lpmq_uji_pulih.users"
sudo mysql -e "DROP DATABASE lpmq_uji_pulih"
```

## Pemulihan sungguhan

Menimpa data yang sedang berjalan. Buat cadangan baru dulu, lalu:

```bash
sudo systemctl stop lpmq-backend
zcat ~/backup-lpmq/<cadangan>/*.sql.gz | sudo mysql
rsync -a ~/backup-lpmq/<cadangan>/storage/ /home/tashihv2/apps/lpmqtashihhub/backend/storage/
sudo systemctl start lpmq-backend
```
