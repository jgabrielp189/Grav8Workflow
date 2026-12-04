#!/bin/bash
set -euo pipefail
export SQLCMDPASSWORD="$(cat /run/secrets/sql_sa_password)"
exec /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -b -l 5 -Q 'SET NOCOUNT ON; SELECT 1' -o /dev/null
