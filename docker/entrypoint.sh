#!/bin/sh
# Bereitet /data vor (Ordner + Rechte für PUID:PGID, Unraid: 99:100 = nobody:users).
# Der Server selbst gibt danach die Root-Rechte ab (siehe app/lib/privileges.js).
set -e

DATA_DIR="${DATA_DIR:-/data}"
PUID="${PUID:-99}"
PGID="${PGID:-100}"

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR/media" "$DATA_DIR/config"
  # Nur Dateien anpassen, die nicht schon PUID:PGID gehören (schnell, auch bei vielen Videos)
  find "$DATA_DIR" \( ! -user "$PUID" -o ! -group "$PGID" \) -exec chown "$PUID:$PGID" {} + 2>/dev/null || \
    echo "Hinweis: Rechte in $DATA_DIR konnten nicht vollständig angepasst werden"
fi

exec "$@"
