#!/usr/bin/env bash
# Cadangan harian database dan berkas unggahan. Cara memasang dan memulihkan: docs/backup.md
set -Eeuo pipefail
umask 077

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="${BACKUP_ROOT:-$HOME/backup-lpmq}"
KEEP=14
MIN_FREE_KB=$((5 * 1024 * 1024))
REMOTE="lpmq-drive:"

mkdir -p "$TARGET"
trap 'echo "❌ $(date "+%F %T") Backup GAGAL di baris $LINENO. Cadangan lama tidak dihapus."' ERR

exec 9>"$TARGET/.lock"
flock -n 9 || { echo "❌ Backup lain sedang berjalan."; exit 1; }

# Database ada di disk yang sama, jadi backup tidak boleh menghabiskan ruangnya.
free_kb=$(df -Pk "$TARGET" | awk 'NR==2 {print $4}')
if [ "$free_kb" -lt "$MIN_FREE_KB" ]; then
  echo "❌ $(date "+%F %T") Backup dibatalkan: sisa disk $((free_kb / 1024)) MB, minimal $((MIN_FREE_KB / 1024)) MB."
  exit 1
fi

work="$TARGET/.sementara"
rm -rf "$work"
mkdir "$work"
previous=$(find "$TARGET" -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | tail -n 1)

# Database dulu, baru berkas: berkas yang dirujuk database pasti sudah ada saat disalin.
cd "$APP_DIR/backend"
BACKUP_DIR="$work" node scripts/backup-db.js
gzip "$work"/*.sql
gzip -t "$work"/*.sql.gz

# Di disk yang sama, berkas ditautkan ke aslinya sehingga tidak memakan ruang lagi. Aman karena aplikasi tidak pernah menimpa
# isi berkas unggahan; yang melindungi dari kerusakan disk adalah salinan di luar server. Di disk lain, tautkan ke cadangan sebelumnya.
link="${previous:+$previous/storage}"
if [ "$(stat -c %d storage)" = "$(stat -c %d "$work")" ]; then link="$PWD/storage"; fi
rsync -a --exclude=/backups --exclude=/quran-cache ${link:+--link-dest="$link"} storage/ "$work/storage/"

final="$TARGET/$(date +%F_%H%M%S)"
mv "$work" "$final"
find "$TARGET" -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | head -n -"$KEEP" | xargs -r -d '\n' rm -rf --

echo "✅ $(date "+%F %T") Backup selesai: $final ($(du -sh "$final" | cut -f1), $(find "$final/storage" -type f | wc -l) berkas)"

# Salinan terenkripsi di luar server. `terbaru` selalu lengkap; versi lama dan berkas yang terhapus pindah ke `lama/<tanggal>`.
if ! command -v rclone >/dev/null || ! rclone listremotes | grep -Fx "$REMOTE" >/dev/null; then
  echo "⚠️ Salinan ke Google Drive belum diatur. Lihat docs/backup.md"
  exit 0
fi
trap 'echo "❌ $(date "+%F %T") Cadangan di server aman, tetapi salinan ke Google Drive GAGAL (baris $LINENO)."' ERR
rclone sync "$final" "${REMOTE}terbaru" --backup-dir "${REMOTE}lama/$(basename "$final")"
rclone mkdir "${REMOTE}lama"
rclone lsf --dirs-only "${REMOTE}lama" | sort | head -n -"$KEEP" | while read -r old; do rclone purge "${REMOTE}lama/${old%/}"; done
echo "✅ $(date "+%F %T") Salinan Google Drive selesai."
