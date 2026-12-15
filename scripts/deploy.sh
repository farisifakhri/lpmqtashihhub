#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
WEB_DIR="/var/www/lpmqtashihhub"
SERVICE="lpmq-backend"
HEALTH_URL="http://localhost:5000/api/v1/health"
BRANCH="main"

main() {
  cd "$APP_DIR"
  trap 'echo "❌ Deploy GAGAL di baris $LINENO. Cek output di atas."' ERR

  exec 9>/tmp/lpmq-deploy.lock
  flock -n 9 || { echo "❌ Deploy lain sedang berjalan."; exit 1; }

  PREV=$(git rev-parse --short HEAD)

  echo "🚀 [1/5] Mengambil pembaruan Git..."
  if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "❌ Ada perubahan lokal pada file tracked:"; git status --short
    echo "   Selesaikan dulu (commit/stash/git checkout -- <file>), lalu ulangi."
    exit 1
  fi
  git fetch origin
  git merge --ff-only "origin/$BRANCH"
  NEW=$(git rev-parse --short HEAD)
  echo "   $PREV -> $NEW"

  echo "📦 [2/5] Menyiapkan Backend..."
  cd "$APP_DIR/backend"
  npm ci
  npx prisma migrate deploy
  npx prisma generate
  npm run seed:faq

  echo "🎨 [3/5] Membangun Frontend..."
  cd "$APP_DIR/frontend"
  npm ci
  npm run build

  echo "📂 [4/5] Memperbarui Web Server $WEB_DIR..."
  [ -f dist/index.html ] || { echo "❌ dist/index.html tidak ada, build gagal"; exit 1; }
  sudo rm -rf "${WEB_DIR:?}"/*
  sudo cp -r dist/* "$WEB_DIR/"
  sudo chown -R www-data:www-data "$WEB_DIR"
  sudo chmod -R 755 "$WEB_DIR"

  echo "🔄 [5/5] Me-restart layanan..."
  sudo systemctl restart "$SERVICE"

  ok=0
  for i in $(seq 1 15); do
    if systemctl is-active --quiet "$SERVICE" \
       && [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$HEALTH_URL")" = "200" ]; then
      ok=1; break
    fi
    sleep 2
  done
  if [ "$ok" -ne 1 ]; then
    echo "❌ Backend tidak sehat setelah restart. Log:"
    sudo journalctl -u "$SERVICE" -n 30 --no-pager
    echo "↩️  Rollback kode: git reset --hard $PREV, lalu jalankan ulang langkah 2-5 (migrasi DB TIDAK ikut ter-rollback)."
    exit 1
  fi

  sudo nginx -t
  sudo systemctl reload nginx

  echo "✅ Deploy selesai: $PREV -> $NEW, backend sehat."
}
main "$@"
exit
