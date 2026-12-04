#!/bin/bash
set -euo pipefail
name="${1:?Informe o nome do backup}"
[[ "$name" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || { echo 'Nome de backup inválido.' >&2; exit 1; }
mkdir -p /var/opt/mssql/backups
export SQLCMDPASSWORD="$(cat /run/secrets/sql_sa_password)"
/opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -b -l 10 -t 300 \
  -Q "BACKUP DATABASE [Grav8Workflow] TO DISK=N'/var/opt/mssql/backups/$name.bak' WITH INIT, CHECKSUM; RESTORE VERIFYONLY FROM DISK=N'/var/opt/mssql/backups/$name.bak' WITH CHECKSUM;"
