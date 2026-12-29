# Cadangan otomatis

`scripts/backup.sh` mencadangkan database dan berkas unggahan (`backend/storage`) ke `~/backup-lpmq/<tanggal>_<jam>/`. Yang disimpan 14 cadangan terakhir. Berkas unggahan ditautkan ke aslinya (*hard link*), jadi cadangan di disk yang sama hampir tidak memakan ruang. Berkas yang terhapus tetap bisa dipulihkan, tetapi kerusakan disk mengenai keduanya. Karena itu salinan di luar server wajib berjalan.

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

## Salinan terenkripsi di Google Drive

Setelah cadangan lokal selesai, skrip mengunggahnya ke folder `cadangan-lpmq` lewat rclone. Isi dan nama berkas sudah terenkripsi sebelum keluar dari server. Folder `terbaru` selalu lengkap; versi lama dan berkas yang terhapus ada di `lama/<tanggal>`, disimpan 14 terakhir.

1. Di `console.cloud.google.com`, masuk dengan akun Google LPMQ. Buat proyek, aktifkan **Google Drive API**, isi layar persetujuan (External) beserta alamat beranda dan kebijakan privasi di menu Branding, lalu **Publish app**. Kalau statusnya tetap Testing, sambungan putus setiap minggu.
2. Buat OAuth client bertipe **Desktop app**. Simpan Client ID dan Client Secret.
3. Dari laptop, masuk ke server dengan terusan port agar halaman izin Google bisa dibuka di peramban laptop:

```bash
ssh -L localhost:53682:localhost:53682 tashihv2@10.229.1.221
```

4. Di server, pasang rclone lalu sambungkan. Buka alamat `http://127.0.0.1:53682/...` yang muncul di peramban laptop. Izin `drive.file` hanya memberi akses ke berkas yang dibuat rclone sendiri, jadi pertanyaan Shared Drive dijawab `n`.

```bash
curl https://rclone.org/install.sh | sudo bash
read -rp "Client ID: " ID; read -rsp "Client Secret: " SECRET; echo
rclone config create gdrive drive client_id="$ID" client_secret="$SECRET" scope=drive.file > /dev/null
```

5. Buat kata sandi enkripsi. Simpan di tempat rahasia di luar server **sebelum** lanjut. Tanpa kata sandi ini, salinan di Google Drive tidak bisa dibuka siapa pun.

```bash
P=$(openssl rand -hex 16); echo "$P"
rclone config create lpmq-drive crypt remote=gdrive:cadangan-lpmq password="$P" --obscure > /dev/null; unset P SECRET
```

6. Jalankan `backup.sh`, lalu cocokkan isinya:

```bash
rclone cryptcheck "$(ls -d ~/backup-lpmq/20* | tail -n 1)" lpmq-drive:terbaru
```

Kalau server hilang: unduh folder `cadangan-lpmq` lewat peramban, lalu buka di komputer mana pun yang punya rclone:

```bash
rclone config create lpmq-pulih crypt remote=/lokasi/cadangan-lpmq password="KATA_SANDI" --obscure > /dev/null
rclone copy lpmq-pulih:terbaru ./hasil-pulih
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
