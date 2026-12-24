#!/usr/bin/env bash
# Starts the demo. The first start creates the database with sample data.
#
#   ./start-demo.sh            start on http://127.0.0.1:8020
#   ./start-demo.sh --reset    delete all changes, load the sample data again, start
#   PORT=9000 ./start-demo.sh  use another port
set -euo pipefail
cd "$(dirname "$0")"
port="${PORT:-8020}"
db=database/database.sqlite

command -v php >/dev/null || { echo "PHP 8.2 or newer is needed."; exit 1; }
php -r 'exit(PHP_VERSION_ID >= 80200 ? 0 : 1);' || { echo "PHP 8.2 or newer is needed."; exit 1; }
for extension in pdo_sqlite gd mbstring dom; do
  php -m | grep -qix "$extension" || { echo "The PHP extension $extension is missing."; exit 1; }
done

if [ ! -f .env ]; then
  cp .env.example .env
  php artisan key:generate --force --quiet
fi
if [ "${1:-}" = "--reset" ]; then rm -f "$db"; fi
if [ ! -s "$db" ]; then
  echo "Creating the sample data. This takes about a minute."
  # Built under another name first, so a stopped start never leaves half a database.
  rm -f "$db.new"; touch "$db.new"
  DB_DATABASE="$PWD/$db.new" php artisan migrate --seed --force --quiet
  mv "$db.new" "$db"
fi
[ -e public/storage ] || php artisan storage:link --quiet

echo "Demo: http://127.0.0.1:$port   (stop with Ctrl+C)"
APP_URL="http://127.0.0.1:$port" exec php artisan serve --host=127.0.0.1 --port="$port"
