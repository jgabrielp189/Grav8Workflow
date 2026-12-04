#!/bin/bash
# Executar na raiz do checkout de produção, com .env configurado.
set -euo pipefail
cd "$(dirname "$0")/.."
destino="${1:?Informe o destino rclone, por exemplo backup-remoto:grav8workflow}"
[[ "$destino" =~ ^[A-Za-z0-9_-]+:.+ ]] || { echo 'Informe um destino remoto rclone configurado.' >&2; exit 1; }
command -v rclone >/dev/null || { echo 'Instale e configure rclone para o backup externo.' >&2; exit 1; }
mkdir -p deploy/backups
chmod 700 deploy/backups
exec 9>deploy/backups/.backup.lock
flock -n 9 || { echo 'Já há um backup em execução.' >&2; exit 1; }
docker compose ps --status running --services | grep -qx app || { echo 'A aplicação deve estar em execução antes do backup.' >&2; exit 1; }
docker compose --profile backup run --rm --no-deps --entrypoint /bin/bash backup -c 'test -n "$BACKUP_RECIPIENT"' >/dev/null
export BACKUP_NAME
BACKUP_NAME="$(date -u +%Y%m%dT%H%M%SZ)"
# Pausa os uploads/escritas para manter banco e arquivos coerentes. Há breve indisponibilidade.
trap 'docker compose start app >/dev/null' EXIT
docker compose stop app
docker compose exec -T sql /bin/bash /opt/grav8/sql-backup.sh "$BACKUP_NAME"
docker compose --profile backup run --rm --no-deps backup
docker compose exec -T sql /bin/rm -- "/var/opt/mssql/backups/$BACKUP_NAME.bak"
docker compose start app
trap - EXIT
arquivo="deploy/backups/$BACKUP_NAME.tar.gz.age"
rclone copyto "$arquivo" "${destino%/}/$BACKUP_NAME.tar.gz.age"
echo "Backup criptografado criado e copiado para o destino externo. Preserve também a chave privada de recuperação fora da VPS."
